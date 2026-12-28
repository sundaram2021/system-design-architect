import { retryAfter, transient } from "../chatgpt/recovery";
import { SessionError } from "../chatgpt/browser";
import type { Canvas } from "../schemas/canvas";
import type { Progress, StreamEvent } from "../schemas/workflow";

const interrupted = () =>
  new SessionError(
    "The server response was interrupted. Your existing design is unchanged.",
    502,
    true,
  );

export async function readStep(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) throw interrupted();
  const { DesignStepSchema } = await import("../schemas/workflow");
  const parsed = DesignStepSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw interrupted();
  return parsed.data;
}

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
    transient.has(response.status),
    retryAfter(response.headers.get("retry-after")),
  );
}

// A checkpoint is safe to keep mid-turn. Visible content stays provisional
// until the matching terminal event, even across automatic reconnects.
export async function readProgress(
  response: Response,
  route: "design" | "canvas",
  onEvent: (event: Extract<StreamEvent, { type: "state" | "retry" | "checkpoint" }>) => void,
  heartbeat: () => void,
) {
  if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson"))
    throw interrupted();
  const { StreamEventSchema } = await import("../schemas/workflow");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  const messages: Progress[] = [];
  let diagram: Canvas | undefined;
  try {
    while (true) {
      const { done, value } = await reader.read();
      heartbeat();
      const lines = (pending + decoder.decode(value, { stream: !done })).split("\n");
      pending = done ? "" : lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const parsed = StreamEventSchema.safeParse(JSON.parse(line));
        if (!parsed.success) throw interrupted();
        const event = parsed.data;
        switch (event.type) {
          case "error":
            throw new SessionError(event.message, event.status || 502, event.resumable);
          case "state":
          case "retry":
          case "checkpoint":
            onEvent(event);
            break;
          case "diagram":
            if (route !== "canvas" || diagram) throw interrupted();
            diagram = event.diagram;
            break;
          case "done":
            if (route === "canvas") {
              if (!diagram) throw interrupted();
              return { route, diagram };
            }
            if (!messages.length || messages.at(-1)?.type === "research") throw interrupted();
            return { route, messages };
          default:
            if (route !== "design") throw interrupted();
            messages.push(event);
        }
      }
      if (done) throw interrupted();
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof SessionError) throw error;
    throw interrupted();
  } finally {
    reader.releaseLock();
  }
}
