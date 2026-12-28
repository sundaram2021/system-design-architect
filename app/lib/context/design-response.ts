import { SessionError } from "../chatgpt/browser";
import type { Canvas } from "../schemas/canvas";
import type { Progress } from "../schemas/workflow";

const interrupted = () =>
  new SessionError("The response ended early. Retry this step to continue.", 502);

export async function checkResponse(response: Response) {
  if (response.ok) return;
  const body = await response.json().catch(() => null);
  throw new SessionError(
    typeof body?.error === "string"
      ? body.error
      : response.status === 504
        ? "This step timed out. Try again."
        : response.status === 429
          ? "Too many requests. Wait a moment before retrying."
          : "The server couldn’t complete this step. Try again.",
    response.status,
  );
}

export async function readCanvas(response: Response): Promise<Canvas> {
  const [canvas, { CanvasSchema }] = await Promise.all([
    response.json().catch(() => null),
    import("../schemas/canvas"),
  ]);
  const result = CanvasSchema.safeParse(canvas);
  if (!result.success) throw interrupted();
  return result.data;
}

// Don't commit a plan, question or research to history until the turn finishes.
// Otherwise a disconnected stream can leave a phantom plan or duplicate answers.
export async function readProgress(response: Response, onEvent: (event: Progress) => void) {
  if (!response.body) throw interrupted();
  const { ProgressSchema } = await import("../schemas/workflow");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  const messages: Progress[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw interrupted();
      const lines = (pending + value).split("\n");
      pending = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const parsed = ProgressSchema.safeParse(JSON.parse(line));
        if (!parsed.success) throw interrupted();
        const event = parsed.data;
        switch (event.type) {
          case "error":
            throw new SessionError(event.message, event.status || 502);
          case "state":
          case "retry":
            onEvent(event);
            break;
          case "done":
            if (!messages.length || messages.at(-1)?.type === "research") throw interrupted();
            return messages;
          case "research":
          case "plan":
          case "question":
          case "review":
          case "system":
            messages.push(event);
            break;
          default:
            throw interrupted();
        }
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
