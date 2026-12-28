import { createChatGPTHandler, type RateLimitBucket } from "@opencoredev/loginwithchatgpt-server";
import {
  appId,
  expired,
  forget,
  PlanError,
  random,
  seal,
  serverSecret,
  unseal,
  type Session,
} from "./session";
import { createCodexFetch } from "./codex-fetch";
import { visibleModels } from "./catalog";
import { retryTransport } from "./retry";

const send = createCodexFetch();
// Only anonymous per-worker counters survive a request. Prune expired entries
// on traffic so completed sessions do not accumulate in long-running workers.
const buckets = new Map<string, RateLimitBucket>();
let cleanupAt = 0;
const limits = {
  get(id: string) {
    const now = Date.now();
    if (now >= cleanupAt) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
      cleanupAt = now + 60_000;
    }
    return buckets.get(id);
  },
  set(id: string, value: RateLimitBucket) {
    buckets.set(id, value);
  },
  delete(id: string) {
    buckets.delete(id);
  },
};
const renewalPeriod = 5 * 60_000;
const lifetime = 10 * 60 * 60 * 1000;
const endpoint = "https://app.invalid/api/chatgpt";

// The SDK handler runs in-process. Its cookie and record are private to this
// request, restored only after verifying both halves of the browser session.
export function connection(
  session?: Session,
  options: {
    renewing?: boolean;
    signal?: AbortSignal;
    onRetry?: (attempt: number) => void;
    retriesUsed?: number;
  } = {},
) {
  const retry = retryTransport(options.onRetry, options.retriesUsed);
  let record = session?.record;
  let cookie = session?.sdkCookie || "";
  const labels = new Map<string, string>();
  const lowEffortModels = new Set<string>();
  const sdk = createChatGPTHandler({
    secret: serverSecret(),
    // Refresh early on /renew, where the updated record can return to the tab.
    // Cover the next renewal period plus a two-minute generation in flight.
    now: options.renewing ? () => Date.now() + renewalPeriod + 120_000 : Date.now,
    originator: appId,
    enableRealtime: false,
    sessionTtlMs: lifetime,
    sessionStore: {
      get: () => record,
      set: (_id, value) => {
        record = value;
      },
      delete: () => {
        record = undefined;
      },
    },
    responsesProxy: {
      allowedModels: session?.allowed || [],
      maxRequestBytes: 1024 * 1024,
      rateLimit: { store: limits, limit: 30, windowMs: 60000 },
    },
    fetch: async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : input).pathname;
      const generation = path.endsWith("/responses");
      const catalog = path.endsWith("/models");
      const signals = [AbortSignal.timeout(generation ? 120_000 : 15_000)];
      if (options.signal) signals.push(options.signal);
      if (init?.signal) signals.push(init.signal);
      const signal = AbortSignal.any(signals);
      const attempt = () => send(input, { ...init, cache: "no-store", redirect: "error", signal });
      // Only model discovery and generation are eligible. Never replay a login or a token exchange.
      const response = generation || catalog ? await retry(attempt, signal) : await attempt();
      if (catalog && response.ok) {
        const models = visibleModels(await response.json().catch(() => null), lowEffortModels);
        for (const item of models) labels.set(item.slug, item.display_name);
        return Response.json({ models });
      }
      if (!response.ok && (generation || catalog)) {
        await response.body?.cancel().catch(() => {});
        if (catalog) {
          if (response.status === 401) throw expired();
          if (response.status === 403)
            throw new PlanError(
              "This account cannot access models. Check workspace permissions.",
              403,
            );
          if (response.status === 429)
            throw new PlanError("Model refresh limit reached. Try again later.", 429);
          throw new PlanError("Couldn’t refresh models. Try again in a moment.", 503);
        }
        // Do not send upstream error bodies to logs or the browser.
        return new Response(null, { status: response.status });
      }
      return response;
    },
  });
  function request(path: string, method = "GET") {
    return new Request(endpoint + path, {
      method,
      headers: { cookie, origin: new URL(endpoint).origin },
    });
  }
  async function call(path: "/login" | "/logout" | "/status") {
    const response = await sdk.handler(request(path, path === "/status" ? "GET" : "POST"));
    if (!response.ok) throw new PlanError("ChatGPT is unavailable. Please try again.", 502);
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return response.json();
  }
  function snapshot(end: number): Session {
    if (!cookie || !record || record.tokensPlain) throw expired();
    return {
      sdkCookie: cookie,
      record,
      end,
      renewAt: session?.renewAt,
      allowed: session?.allowed,
      lowEffortModels: labels.size ? [...lowEffortModels] : session?.lowEffortModels,
    };
  }
  async function models() {
    const ids = await sdk.getModels(request("/models"));
    if (!ids) throw expired();
    return ids.map((slug) => ({ slug, display_name: labels.get(slug) || slug }));
  }
  return { call, snapshot, models, proxy: () => sdk.proxyFetch(request("/responses", "POST")) };
}

export async function beginDevice() {
  const sdk = connection();
  const device = await sdk.call("/login");
  const end = Math.min(device.expiresAt, Date.now() + 600000);
  if (
    !device.userCode ||
    !Number.isFinite(end) ||
    new URL(device.verificationUrl).origin !== "https://auth.openai.com"
  )
    throw expired();
  return {
    transaction: await seal(random(), sdk.snapshot(end)),
    code: device.userCode,
    interval: Math.max(1, device.interval) * 1000,
    end,
    url: device.verificationUrl,
  };
}

export async function advance(ticket: string, pending: boolean) {
  const { id, session } = await unseal(ticket);
  if (session.record.status !== (pending ? "pending" : "authenticated")) throw expired();
  const sdk = connection(session, { renewing: !pending });
  const status = await sdk.call("/status");
  if (status.status === "pending" && pending) {
    const next = sdk.snapshot(session.end);
    return {
      transaction: await seal(id, next),
      interval: (next.record.device?.interval || 5) * 1000,
    };
  }
  if (status.status !== "authenticated") {
    await forget(id);
    throw expired();
  }
  const end = pending ? Date.now() + lifetime : session.end;
  const next = sdk.snapshot(end);
  if (!next.record.tokensCipher) throw expired();
  next.renewAt = Math.min(end, Date.now() + renewalPeriod);
  return {
    ticket: await seal(id, next),
    account: status.user?.email || "ChatGPT",
    expires: next.renewAt,
    end,
  };
}

// Read-only, so a dropped response can be retried without repeating a token exchange.
// The caller renews under the cross-tab lock before using a stale session.
export async function restore(ticket: string) {
  const { session } = await unseal(ticket);
  if (session.record.status !== "authenticated" || !session.record.tokensCipher) throw expired();
  return {
    ticket,
    account: session.record.user?.email || "ChatGPT",
    expires: session.renewAt ?? 0,
    end: session.end,
  };
}

export async function disconnect(ticket: string) {
  const { id, session } = await unseal(ticket);
  await forget(id);
  await connection(session).call("/logout");
  return { cleared: true };
}
