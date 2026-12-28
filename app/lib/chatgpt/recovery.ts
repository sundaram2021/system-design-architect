// One budget per user action, including both provider retries and stream resumes.
export const maxRetries = 5;
export const transient = new Set([408, 500, 502, 503, 504]);
export const maxDelay = 4000;

export function retryAfter(value: string | null) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(ms) ? 0 : Math.max(0, ms);
}

export function backoff(attempt: number, requestedDelay: number) {
  return Math.max(requestedDelay, Math.min(2000, 250 * 2 ** (attempt - 1)) + Math.random() * 150);
}
