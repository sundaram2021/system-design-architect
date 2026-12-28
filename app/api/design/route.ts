import { runDesignStep } from "@/app/lib/services/design-step";
import { designTurn } from "@/app/lib/agents/design-turn";
import { failure, readInput } from "@/app/lib/services/ai-service";
import { streamWorkflow } from "@/app/lib/services/workflow-stream";
import { DesignRequestSchema } from "@/app/lib/schemas/workflow";

export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    const input = await readInput(request, DesignRequestSchema);
    if (request.headers.get("accept") === "application/json")
      return await runDesignStep(request, input);
    return await streamWorkflow(request, input, (model, step, emit, signal) =>
      designTurn(model, input.messages, input.phase, emit, signal, step),
    );
  } catch (error) {
    return failure(error);
  }
}
