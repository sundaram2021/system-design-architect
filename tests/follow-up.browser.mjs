import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";

const port = process.env.BROWSER_TEST_PORT || "4791";
const origin = "http://127.0.0.1:" + port;
const prompt =
  "can you please add best low level technologies we can use it in the diagram for our current system";
let server;
let browser;

before(async () => {
  server = spawn(
    process.execPath,
    [
      "--import",
      "./tests/fake-provider.mjs",
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      port,
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        EXA_API_KEY: "fixture",
      },
    },
  );
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  for (let i = 0; i < 120 && server.exitCode === null; i++) {
    if ((await fetch(origin).catch(() => null))?.ok) return;
    await wait(100);
  }
  throw new Error("Build the app before running the browser tests.");
});

after(async () => {
  server?.kill();
  await browser?.close();
});

async function workspace(t) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  t.after(() => page.close());
  page.setDefaultTimeout(20000);
  await page.goto(origin);
  const click = (name) => page.getByRole("button", { name }).last().click();
  await click(/Continue with ChatGPT/);
  await click(/I agree/);
  await page.getByText("First Model", { exact: true }).first().click();
  await page.getByText("Chosen Model", { exact: true }).first().click();
  const ask = async (text) => {
    const field = page.getByLabel("Design request", { exact: true });
    await field.fill(text);
    await field.press("Enter");
  };
  const approve = async () => {
    await page.getByRole("button", { name: "Review Plan", disabled: false, exact: true }).click();
    await click(/Approve & (Generate|Update) Diagram/);
  };
  await ask("simple-service");
  await approve();
  const graph = page.locator(".react-flow__node");
  await graph.filter({ hasText: "Postgres" }).waitFor();
  return { page, ask, approve, graph, click };
}

test("five interrupted reviews recover with one prompt, unchanged layout and no new canvas call", async (t) => {
  const { page, ask, approve, graph } = await workspace(t);
  const calls = [];
  let layouts = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/canvas")) layouts++;
  });
  await page.route("**/api/design", async (route) => {
    const request = route.request();
    const { checkpoint, retriesUsed } = request.postDataJSON();
    calls.push({ checkpoint, retriesUsed });
    if (!checkpoint) return route.continue();
    switch (retriesUsed) {
      case 0:
        return route.abort("connectionreset");
      case 1:
        return route.fulfill({ status: 502 });
      case 2:
        return route.fulfill({ contentType: "application/json", body: '{"result":' });
      case 3:
        return route.fulfill({ contentType: "application/x-ndjson", body: "\n" });
      case 4:
        return route.fulfill({ status: 503 });
      default:
        return route.continue();
    }
  });
  const api = graph.filter({ hasText: "API" });
  await api.dragTo(api, { sourcePosition: { x: 25, y: 24 }, targetPosition: { x: 85, y: 24 } });
  const left = (await api.boundingBox()).x;
  await ask(prompt);
  await approve();
  await graph.filter({ hasText: "pgx" }).waitFor();
  assert.ok(Math.abs((await api.boundingBox()).x - left) < 1);
  assert.equal(layouts, 0);
  assert.deepEqual(
    calls.map((c) => c.retriesUsed),
    [0, 0, 1, 2, 3, 4, 5],
  );
  assert.ok(
    calls[1].checkpoint && calls.slice(1).every((c) => c.checkpoint === calls[1].checkpoint),
  );
  assert.equal(await page.getByText(prompt, { exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: /retry/i }).count(), 0);
  assert.equal(await page.locator(".react-flow__edge").count(), 1);
});

test("after exhaustion, resubmitting the same edit resumes without duplicating the user message", async (t) => {
  const { page, ask, approve, graph } = await workspace(t);
  const calls = [];
  let outage = true;
  await page.route("**/api/design", async (route) => {
    const { checkpoint, messages } = route.request().postDataJSON();
    calls.push({ checkpoint, id: messages.at(-1).id });
    if (outage && checkpoint) return route.fulfill({ status: 503 });
    return route.continue();
  });
  await ask(prompt);
  await page.getByRole("alert").filter({ hasText: "server couldn’t complete" }).waitFor();
  assert.equal(calls.length, 7);
  assert.equal(await graph.count(), 2);
  assert.equal(await graph.filter({ hasText: "pgx" }).count(), 0);
  outage = false;
  await ask(prompt);
  await approve();
  await graph.filter({ hasText: "pgx" }).waitFor();
  assert.equal(calls.length, 8);
  assert.ok(calls[1].checkpoint === calls.at(-1).checkpoint);
  assert.equal(new Set(calls.map((c) => c.id)).size, 1);
  assert.equal(await page.getByText(prompt, { exact: true }).count(), 1);
});

test("Stop cancels recovery and usage limits are never replayed", async (t) => {
  const { page, ask, click } = await workspace(t);
  let calls = 0;
  await page.route("**/api/design", (r) => {
    calls++;
    return calls === 1
      ? r.fulfill({ status: 503, headers: { "retry-after": "2" } })
      : r.fulfill({ status: 429, json: { error: "Account limit" } });
  });
  await ask(prompt);
  await page.getByText("Restoring the connection…").waitFor();
  await click(/Stop/);
  await page.getByText("Stopped.", { exact: true }).waitFor();
  await ask("Another edit");
  await page.getByText("Account limit", { exact: true }).waitFor();
  await wait(600);
  assert.equal(calls, 2);
});

test("offline edits wait for connectivity and resume without spending the retry budget", async (t) => {
  const { page, ask, approve, graph } = await workspace(t);
  const calls = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/design")) calls.push(r.postDataJSON().retriesUsed);
  });
  await page.context().setOffline(true);
  await ask(prompt);
  await page.getByText("Waiting for your connection…").waitFor();
  await wait(500);
  assert.deepEqual(calls, []);
  await page.context().setOffline(false);
  await approve();
  await graph.filter({ hasText: "pgx" }).waitFor();
  assert.deepEqual(calls, [0, 0]);
});
