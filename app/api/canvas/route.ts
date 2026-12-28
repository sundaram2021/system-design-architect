import { finishDesign } from "@/app/lib/agents/design-turn";
import { DiagramRequestSchema } from "@/app/lib/schemas/workflow";
import { designModel, failure, readInput } from "@/app/lib/services/ai-service";

export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    const { selection, plan, review } = await readInput(request, DiagramRequestSchema);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(155_000)]);
    const generate = await designModel(selection, signal);
    return Response.json(await finishDesign(generate, plan, review), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
