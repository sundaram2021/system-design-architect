import { designTurn } from "@/app/lib/agents/design-turn";
import { designModel, designError, failure } from "@/app/lib/services/ai-service";
import { MessageSchema } from "@/app/lib/schemas/message";
import type { Progress } from "@/app/lib/context/types";

export async function POST(request: Request) {
  try {
    const { selection, messages, phase } = await request.json();
    const work = new AbortController();
    const signal = AbortSignal.any([request.signal, work.signal]);
    const generate = await designModel(selection, signal);
    const parsed = MessageSchema.array().min(1).safeParse(messages);
    if (!parsed.success || parsed.data.at(-1)?.type !== "user") {
      return Response.json({ error: "A design request is required." }, { status: 400 });
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      cancel() {
        work.abort();
      },
      async start(controller) {
        const emit = (event: Progress) => {
          if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        };
        try {
          await designTurn(
            generate,
            parsed.data,
            phase === "follow_up" ? phase : "initial_design",
            emit,
          );
          emit({ type: "done" });
        } catch (error) {
          emit({ type: "error", message: designError(error) });
        } finally {
          if (!signal.aborted) controller.close();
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
