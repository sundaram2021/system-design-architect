import { SessionError, wait } from "../chatgpt/browser";
import { backoff, maxDelay, maxRetries, transient } from "../chatgpt/recovery";
import type { DesignRequest, DiagramRequest, Progress, Selection } from "../schemas/workflow";
import { checkResponse, readProgress } from "./design-response";

export type Job =
  | { route: "design"; data: Omit<DesignRequest, "selection"> }
  | { route: "canvas"; data: Omit<DiagramRequest, "selection"> };

// Keep only the latest verified checkpoint between attempts. readProgress
// starts a fresh message buffer each time, so partial turns can't duplicate.
export async function runWorkflow(
  job: Job,
  select: () => Promise<Selection>,
  signal: AbortSignal,
  progress: (event: Progress) => void,
) {
  let checkpoint: string | undefined;
  let retriesUsed = 0;
  const selection = await select();
  // An approved plan already contains the full graph. Bound the wait for layout.
  const layoutTimeout = job.route === "canvas" ? AbortSignal.timeout(30_000) : undefined;
  const deadline = layoutTimeout ? AbortSignal.any([signal, layoutTimeout]) : signal;
  for (;;) {
    signal.throwIfAborted();
    // The server sends a heartbeat every 8 s. A silent socket can otherwise
    // stay open until the full turn expires without ever triggering a retry.
    const idle = new AbortController();
    let timer: number | undefined;
    const heartbeat = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => idle.abort(), 22_000);
    };
    try {
      heartbeat();
      const response = await fetch("/api/" + job.route, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
        cache: "no-store",
        body: JSON.stringify({ ...job.data, selection, checkpoint, retriesUsed }),
        signal: AbortSignal.any([deadline, idle.signal]),
      }).catch((error) => {
        if (error instanceof TypeError)
          throw new SessionError("Couldn’t reach the design server.", 503, true);
        throw error;
      });
      await checkResponse(response);
      return await readProgress(
        response,
        job.route,
        (event) => {
          if (signal.aborted) return;
          if (event.type === "checkpoint") {
            checkpoint = event.checkpoint;
            return;
          }
          if (event.type === "retry") retriesUsed = Math.max(retriesUsed, event.attempt);
          progress(event);
        },
        heartbeat,
      );
    } catch (error) {
      signal.throwIfAborted();
      const delay = error instanceof SessionError ? error.delay : 0;
      const temporary = error instanceof SessionError && transient.has(error.status);
      const canResume = idle.signal.aborted || (error instanceof SessionError && error.resumable);
      if (layoutTimeout?.aborted || !canResume || retriesUsed >= maxRetries || delay > maxDelay) {
        if (job.route === "canvas" && (layoutTimeout?.aborted || temporary || canResume)) {
          const { layoutApprovedPlan } = await import("../services/canvas-layout");
          signal.throwIfAborted();
          return { route: "canvas" as const, diagram: layoutApprovedPlan(job.data.plan) };
        }
        if (idle.signal.aborted) throw new SessionError("The connection timed out.", 504);
        throw error;
      }
      progress({ type: "retry", attempt: ++retriesUsed });
      await wait(backoff(retriesUsed, delay), signal);
      // Another tab may have rotated the browser binding during a long turn.
      // Preserve the original model and refresh only the session.
      selection.ticket = (await select()).ticket;
    } finally {
      window.clearTimeout(timer);
    }
  }
}
