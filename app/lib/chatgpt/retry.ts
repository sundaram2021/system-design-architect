import { setTimeout as sleep } from "node:timers/promises";

import { transient, maxDelay, maxRetries, backoff, retryAfter } from "./recovery";

// One shared budget for a turn, including parallel researchers. A successful
// response ends the retry scope before anyone reads the generation stream.
export function retryTransport(onRetry?: (attempt: number) => void, used = 0) {
  let retries = used;
  return async (send: () => Promise<Response>, signal: AbortSignal) => {
    for (;;) {
      signal.throwIfAborted();
      let failed: Response | undefined;
      let requestedDelay = 0;
      try {
        const response = await send();
        requestedDelay = retryAfter(response.headers.get("retry-after"));
        if (!transient.has(response.status) || requestedDelay > maxDelay || retries >= maxRetries)
          return response;
        failed = response;
      } catch (error) {
        // fetch reports network failures as TypeError. Never replay an abort or a timeout.
        if (signal.aborted || !(error instanceof TypeError) || retries >= maxRetries) throw error;
      }
      const attempt = ++retries;
      const delay = backoff(attempt, requestedDelay);
      await failed?.body?.cancel().catch(() => {});
      signal.throwIfAborted();
      onRetry?.(attempt);
      await sleep(delay, undefined, { signal });
    }
  };
}
