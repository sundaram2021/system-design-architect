import type { z } from "zod";
import { getModel } from "../chatgpt/model";
import { ModelInputSchema, SelectionSchema, type Selection } from "../schemas/workflow";
import { parseJsonSafely } from "./json-parser";
import { PlanError } from "../chatgpt/session";

export async function designModel(
  selection: Selection,
  signal: AbortSignal,
  onRetry?: (attempt: number) => void,
  retriesUsed = 0,
) {
  const generate = await getModel(selection, signal, onRetry, retriesUsed);
  // Every model call must provide its own output contract, including repair attempts.
  return async <T>(
    instructions: string,
    prompt: string,
    schema: z.ZodType<T>,
    effort: "low" | "medium" = "medium",
  ) => {
    const input = ModelInputSchema.parse({ instructions, prompt, effort });
    const raw = await generate(
      input.instructions,
      [{ role: "user", content: input.prompt }],
      input.effort,
    );
    return parseJsonSafely(raw, schema);
  };
}

export type DesignModel = Awaited<ReturnType<typeof designModel>>;

export function designError(error: unknown) {
  if (error instanceof Error && error.name === "TimeoutError")
    return "This step timed out. Try again.";
  return error instanceof PlanError
    ? error.message
    : "Could not finish this design. Please try again.";
}

export function failure(error: unknown) {
  return Response.json(
    { error: designError(error) },
    {
      status: error instanceof PlanError ? error.status : 502,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function readInput<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object")
    throw new PlanError("Send a valid design request.", 400);
  if (!("selection" in payload) || !SelectionSchema.safeParse(payload.selection).success)
    throw new PlanError("Sign in and select a model to continue.", 401);
  const parsed = schema.safeParse(payload);
  if (!parsed.success)
    throw new PlanError("The request is incomplete. Check the design or plan and try again.", 400);
  return parsed.data;
}
