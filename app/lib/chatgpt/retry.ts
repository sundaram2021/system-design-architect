import { setTimeout as sleep } from "node:timers/promises";

const transient = new Set([408, 500, 502, 503, 504]);
const maxDelay = 4000;

function retryAfter(value: string | null) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(ms) ? 0 : Math.max(0, ms);
}

// One shared budget for a turn, including parallel researchers. A successful
// response ends the retry scope before anyone reads the generation stream.
export function retryTransport(onRetry?: (attempt: number) => void) {
  let retries = 0;
  return async (send: () => Promise<Response>, signal: AbortSignal) => {
    for (;;) {
      signal.throwIfAborted();
      let failed: Response | undefined;
      let requestedDelay = 0;
      try {
        const response = await send();
        requestedDelay = retryAfter(response.headers.get("retry-after"));
        if (!transient.has(response.status) || requestedDelay > maxDelay || retries >= 2)
          return response;
        failed = response;
      } catch (error) {
        // fetch reports network failures as TypeError. Never replay an abort or a timeout.
        if (signal.aborted || !(error instanceof TypeError) || retries >= 2) throw error;
      }
      const attempt = ++retries;
      const delay = Math.max(requestedDelay, 300 * 2 ** (attempt - 1) + Math.random() * 200);
      await failed?.body?.cancel().catch(() => {});
      signal.throwIfAborted();
      onRetry?.(attempt);
      await sleep(delay, undefined, { signal });
    }
  };
}
