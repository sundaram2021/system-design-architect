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

test("restore requires this browser, preserves the ten-hour deadline and respects logout", async () => {
  const { auth, login, post } = tab();
  const start = Date.now();
  const session = await login();
  const lifetime = 10 * 60 * 60 * 1000;
  assert.ok(session.end >= start + lifetime && session.end <= Date.now() + lifetime);
  const resumed = await auth("restore", session);
  assert.deepEqual(resumed, session);
  await tab().auth("restore", session, 401);
  const catalog = await auth("models", resumed);
  const res = await post("chatgpt", { action: "renew", ticket: catalog.ticket });
  assert.equal(res.status, 200);
  const maxAge = Number(/Max-Age=(\d+)/i.exec(res.headers.get("set-cookie"))?.[1]);
  assert.ok(maxAge <= 36000 && maxAge >= 35970);
  const renewed = await res.json();
  assert.equal(renewed.end, session.end);
  await auth("restore", session, 401);
  assert.equal((await auth("restore", renewed)).ticket, renewed.ticket);
  await auth("logout", renewed);
  await auth("restore", renewed, 401);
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
    ["retry", "retry", "retry", "retry", "retry", "error"],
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
  const retry = await stream("design", { messages, checkpoint, retriesUsed: 1 });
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

test("a checkpoint cannot carry work to another conversation or login", async () => {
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

test("resuming a stream shares the remaining provider retry budget", async () => {
  const { stream, post, selection } = await streamClient();
  const messages = [{ id: "1", timestamp: 1, type: "user", content: "test-permanent" }];
  const events = await stream("design", { messages, retriesUsed: 4 });
  assert.deepEqual(
    events.map((event) => event.type),
    ["retry", "error"],
  );
  assert.equal(events[0].attempt, 5);
  assert.equal(events[1].resumable, false);
  assert.equal((await post("design", { selection, messages, retriesUsed: 6 })).status, 400);
});

test("follow-ups update technology and replace connections even with an unchanged title", async () => {
  const { stream } = await streamClient();
  let previous;
  async function diagram(content) {
    const user = { type: "user", id: "u", timestamp: 2, content };
    const events = await stream("design", {
      phase: previous ? "follow_up" : "initial_design",
      messages: previous ? [previous, user] : [user],
    });
    const proposal = events.find((e) => e.type === "plan");
    assert.equal(proposal?.review.status, "approved");
    previous = { ...proposal, id: "p", timestamp: 1 };
    const result = await stream("canvas", {
      plan: proposal.plan,
      review: proposal.review.feedback,
    });
    return result.find((e) => e.type === "diagram").diagram;
  }
  const database = (graph) => graph.nodes.find((node) => node.id === "db").data.technologies;
  const first = await diagram("simple-service");
  assert.deepEqual(database(first), ["Postgres"]);
  const renamed = await diagram("title only, rename only");
  assert.equal(renamed.title, "Orders");
  assert.deepEqual(renamed.nodes, first.nodes);
  // A title-only first draft has to be corrected before it reaches review.
  const edited = await diagram("Switch to MySQL (fixture: title only first draft)");
  assert.deepEqual(database(edited), ["MySQL"]);
  assert.deepEqual(
    edited.edges.map((e) => e.label),
    ["Read orders"],
  );
  const cached = await diagram("Switch to MySQL. Add Redis");
  assert.equal(cached.title, edited.title);
  assert.deepEqual(
    cached.nodes.map((node) => node.id),
    ["api", "cache", "db"],
  );
  assert.deepEqual(
    cached.edges.map((e) => [e.source, e.target, e.label]),
    [
      ["api", "cache", "Read cached orders"],
      ["cache", "db", "Cache miss"],
    ],
  );
  const removed = await diagram("Switch to MySQL");
  assert.equal(removed.nodes.length, 2);
  assert.deepEqual(
    removed.edges.map((e) => [e.source, e.target]),
    [["api", "db"]],
  );
});

async function stepClient() {
  const { stream, post, selection } = await streamClient();
  const step = async (data) => {
    const response = await post("design", { selection, ...data }, { accept: "application/json" });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.match(response.headers.get("content-type"), /application\/json/);
    const reply = await response.json();
    assert.equal(reply.retriesUsed, data.retriesUsed ?? 0);
    return reply.result;
  };
  return { stream, step };
}

test("a technology edit reaches review on another worker without rewriting the graph", async () => {
  const { stream, step } = await stepClient();
  const events = await stream("design", {
    messages: [{ type: "user", id: "u", timestamp: 1, content: "simple-service" }],
  });
  const previous = events.find((event) => event.type === "plan");
  for (const prefix of ["", "invalid-tech "]) {
    const data = {
      phase: "follow_up",
      messages: [
        { ...previous, id: "p", timestamp: 2 },
        {
          type: "user",
          id: "u2",
          timestamp: 3,
          content:
            prefix +
            "can you please add best low level technologies we can use it in the diagram for our current system",
        },
      ],
    };
    const draft = await step(data);
    assert.equal(draft.type, "next");
    assert.equal(draft.state, "validating");
    assert.doesNotMatch(JSON.stringify(draft), /net\/http|test-access|pgx/);
    const { type, messages } = await step({
      ...data,
      checkpoint: draft.checkpoint,
      retriesUsed: 5,
    });
    assert.equal(type, "done");
    assert.deepEqual(
      messages.map((m) => m.type),
      ["plan"],
    );
    const [{ plan, review }] = messages;
    assert.equal(review.status, "approved");
    assert.deepEqual(plan.components[0].technologies, ["Go", "net/http", "pgx"]);
    assert.deepEqual(plan.components[1], previous.plan.components[1]);
    assert.deepEqual(plan.dataFlow, previous.plan.dataFlow);
    assert.equal(plan.title, previous.plan.title);
  }
});

test("JSON fallback continues a dropped stream through revision and publishes one result", async () => {
  const { stream, step } = await stepClient();
  const messages = questionTurn("test-revision");
  const events = await stream("design", { messages });
  let { checkpoint } = snapshots(events)[0];
  const states = [];
  for (let i = 0; i < 6; i++) {
    const result = await step({ messages, checkpoint, retriesUsed: 1 });
    if (result.type === "done") {
      assert.deepEqual(states, ["thinking", "validating", "thinking", "validating"]);
      assert.deepEqual(
        result.messages.map((m) => m.type),
        ["research", "review", "plan"],
      );
      assert.equal(result.messages.at(-1).plan.title, "Revised service");
      assert.equal(result.messages.at(-1).review.status, "approved");
      return;
    }
    assert.equal(result.type, "next");
    assert.notEqual(result.checkpoint, checkpoint);
    states.push(result.state);
    checkpoint = result.checkpoint;
  }
  assert.fail("The revision should finish in a bounded number of steps");
});

test("step mode keeps incomplete reviews private and stops on usage limits", async () => {
  const { stream, step } = await stepClient();
  const messages = questionTurn("interrupt-review");
  const events = await stream("design", { messages });
  const { checkpoint } = snapshots(events).at(-1);
  const failure = await step({ messages, checkpoint, retriesUsed: 4 });
  assert.equal(failure.type, "error");
  assert.equal(failure.status, 502);
  assert.equal(failure.resumable, true);
  assert.ok(!failure.messages);
  const quota = await step({
    messages: [{ type: "user", id: "1", timestamp: 1, content: "test-quota" }],
  });
  assert.equal(quota.status, 429);
  assert.equal(quota.resumable, false);
});

test("complete provider output repairs missing deltas and refusals are terminal", async () => {
  const { step } = await stepClient();
  const ask = (content) => step({ messages: [{ type: "user", id: "u", timestamp: 1, content }] });
  const restored = await ask("test-completed-text");
  assert.equal(restored.type, "done");
  assert.equal(restored.messages[0].type, "question");
  const refused = await ask("test-refusal");
  assert.equal(refused.status, 422);
  assert.equal(refused.resumable, false);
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
