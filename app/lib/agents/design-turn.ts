import { RunnableLambda } from "@langchain/core/runnables";
import { proposeLayout } from "./agent-c";
import { finalizeDiagram, orchestrate } from "./agent-b";
import { performResearch } from "./agent-a";
import { validatePlan } from "./agent-d";
import type { DesignModel } from "../services/ai-service";
import type { Message, Plan } from "../schemas/message";
import type { ConversationContext } from "./agent-b-context";
import type { Progress } from "../context/types";

export async function designTurn(
  generate: DesignModel,
  messages: Message[],
  phase: "initial_design" | "follow_up",
  emit: (event: Progress) => void,
) {
  const user = messages.at(-1);
  if (user?.type !== "user") throw new Error("Missing design request");
  const goal = messages
    .filter((m) => m.type === "user")
    .map((m) => m.content)
    .join("\n");
  const context: ConversationContext = { messages };
  // The model client is request-scoped and never part of runnable inputs or outputs.
  const architect = RunnableLambda.from((task: string) =>
    orchestrate(generate, task, context, phase),
  ).withConfig({ runName: "Architect" });
  const validator = RunnableLambda.from((plan: Plan) =>
    validatePlan(generate, plan, goal),
  ).withConfig({ runName: "Reviewer" });
  let result = await architect.invoke(user.content);
  if (result.type === "research_needed") {
    const { queries, query, context: topic } = result.data;
    const terms = queries?.map((q) => q.query.trim()) ?? [query?.trim() || topic];
    const unique = [...new Set(terms.filter(Boolean))].slice(0, 3);
    if (!unique.length) throw new Error("Missing research topic");
    emit({ type: "state", state: "researching" });
    const researcher = RunnableLambda.from(async (term: string) => {
      const research = await performResearch(generate, term, topic);
      emit({ type: "research", query: term, sources: research.sources, summary: research.summary });
      return research;
    }).withConfig({ runName: "Researcher" });
    context.researchResults = await researcher.batch(unique, { maxConcurrency: 3 });
    emit({ type: "state", state: "thinking" });
    result = await architect.invoke("Use the research to generate the plan.");
  }
  if (result.type === "question") {
    emit({ type: "question", ...result.data });
    return;
  }
  if (result.type === "out_of_scope") {
    emit({ type: "system", content: result.data.message });
    return;
  }
  if (result.type !== "plan") throw new Error("Missing plan");

  // Keep review bounded. Never mark a failed or incomplete review as approved.
  for (let attempt = 0; attempt < 2; attempt++) {
    emit({ type: "state", state: "validating" });
    const review = await validator.invoke(result.data);
    if (review.status === "approved") {
      emit({ type: "plan", plan: result.data, status: "pending", review });
      return;
    }
    emit({ type: "review", ...review });
    if (attempt) return;
    emit({ type: "state", state: "thinking" });
    context.messages = [
      ...messages,
      {
        type: "system",
        id: "review",
        timestamp: Date.now(),
        content: `VALIDATOR FEEDBACK: ${review.feedback}\nDraft: ${JSON.stringify(result.data)}`,
      },
    ];
    result = await architect.invoke("Address the review and revise the plan.");
    if (result.type !== "plan") throw new Error("Missing revision");
  }
}

export function finishDesign(generate: DesignModel, plan: Plan, review: string) {
  const layout = RunnableLambda.from((approved: Plan) =>
    proposeLayout(generate, approved),
  ).withConfig({ runName: "Diagram specialist" });
  const architect = RunnableLambda.from((proposedRows: string[][] | null) =>
    finalizeDiagram(generate, { plan, review, proposedRows }),
  ).withConfig({ runName: "Architect final review" });
  return layout.pipe(architect).invoke(plan);
}
