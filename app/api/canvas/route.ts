import { finishDesign } from "@/app/lib/agents/design-turn";
import { DiagramRequestSchema } from "@/app/lib/schemas/workflow";
import { designModel, failure, readInput } from "@/app/lib/services/ai-service";
import { streamWorkflow, wantsStream } from "@/app/lib/services/workflow-stream";

export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    const input = await readInput(request, DiagramRequestSchema);
    const { selection, plan, review } = input;
    if (wantsStream(request)) {
      return await streamWorkflow(request, input, async (model, step, emit) => {
        emit({ type: "diagram", diagram: await finishDesign(model, plan, review, step) });
      });
    }
    // Preserve the JSON endpoint for existing clients.
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(155_000)]);
    const generate = await designModel(selection, signal);
    return Response.json(await finishDesign(generate, plan, review), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
