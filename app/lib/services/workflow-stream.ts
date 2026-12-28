import { PlanError } from "../chatgpt/session";
import {
  StreamEventSchema,
  type DesignRequest,
  type DiagramRequest,
  type StreamEvent,
} from "../schemas/workflow";
import { designError, designModel, type DesignModel } from "./ai-service";
import { resumableSteps, runStep, type Step } from "./checkpoints";

type Emit = (event: StreamEvent) => void;

export function wantsStream(request: Request) {
  return request.headers.get("accept")?.includes("application/x-ndjson");
}

export async function streamWorkflow(
  request: Request,
  input: DesignRequest | DiagramRequest,
  run: (model: DesignModel, step: Step, emit: Emit, signal: AbortSignal) => Promise<void>,
) {
  const work = new AbortController();
  const timeout = AbortSignal.timeout(155_000);
  const signal = AbortSignal.any([request.signal, work.signal, timeout]);
  let retrying: ((attempt: number) => void) | undefined;
  // Keep authentication and model selection errors as ordinary HTTP errors.
  const model = await designModel(
    input.selection,
    signal,
    (attempt) => retrying?.(attempt),
    input.retriesUsed,
  );
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      work.abort();
    },
    async start(controller) {
      const connected = () => !request.signal.aborted && !work.signal.aborted;
      const emit: Emit = (event) => {
        if (connected()) {
          controller.enqueue(encoder.encode(JSON.stringify(StreamEventSchema.parse(event)) + "\n"));
        }
      };
      // Flush headers before waiting for the first model. Blank NDJSON lines
      // keep idle connections open without changing the visible agent state.
      const beat = () => {
        if (connected()) controller.enqueue(encoder.encode("\n"));
      };
      beat();
      const timer = setInterval(beat, 8000);
      const stop = () => clearInterval(timer);
      signal.addEventListener("abort", stop, { once: true });
      retrying = (attempt) => emit({ type: "retry", attempt });
      try {
        const step = wantsStream(request)
          ? await resumableSteps(input, (checkpoint) => emit({ type: "checkpoint", checkpoint }))
          : runStep;
        signal.throwIfAborted();
        await run(model, step, emit, signal);
        signal.throwIfAborted();
        emit({ type: "done" });
      } catch (error) {
        emit({
          type: "error",
          status: timeout.aborted ? 504 : error instanceof PlanError ? error.status : 502,
          resumable: timeout.aborted || (error instanceof PlanError && error.resumable),
          message: designError(timeout.aborted ? timeout.reason : error),
        });
      } finally {
        stop();
        if (!work.signal.aborted) controller.close();
        work.abort();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
