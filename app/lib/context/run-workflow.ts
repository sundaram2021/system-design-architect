import { SessionError, wait } from "../chatgpt/browser";
import { backoff, maxDelay, maxRetries, transient } from "../chatgpt/recovery";
import type { DesignRequest, DiagramRequest, Progress, Selection } from "../schemas/workflow";
import { checkResponse, readProgress, readStep } from "./design-response";

export type Job =
  | { route: "design"; data: Omit<DesignRequest, "selection"> }
  | { route: "canvas"; data: Omit<DiagramRequest, "selection"> };

function waitForNetwork(signal: AbortSignal) {
  if (navigator.onLine !== false) return;
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    function cleanup() {
      window.removeEventListener("online", online);
      signal.removeEventListener("abort", abort);
    }
    function online() {
      cleanup();
      resolve();
    }
    function abort() {
      cleanup();
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
    window.addEventListener("online", online, { once: true });
  });
}

// Follow-ups use short JSON stages. A broken initial stream can switch to
// the same protocol with its last verified checkpoint, on any worker.
export async function runWorkflow(
  job: Job,
  select: () => Promise<Selection>,
  signal: AbortSignal,
  progress: (event: Progress) => void,
  save: (checkpoint: string) => void = () => {},
) {
  let checkpoint = job.data.checkpoint;
  let retriesUsed = 0;
  let steps = job.route === "design" && (job.data.phase === "follow_up" || !!checkpoint);
  let advances = 0;
  const remember = (value: string) => {
    checkpoint = value;
    save(value);
  };
  const layoutTimeout = job.route === "canvas" ? AbortSignal.timeout(30_000) : undefined;
  const deadline = layoutTimeout ? AbortSignal.any([signal, layoutTimeout]) : signal;
  let model: string | undefined;
  for (;;) {
    signal.throwIfAborted();
    const idle = new AbortController();
    let timer: number | undefined;
    const heartbeat = () => {
      window.clearTimeout(timer);
      // Streams flush every 8 seconds. JSON has a server-side 65 second deadline.
      timer = window.setTimeout(() => idle.abort(), steps ? 70_000 : 22_000);
    };
    try {
      if (job.route === "design") await waitForNetwork(signal);
      const selection = await select();
      model ??= selection.model;
      deadline.throwIfAborted();
      heartbeat();
      const response = await fetch("/api/" + job.route, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: steps ? "application/json" : "application/x-ndjson",
        },
        cache: "no-store",
        body: JSON.stringify({
          ...job.data,
          selection: { ...selection, model },
          checkpoint,
          retriesUsed,
        }),
        signal: AbortSignal.any([deadline, idle.signal]),
      }).catch((error) => {
        if (error instanceof TypeError)
          throw new SessionError("Couldn’t reach the design server.", 503, true);
        throw error;
      });
      await checkResponse(response);
      if (steps && !response.headers.get("content-type")?.includes("application/x-ndjson")) {
        const reply = await readStep(response);
        retriesUsed = Math.max(retriesUsed, reply.retriesUsed);
        const result = reply.result;
        if (result.type === "error") {
          if (result.checkpoint) remember(result.checkpoint);
          throw new SessionError(result.message, result.status ?? 502, result.resumable);
        }
        if (result.type === "done") return { route: "design" as const, messages: result.messages };
        // Decision, research, draft, review, revision and re-review are bounded.
        if (++advances > 6 || result.checkpoint === checkpoint)
          throw new SessionError(
            "The design stopped making progress. Your diagram is unchanged.",
            422,
          );
        remember(result.checkpoint);
        progress({ type: "state", state: result.state });
        continue;
      }
      return await readProgress(
        response,
        job.route,
        (event) => {
          if (signal.aborted) return;
          if (event.type === "checkpoint") return remember(event.checkpoint);
          if (event.type === "retry") retriesUsed = Math.max(retriesUsed, event.attempt);
          progress(event);
        },
        heartbeat,
      );
    } catch (error) {
      window.clearTimeout(timer);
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
      if (job.route === "design") {
        // If short requests also keep failing, allow one streaming attempt.
        steps = !(steps && (idle.signal.aborted || retriesUsed === 3));
      }
      await wait(backoff(retriesUsed, delay), signal);
    } finally {
      window.clearTimeout(timer);
    }
  }
}
