import { designTurn } from "../agents/design-turn";
import { PlanError } from "../chatgpt/session";
import { DesignStepSchema, type DesignRequest, type Progress } from "../schemas/workflow";
import { designError, designModel } from "./ai-service";
import { resumableSteps } from "./checkpoints";

// One dependent stage per response, with no worker-local job or sticky session.
// The existing authenticated checkpoint binds results to the login, prompt and
// model. Replaying completed stages rebuilds the final messages without new calls.
export async function runDesignStep(request: Request, input: DesignRequest) {
  const timeout = AbortSignal.timeout(65_000);
  const signal = AbortSignal.any([request.signal, timeout]);
  let retriesUsed = input.retriesUsed ?? 0;
  const model = await designModel(
    input.selection,
    signal,
    (count) => {
      retriesUsed = Math.max(retriesUsed, count);
    },
    retriesUsed,
  );
  let checkpoint: string | undefined;
  const step = await resumableSteps(input, (value) => {
    checkpoint = value;
  });
  const messages: Progress[] = [];
  let state: Extract<Progress, { type: "state" }>["state"] = "thinking";
  const emit = (event: Progress) => {
    if (event.type === "state") state = event.state;
    else messages.push(event);
  };
  const respond = (result: unknown) =>
    Response.json(DesignStepSchema.parse({ retriesUsed, result }), {
      headers: { "Cache-Control": "private, no-store" },
    });
  let paused = false;
  try {
    await designTurn(model, input.messages, input.phase, emit, signal, step, () => {
      // Pause only after a new checkpoint. Oversized results stay in this call.
      paused = checkpoint !== undefined;
      return paused;
    });
    signal.throwIfAborted();
    return paused
      ? respond({ type: "next", checkpoint, state })
      : respond({ type: "done", messages });
  } catch (error) {
    const status = timeout.aborted ? 504 : error instanceof PlanError ? error.status : 502;
    const resumable = timeout.aborted || (error instanceof PlanError && error.resumable);
    if (!request.signal.aborted)
      console.warn("design_step_failed", { state, status, retriesUsed, resumable });
    return respond({
      type: "error",
      status,
      resumable,
      checkpoint,
      message: designError(timeout.aborted ? timeout.reason : error),
    });
  }
}
