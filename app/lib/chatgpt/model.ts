import type { Selection } from "../schemas/workflow";
import OpenAI from "openai";
import type { ResponseInput } from "openai/resources/responses/responses";
import { connection } from "./device";
import { expired, PlanError, readSession } from "./session";

const baseURL = "https://app.invalid/api/chatgpt";

function failure(status?: number, code?: string | null) {
  switch (code) {
    case "subscription_sharing_user_not_eligible":
    case "subscription_sharing_route_not_supported":
      status = 403;
      break;
    case "rate_limit_exceeded":
    case "insufficient_quota":
    case "subscription_sharing_usage_limit_exceeded":
      status = 429;
      break;
    case "subscription_sharing_usage_unavailable":
    case "subscription_sharing_user_unavailable":
    case "server_error":
      return new PlanError("ChatGPT is temporarily unavailable.", 503, true);
    case "subscription_sharing_invalid_user":
      status = 401;
      break;
    case "subscription_sharing_unsupported_capability":
      return new PlanError("This model or feature is unavailable. Select another model.", 400);
  }
  if (status === 400 || status === 404 || status === 409)
    return new PlanError(
      "This model couldn’t process the request. Choose another model or shorten your prompt.",
      409,
    );
  if (status === 413)
    return new PlanError("The design request is too large. Shorten it and try again.", 413);
  if (status === 408 || status === 504)
    return new PlanError("ChatGPT took too long. Try this step again.", 504);
  if (status === 503 || status === 500 || status === 502)
    return new PlanError("ChatGPT is temporarily unavailable. Try again later.", 503);
  if (status === 401) return expired();
  if (status === 403)
    return new PlanError("ChatGPT plan access is unavailable. Check your permissions.", 403);
  if (status === 429)
    return new PlanError("ChatGPT usage limit reached. Check your plan or try later.", 429);
  return new PlanError("ChatGPT could not complete the request. Please try again.", 502);
}

export async function getModel(
  selection: Selection,
  signal: AbortSignal,
  onRetry?: (attempt: number) => void,
  retriesUsed = 0,
) {
  const session = await readSession(selection?.ticket);
  const model = selection.model;
  if (!session.allowed?.includes(model))
    throw new PlanError(
      "That model is unavailable. Refresh the model list and choose another.",
      409,
    );

  const client = new OpenAI({
    // The SDK handles authorization in-process. No developer API key.
    apiKey: "session-proxy",
    fetch: connection(session, { signal, onRetry, retriesUsed }).proxy(),
    baseURL,
    organization: null,
    project: null,
    maxRetries: 0,
    timeout: 120_000,
    logLevel: "off",
    fetchOptions: { cache: "no-store", redirect: "error" },
  });
  return async (instructions: string, input: ResponseInput, effort: "low" | "medium") => {
    // A connected but silent upstream should not consume the whole turn.
    // Keep the overall deadline even when the provider emits progress events.
    const stalled = new AbortController();
    const idle = setTimeout(() => stalled.abort(), 45_000);
    const callSignal = AbortSignal.any([signal, stalled.signal, AbortSignal.timeout(120_000)]);
    const read = async () => {
      callSignal.throwIfAborted();
      const stream = await client.responses.create(
        {
          model,
          instructions,
          ...(effort === "low" && session.lowEffortModels?.includes(model)
            ? { reasoning: { effort } }
            : {}),
          input,
          store: false,
          stream: true,
        },
        { signal: callSignal },
      );
      let deltas = "";
      for await (const event of stream) {
        callSignal.throwIfAborted();
        idle.refresh();
        if (event.type === "response.output_text.delta") deltas += event.delta;
        if (event.type === "response.failed") throw failure(undefined, event.response.error?.code);
        if (event.type === "error") throw failure(undefined, event.code);
        if (event.type === "response.incomplete") {
          if (event.response.incomplete_details?.reason === "content_filter")
            throw new PlanError("ChatGPT could not complete that request.", 422);
          throw new PlanError("ChatGPT returned an incomplete response.", 502, true);
        }
        if (event.type === "response.completed") {
          // The final payload can include text missing from an interrupted
          // delta sequence. A refusal is terminal even if some text arrived.
          const parts = (event.response.output ?? []).flatMap((item) =>
            item.type === "message" ? item.content : [],
          );
          if (parts.some((part) => part.type === "refusal"))
            throw new PlanError("ChatGPT could not complete that request.", 422);
          const final = parts
            .map((part) => (part.type === "output_text" ? part.text : ""))
            .join("");
          const text = final.trim() || deltas.trim();
          if (!text)
            throw new PlanError("The model returned no design. Try a different model.", 502, true);
          return text;
        }
      }
      throw new PlanError("ChatGPT stopped responding before finishing this step.", 502, true);
    };
    // Abort the transport and release the caller even if a provider never
    // resolves its fetch or stops delivering events without closing the body.
    const cancelled = Promise.withResolvers<never>();
    const abort = () => cancelled.reject(callSignal.reason);
    callSignal.addEventListener("abort", abort, { once: true });
    try {
      return await Promise.race([read(), cancelled.promise]);
    } catch (error) {
      if (callSignal.aborted || error instanceof OpenAI.APIConnectionTimeoutError)
        throw new PlanError("ChatGPT took too long to respond.", 504, true);
      if (error instanceof OpenAI.APIConnectionError)
        throw new PlanError("Couldn’t reach ChatGPT.", 502, true);
      if (error instanceof PlanError) throw error;
      if (error instanceof OpenAI.APIError) throw failure(error.status, error.code);
      if (error instanceof TypeError || error instanceof SyntaxError)
        throw new PlanError("The connection to ChatGPT was interrupted.", 502, true);
      throw failure();
    } finally {
      callSignal.removeEventListener("abort", abort);
      clearTimeout(idle);
    }
  };
}
