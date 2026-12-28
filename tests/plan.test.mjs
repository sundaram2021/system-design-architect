import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { spawn } from "node:child_process";
import { createServer, request as relay } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { exercise } from "./workflow.mjs";

const port = process.env.TEST_PORT || "3762";
const origin = "http://127.0.0.1:" + port;
const children = [];
let proxy;
let worker = 0;
before(async () => {
  const ports = [Number(port) + 100, Number(port) + 200];
  await Promise.all(
    ports.map(async (workerPort) => {
      const server = spawn(
        process.execPath,
        [
          "--import",
          "./tests/fake-provider.mjs",
          "node_modules/next/dist/bin/next",
          "start",
          "-H",
          "127.0.0.1",
          "-p",
          String(workerPort),
        ],
        {
          stdio: "inherit",
          env: {
            ...process.env,
            LWC_SECRET: "",
            CHATGPT_ORIGIN: "",
            CHATGPT_SESSION_SECRET: "",
            CHATGPT_CLIENT_ID: "",
            CHATGPT_HOST_ID: "",
            CHATGPT_PLAN_SCOPE: "",
            NEXT_TELEMETRY_DISABLED: "1",
            EXA_API_KEY: "fixture",
            TEST_CATALOG_OUTAGE: "1",
            NODE_ENV: "production",
          },
        },
      );
      children.push(server);
      for (let i = 0; i < 120; i++) {
        if (server.exitCode !== null) break;
        if ((await fetch("http://127.0.0.1:" + workerPort).catch(() => null))?.ok) return;
        await wait(100);
      }
      throw new Error("Build the app before running the tests.");
    }),
  );
  // Deliver successive browser calls to different workers, like a serverless deployment.
  proxy = createServer((req, res) => {
    const upstream = relay(
      {
        hostname: "127.0.0.1",
        port: ports[worker++ % 2],
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  await new Promise((resolve) => proxy.listen(Number(port), "127.0.0.1", resolve));
});
after(() => {
  proxy?.close();
  for (const child of children) child.kill();
});

function tab() {
  let cookie = "";
  async function post(route, data, headers = {}) {
    const form = data instanceof FormData;
    const res = await fetch(origin + "/api/" + route, {
      method: "POST",
      headers: {
        origin,
        cookie,
        ...(!form && { "content-type": "application/json" }),
        ...headers,
      },
      body: form ? data : JSON.stringify(data),
    });
    for (const value of res.headers.getSetCookie()) {
      assert.match(value, /HttpOnly/i);
      cookie = value.split(";")[0];
    }
    return res;
  }
  async function auth(action, data, expected = 200) {
    const res = await post("chatgpt", { action, ...data });
    const body = await res.json();
    assert.equal(res.status, expected, body.error);
    assert.doesNotMatch(
      JSON.stringify(body),
      /test-access|test-refresh|fixture-authorization|fixture-verifier|fixture-account|tokensCipher|deviceAuthId/,
    );
    return body;
  }
  async function login() {
    let step = await auth("device", { consent: true });
    assert.equal(step.code, "TEST-CODE");
    assert.equal(new URL(step.url).origin, "https://auth.openai.com");
    for (let i = 0; i < 5 && step.transaction; i++) {
      if (i) await wait(step.interval + 20);
      step = await auth("poll", { transaction: step.transaction });
    }
    assert.equal(step.account, "test@example.com");
    return step;
  }
  return { post, auth, login };
}

test("Vercel preview uses its HTTPS host without site configuration", async () => {
  const host = "project-preview-123.vercel.app";
  const result = await new Promise((resolve, reject) => {
    const req = relay(
      origin + "/api/chatgpt",
      {
        method: "POST",
        headers: {
          host,
          origin: "https://" + host,
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
        },
      },
      (res) => {
        res.resume();
        resolve({ status: res.statusCode, cookie: res.headers["set-cookie"]?.[0] || "" });
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify({ action: "device", consent: true }));
  });
  assert.equal(result.status, 200);
  assert.match(result.cookie, /^__Host-/);
  assert.match(result.cookie, /; Secure/i);
  assert.match(result.cookie, /; HttpOnly/i);
  assert.match(result.cookie, /; SameSite=Strict/i);
});

test("device login needs same-origin consent and supports cancel", async () => {
  const { auth, post } = tab();
  const start = { action: "device", consent: true };
  assert.equal((await post("chatgpt", start, { origin: "https://other.example" })).status, 403);
  assert.equal((await post("chatgpt", start, { "sec-fetch-site": "cross-site" })).status, 403);
  await auth("device", {}, 403);
  const { transaction } = await auth("device", { consent: true });
  await tab().auth("poll", { transaction }, 401);
  await auth("models", { ticket: transaction }, 401);
  await auth("cancel", { transaction });
  await auth("poll", { transaction }, 401);
});

test("account catalog, refresh rotation, session isolation and logout", async () => {
  const { auth, login } = tab();
  const session = await login();
  const initial = await auth("models", session);
  assert.deepEqual(
    initial.models.map((m) => m.slug),
    ["first", "chosen"],
  );
  const second = await auth("models", initial);
  assert.deepEqual(initial.models, second.models);
  const refreshed = await auth("models", second);
  assert.deepEqual(refreshed.models.at(-1), { slug: "future", display_name: "New Model" });
  assert.equal(refreshed.models.length, 3);
  await tab().auth("models", initial, 401);
  const rotated = await auth("renew", refreshed);
  await auth("models", refreshed, 401);
  assert.equal((await auth("models", rotated)).models[0].slug, "after-renewal");
  assert.equal((await auth("logout", rotated)).cleared, true);
  await auth("models", rotated, 401);
});

test("selected model powers the full workflow and failures stop generation", async () => {
  const { auth, login, post } = tab();
  const { ticket } = await auth("models", await login());
  await exercise(post, { ticket, model: "chosen" });
});

async function designClient() {
  const { auth, login, post } = tab();
  const { ticket } = await auth("models", await login());
  return async (content) => {
    const messages = [{ type: "user", content, id: "request", timestamp: 1 }];
    const response = await post("design", { selection: { ticket, model: "chosen" }, messages });
    assert.equal(response.status, 200);
    return (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  };
}

test("network and temporary upstream failures recover before output begins", async () => {
  const design = await designClient();
  for (const [name, attempts] of [
    ["test-network", 1],
    ["test-recover", 2],
  ]) {
    const events = await design(name);
    assert.deepEqual(
      events.map((e) => e.type),
      [...Array(attempts).fill("retry"), "question", "done"],
    );
    assert.deepEqual(
      events.slice(0, attempts).map((e) => e.attempt),
      attempts === 1 ? [1] : [1, 2],
    );
  }
});

test("the retry budget is bounded and upstream errors are kept private", async () => {
  const design = await designClient();
  const events = await design("test-permanent");
  assert.deepEqual(
    events.map((e) => e.type),
    ["retry", "retry", "error"],
  );
  assert.equal(events.at(-1).status, 503);
  assert.doesNotMatch(JSON.stringify(events), /sensitive upstream detail/);
});

test("no replay on auth, unavailable model, quota, long waits or partial streams", async () => {
  const design = await designClient();
  for (const [name, status] of [
    ["test-auth-error", 401],
    ["test-unavailable", 409],
    ["test-bad-request", 409],
    ["test-quota", 429],
    ["test-long-wait", 503],
    ["test-partial", 502],
    ["test-stream-limit", 429],
  ]) {
    const events = await design(name);
    assert.deepEqual(
      events.map((e) => e.type),
      ["error"],
      name,
    );
    assert.equal(events[0].status, status, name);
  }
});

test("invalid agent payloads cannot create an approved plan or broken diagram", async () => {
  const { auth, login, post } = tab();
  const { ticket } = await auth("models", await login());
  const selection = { ticket, model: "chosen" };
  const user = (content) => ({ type: "user", id: "start", timestamp: 1, content });
  const question = {
    type: "question",
    id: "followup",
    question: "Usage?",
    allowCustom: true,
    options: [],
    timestamp: 2,
  };
  async function followUp(text) {
    const response = await post("design", {
      selection,
      messages: [user("Design a service"), question, user(text)],
    });
    assert.equal(response.status, 200);
    return (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  }
  for (const [scenario, reason] of [
    ["invalid-question", /invalid plan/],
    ["invalid-research", /research response/],
    ["invalid-review", /reviewer/],
  ]) {
    const events = await followUp(scenario);
    assert.equal(events.at(-1).type, "error", scenario);
    assert.match(events.at(-1).message, reason);
    assert.ok(!events.some((e) => e.type === "plan" || e.type === "done"));
  }
  const progress = await followUp("invalid-search");
  assert.deepEqual(progress.find((e) => e.type === "research").sources, []);
  const { plan, review } = progress.find((e) => e.type === "plan");
  const canvas = async (name) =>
    post("canvas", {
      selection,
      plan: {
        ...plan,
        components: plan.components.map((item, i) => (i ? item : { ...item, name })),
      },
      review: review.feedback,
    });
  const repaired = await canvas("invalid-layout");
  assert.equal((await repaired.json()).summary, "Reconstructed from plan.");
  const invalid = await canvas("invalid-final");
  assert.equal(invalid.status, 502);
  assert.match((await invalid.json()).error, /missing approved components/);
  assert.equal((await post("design", { selection, messages: [user("  ")] })).status, 400);
  assert.equal(
    (await post("design", { selection, messages: [user("Service")], phase: "unsafe" })).status,
    400,
  );
  assert.equal((await post("canvas", { selection, review: 123, plan })).status, 400);
});

const streamHeaders = { accept: "application/x-ndjson" };
const questionTurn = (content) => [
  { type: "user", content: "Build a record store", id: "start", timestamp: 1 },
  {
    type: "question",
    id: "q",
    timestamp: 2,
    question: "What should it store?",
    allowCustom: true,
    answered: true,
    options: [
      { id: "a", label: "Receipts" },
      { id: "b", label: "Invoices" },
      { id: "c", label: "All of the above" },
    ],
  },
  { type: "user", content, id: "answer", timestamp: 3 },
];
const snapshots = (events) => events.filter((event) => event.type === "checkpoint");
async function streamClient() {
  const { auth, login, post } = tab();
  const { ticket } = await auth("models", await login());
  const selection = { ticket, model: "chosen" };
  async function stream(route, data) {
    const response = await post(route, { selection, ...data }, streamHeaders);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/x-ndjson/);
    return (await response.text())
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }
  return { stream, post, selection };
}

test(
  "a slow model sends headers and a keepalive before any content",
  { timeout: 20000 },
  async () => {
    const { post, selection } = await streamClient();
    const messages = [{ id: "request", timestamp: 1, type: "user", content: "slow-question" }];
    const start = Date.now();
    const response = await post("design", { selection, messages }, streamHeaders);
    const reader = response.body.getReader();
    const first = await reader.read();
    assert.equal(new TextDecoder().decode(first.value), "\n");
    assert.ok(Date.now() - start < 3000, "First byte should not wait for the model.");
    const keepalive = await reader.read();
    assert.equal(new TextDecoder().decode(keepalive.value), "\n");
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      rest += new TextDecoder().decode(value);
    }
    assert.deepEqual(
      rest
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line).type),
      ["checkpoint", "question", "done"],
    );
  },
);

test("retry after a disconnect resumes on the other worker with the same answer", async () => {
  const { stream } = await streamClient();
  const messages = questionTurn("All of the above");
  const first = await stream("design", { messages });
  const stages = snapshots(first);
  assert.equal(stages.length, 4);
  // The tab lost the stream after receiving a validated draft, before review.
  const { checkpoint } = stages[2];
  assert.doesNotMatch(checkpoint, /Invoices|Postgres|test-access|record store/i);
  const retry = await stream("design", { messages, checkpoint });
  assert.equal(snapshots(retry).length, 1, "only the reviewer should run");
  assert.equal(retry.filter((e) => e.type === "research").length, 1);
  assert.equal(retry.filter((e) => e.type === "plan").length, 1);
  const { plan, review } = retry.find((e) => e.type === "plan");
  assert.equal(review.status, "approved");
  assert.equal(retry.at(-1).type, "done");
  const data = { plan, review: review.feedback };
  const canvas = await stream("canvas", data);
  const [layout, final] = snapshots(canvas);
  const resumed = await stream("canvas", { ...data, checkpoint: layout.checkpoint });
  assert.equal(snapshots(resumed).length, 1);
  assert.deepEqual(resumed.at(-2), canvas.at(-2));
  const replay = await stream("canvas", { ...data, checkpoint: final.checkpoint });
  assert.deepEqual(
    replay.map((e) => e.type),
    ["diagram", "done"],
  );
  assert.equal(replay[0].diagram.nodes.length, 2);
});

test("interrupted reviews are never cached or converted to an approval", async () => {
  const { stream } = await streamClient();
  const messages = questionTurn("interrupt-review");
  const first = await stream("design", { messages });
  assert.equal(snapshots(first).length, 3);
  const retry = await stream("design", {
    messages,
    checkpoint: snapshots(first).at(-1).checkpoint,
  });
  assert.equal(snapshots(retry).length, 0);
  for (const events of [first, retry]) {
    assert.equal(events.at(-1).type, "error");
    assert.equal(events.at(-1).status, 502);
    assert.ok(!events.some((e) => e.type === "plan" || e.type === "done"));
  }
});

test("a checkpoint cannot carry work to another conversation or tab", async () => {
  const { stream } = await streamClient();
  const messages = [questionTurn("A")[0]];
  const [{ checkpoint }] = snapshots(await stream("design", { messages }));
  const repeat = await stream("design", { messages, checkpoint });
  assert.deepEqual(
    repeat.map((e) => e.type),
    ["question", "done"],
  );
  const other = await streamClient();
  for (const result of [
    await stream("design", {
      messages: [{ ...messages[0], content: "Other service" }],
      checkpoint,
    }),
    await stream("design", { messages, checkpoint: checkpoint.slice(0, -10) }),
    await other.stream("design", { messages, checkpoint }),
  ]) {
    assert.equal(snapshots(result).length, 1);
    assert.equal(result.at(-1).type, "done");
  }
});

test("a clear request can go directly to review without forced questions or research", async () => {
  const { stream } = await streamClient();
  const messages = [{ id: "request", timestamp: 1, type: "user", content: "simple-service" }];
  const events = await stream("design", { messages });
  assert.deepEqual(
    events.map((event) => event.type),
    ["checkpoint", "state", "checkpoint", "plan", "done"],
  );
  assert.equal(events[1].state, "validating");
  assert.equal(events[3].review.status, "approved");
  assert.equal(events[3].status, "pending");
});

test("a silent provider times out before the turn deadline", { timeout: 60000 }, async () => {
  const { stream } = await streamClient();
  const messages = [{ id: "request", timestamp: 1, type: "user", content: "test-stalled" }];
  const events = await stream("design", { messages });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "error");
  assert.equal(events[0].status, 504);
  assert.match(events[0].message, /took too long/);
});
