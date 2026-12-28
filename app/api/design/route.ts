import { designTurn } from "@/app/lib/agents/design-turn";
import { designModel, designError, failure, readInput } from "@/app/lib/services/ai-service";
import { DesignRequestSchema, ProgressSchema, type Progress } from "@/app/lib/schemas/workflow";
import { PlanError } from "@/app/lib/chatgpt/session";

export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    const { selection, messages, phase } = await readInput(request, DesignRequestSchema);
    const work = new AbortController();
    const timeout = AbortSignal.timeout(155_000);
    const signal = AbortSignal.any([request.signal, work.signal, timeout]);
    let retrying: ((attempt: number) => void) | undefined;
    const generate = await designModel(selection, signal, (attempt) => retrying?.(attempt));
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      cancel() {
        work.abort();
      },
      async start(controller) {
        const emit = (event: Progress) => {
          if (!work.signal.aborted && !request.signal.aborted)
            controller.enqueue(encoder.encode(JSON.stringify(ProgressSchema.parse(event)) + "\n"));
        };
        retrying = (attempt) => emit({ type: "retry", attempt });
        try {
          await designTurn(generate, messages, phase, emit, signal);
          signal.throwIfAborted();
          emit({ type: "done" });
        } catch (error) {
          emit({
            type: "error",
            status: timeout.aborted ? 504 : error instanceof PlanError ? error.status : 502,
            message: designError(timeout.aborted ? timeout.reason : error),
          });
        } finally {
          if (!work.signal.aborted) controller.close();
          work.abort();
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return failure(error);
  }
}
