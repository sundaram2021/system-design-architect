export class SessionError extends Error {
  status: number;
  constructor(
    message: string,
    status: number,
    public resumable = false,
    public delay = 0,
  ) {
    super(message);
    this.status = status;
  }
}

export type Grant = { ticket: string; expires: number; end: number };
export type Account = Grant & { account: string };

export async function request<T>(action: string, data: object = {}, keepalive = false): Promise<T> {
  const timeout = AbortSignal.timeout(action === "restore" ? 4_000 : 22_000);
  try {
    const response = await fetch("/api/chatgpt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...data }),
      cache: "no-store",
      keepalive,
      signal: timeout,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result)
      throw new SessionError(
        result?.error || "ChatGPT is unavailable. Try again shortly.",
        response.status,
      );
    return result;
  } catch (error) {
    if (error instanceof SessionError) throw error;
    throw new SessionError(
      timeout.aborted
        ? "ChatGPT took too long to respond. Try again."
        : "Can’t connect to ChatGPT. Check your connection and try again.",
      503,
    );
  }
}

export async function loadModels(ticket: string) {
  const [result, { CatalogSchema }] = await Promise.all([
    request<unknown>("models", { ticket }),
    import("../schemas/workflow"),
  ]);
  const parsed = CatalogSchema.safeParse(result);
  if (!parsed.success)
    throw new SessionError("Couldn’t read the model list. Try refreshing it.", 502);
  return parsed.data;
}

export type Challenge = { code: string; url: string; end: number };
type Poll = { transaction: string; interval: number };

export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      window.clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function loginDevice(signal: AbortSignal, show: (value: Challenge) => void) {
  const start = await request<Challenge & Poll>("device", { consent: true });
  let { transaction, interval } = start;
  try {
    signal.throwIfAborted();
    if (new URL(start.url).origin !== "https://auth.openai.com")
      throw new Error("Invalid sign-in address.");
    show({ code: start.code, url: start.url, end: start.end });
    while (Date.now() < start.end) {
      await wait(interval, signal);
      const result = await request<Account | Poll>("poll", { transaction });
      if ("ticket" in result) {
        transaction = "";
        if (signal.aborted) void request("logout", { ticket: result.ticket }, true).catch(() => {});
        return result;
      }
      ({ transaction, interval } = result);
    }
    throw new Error("The code expired. Start sign-in again.");
  } finally {
    if (transaction) void request("cancel", { transaction }, true).catch(() => {});
  }
}
