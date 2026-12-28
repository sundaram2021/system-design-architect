import { getModel, type Selection } from "../chatgpt/model";
import { PlanError } from "../chatgpt/session";

export async function designModel(selection: Selection, signal: AbortSignal) {
  const generate = await getModel(selection, signal);
  return async (instructions: string, prompt: string) => {
    const { text } = await generate(instructions, [{ role: "user", content: prompt }]);
    return text;
  };
}

export type DesignModel = Awaited<ReturnType<typeof designModel>>;

export function designError(error: unknown) {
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
