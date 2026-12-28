import assert from "node:assert/strict";

export async function exercise(post, selection) {
  const user = (content) => ({ id: "request", type: "user", timestamp: 1, content });
  const events = async (messages) => {
    const result = await post("design", { selection, messages });
    assert.equal(result.status, 200);
    return (await result.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  };
  const messages = [user("Design a record store")];
  assert.equal((await post("design", { messages })).status, 401);
  assert.equal(
    (await post("design", { messages, selection: { ...selection, model: "hidden" } })).status,
    409,
  );
  const [question] = await events(messages);
  assert.equal(question.type, "question");
  const progress = await events([...messages, { ...question, timestamp: 2 }, user("Records")]);
  assert.equal(
    progress.find((event) => event.type === "research").sources[0].url,
    "https://example.org/guide",
  );
  const { plan, review } = progress.find((event) => event.type === "plan");
  assert.equal(review.status, "approved");
  assert.equal(progress.at(-1).type, "done");
  const result = await post("canvas", { selection, plan, review: review.feedback });
  const diagram = await result.json();
  assert.equal(diagram.summary, "The API stores records in Postgres.");
  assert.deepEqual(
    diagram.nodes.map((node) => node.id),
    ["api", "db"],
  );
  assert.equal(diagram.edges[0].target, "db");
  const recovered = await post("canvas", {
    selection,
    plan: {
      ...plan,
      components: plan.components.map((c, i) => (i ? c : { ...c, name: "test-layout-retry" })),
    },
    review: review.feedback,
  });
  assert.equal(recovered.status, 200);
  assert.deepEqual((await recovered.json()).edges, diagram.edges);
  const invalid = { ...plan, components: plan.components.slice(0, 1) };
  assert.equal(
    (await post("canvas", { selection, plan: invalid, review: review.feedback })).status,
    400,
  );
  const revise = await events([...messages, { ...question, timestamp: 2 }, user("test-revision")]);
  assert.equal(revise.filter((e) => e.type === "review").length, 1);
  assert.equal(revise.find((e) => e.type === "plan").plan.title, "Revised service");
  const reject = await events([...messages, { ...question, timestamp: 2 }, user("test-repeat")]);
  assert.equal(reject.filter((e) => e.type === "review").length, 2);
  assert.equal(
    reject.some((e) => e.type === "plan"),
    false,
  );
  for (const value of ["test-partial", "test-quota", "test-stream-limit"]) {
    const failure = await events([user(value)]);
    assert.equal(failure.at(-1).type, "error");
    if (value !== "test-partial") assert.match(failure.at(-1).message, /limit/);
  }
}
