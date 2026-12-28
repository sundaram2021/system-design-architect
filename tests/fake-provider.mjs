// Loaded only by the isolated test server. No requests reach a provider.
import { answer } from "./answers.mjs";

const issuer = "https://auth.openai.com";
let count = 0;
let catalogOutage = true;
const tries = new Map();
const attempts = new Map();
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { url } = request;
  const target = new URL(url);
  if (target.hostname === "127.0.0.1") return original(input, init);
  if (target.hostname === "api.exa.ai") {
    const body = await request.json();
    if (!body.query || body.numResults !== 5 || body.contents?.text !== true)
      return new Response(null, { status: 400 });
    return Response.json({
      results: [
        {
          title: "Guide",
          text: "Indexed record storage.",
          url: body.query.includes("invalid-search")
            ? "invalid source"
            : "https://example.org/guide",
        },
      ],
    });
  }
  if (target.hostname === "registry.npmjs.org") return Response.json({ version: "0.200.0" });
  if (url === issuer + "/api/accounts/deviceauth/usercode") {
    const id = crypto.randomUUID();
    return Response.json({ device_auth_id: id, user_code: "TEST-CODE", interval: 1 });
  }
  if (url === issuer + "/api/accounts/deviceauth/token") {
    const { device_auth_id: id, user_code: code } = await request.json();
    if (!id || code !== "TEST-CODE") throw new Error("Missing device session");
    if (!attempts.has(id)) {
      attempts.set(id, true);
      return new Response(null, { status: 403 });
    }
    return Response.json({
      authorization_code: "fixture-authorization",
      code_verifier: "fixture-verifier",
      code_challenge: "fixture-challenge",
    });
  }
  if (url === issuer + "/oauth/token") {
    if (request.headers.get("content-type")?.includes("application/json")) {
      const body = await request.json();
      if (body.grant_type !== "refresh_token" || body.refresh_token !== "test-refresh")
        return new Response(null, { status: 400 });
      return Response.json({
        access_token: "test-access-renewed",
        refresh_token: "test-refresh-new",
        expires_in: 3600,
        id_token:
          "test." +
          Buffer.from(
            JSON.stringify({
              "https://api.openai.com/auth": { chatgpt_account_id: "fixture-account" },
            }),
          ).toString("base64url") +
          ".test",
      });
    }
    const form = new URLSearchParams(await request.text());
    if (form.get("code") !== "fixture-authorization") return new Response(null, { status: 400 });
    const profile = {
      email: "test@example.com",
      sub: "fixture",
      "https://api.openai.com/auth": { chatgpt_account_id: "fixture-account" },
    };
    return Response.json({
      id_token: "test." + Buffer.from(JSON.stringify(profile)).toString("base64url") + ".test",
      access_token: "test-access",
      refresh_token: "test-refresh",
      expires_in: 360,
    });
  }
  if (
    target.hostname !== "chatgpt.com" ||
    !["Bearer test-access", "Bearer test-access-renewed"].includes(
      request.headers.get("authorization"),
    ) ||
    request.headers.get("chatgpt-account-id") !== "fixture-account" ||
    !target.searchParams.has("client_version")
  ) {
    return new Response(null, { status: 401 });
  }
  if (target.pathname.endsWith("/models")) {
    if (process.env.TEST_CATALOG_OUTAGE && catalogOutage) {
      catalogOutage = false;
      return new Response(null, { status: 503 });
    }
    return Response.json({
      models: [
        ...(request.headers.get("authorization") === "Bearer test-access-renewed"
          ? [{ slug: "after-renewal", visibility: "list" }]
          : []),
        { slug: "first", visibility: "list", display_name: "First Model" },
        { slug: "hidden", visibility: "hide", display_name: "Internal" },
        {
          slug: "chosen",
          visibility: "list",
          display_name: "Chosen Model",
          supported_reasoning_levels: [{ effort: "low" }, { effort: "medium" }],
        },
        { slug: "chosen", display_name: "Duplicate" },
        { slug: "disabled", available: false },
        { slug: "", display_name: "Missing identifier" },
        null,
      ],
      data: [
        { id: "internal", visibility: "hide" },
        ...(count++ ? [{ id: "future", display_name: "New Model" }] : []),
      ],
    });
  }
  if (!target.pathname.endsWith("/responses")) throw new Error("Unexpected endpoint");
  const body = await request.json();
  if (
    body.store !== false ||
    body.stream !== true ||
    !Array.isArray(body.input) ||
    body.model !== "chosen" ||
    body.input.some((item) => item.role === "system") ||
    "temperature" in body ||
    "max_output_tokens" in body
  ) {
    return new Response(null, { status: 400 });
  }
  const content = JSON.stringify(body.input);
  const routing =
    body.instructions.includes("expert system architect") && !content.includes("RESEARCH DATA");
  const quick =
    routing ||
    body.instructions.includes("Research Analyst") ||
    body.instructions.includes("visual diagram generator");
  if (body.reasoning?.effort !== (quick ? "low" : "medium"))
    throw new Error("Unexpected reasoning effort");
  if (
    content.includes("All of the above") &&
    (!content.includes("Receipts") || !content.includes("Invoices"))
  )
    return new Response(null, { status: 400 });
  if (content.includes("interrupt-review") && body.instructions.includes("Principal Architect"))
    return new Response('data: {"type":"response.output_text.delta","delta":"partial"}\n\n', {
      headers: { "Content-Type": "text/event-stream" },
    });
  if (content.includes("slow-question")) await new Promise((resolve) => setTimeout(resolve, 8500));
  const scenario = content.match(
    /test-(?:network|permanent|recover|long-wait|unavailable|auth-error|bad-request|stalled|layout-retry)/,
  )?.[0];
  if (scenario) {
    const n = (tries.get(scenario) || 0) + 1;
    tries.set(scenario, n);
    if (scenario === "test-network" && n === 1) throw new TypeError("fetch failed");
    if (scenario === "test-recover" && n < 3)
      return new Response(null, { status: n === 1 ? 502 : 503 });
    if (scenario === "test-permanent")
      return new Response("sensitive upstream detail", { status: 503 });
    if (scenario === "test-layout-retry" && n === 1) return new Response(null, { status: 502 });
    if (scenario === "test-long-wait")
      return new Response(null, { status: 503, headers: { "Retry-After": "60" } });
    if (scenario === "test-unavailable") return new Response(null, { status: 404 });
    if (scenario === "test-auth-error") return new Response(null, { status: 401 });
    if (scenario === "test-bad-request") return new Response(null, { status: 400 });
    if (scenario === "test-stalled")
      return new Promise((_, reject) =>
        request.signal.addEventListener("abort", () => reject(request.signal.reason), {
          once: true,
        }),
      );
  }
  if (content.includes("test-quota"))
    return Response.json({ error: { message: "Rate limit" } }, { status: 429 });
  const text = answer(body);
  const event = (value) => "data: " + JSON.stringify(value) + "\n\n";
  if (content.includes("test-completed-text") || content.includes("test-refusal")) {
    const part = content.includes("test-refusal")
      ? { type: "refusal", refusal: "Unaccepted request" }
      : { type: "output_text", text };
    return new Response(
      event({ type: "response.output_text.delta", delta: text.slice(0, 10) }) +
        event({
          type: "response.completed",
          response: {
            output: [{ type: "message", content: [part] }],
          },
        }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }
  if (JSON.stringify(body.input).includes("test-stream-limit")) {
    const stream =
      event({ type: "response.output_text.delta", delta: "partial" }) +
      event({
        type: "response.failed",
        response: {
          error: { code: "subscription_sharing_usage_limit_exceeded" },
        },
      });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream" },
    });
  }
  const stream =
    event({ type: "response.output_text.delta", delta: text }) +
    (JSON.stringify(body.input).includes("test-partial")
      ? ""
      : event({
          type: "response.completed",
          response: { output: [], usage: { input_tokens: 100 } },
        }));
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream" },
  });
};
