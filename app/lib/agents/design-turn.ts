import { RunnableLambda } from "@langchain/core/runnables";
import { buildConversationHistory } from "./agent-b-context";
import { proposeLayout } from "./agent-c";
import { finalizeDiagram, orchestrate } from "./agent-b";
import { performResearch } from "./agent-a";
import { validatePlan } from "./agent-d";
import { runStep, type Step } from "../services/checkpoints";
import {
  AgentAResearchResultSchema,
  AgentBResponseSchema,
  AgentDReviewResponseSchema,
  LayoutSchema,
  type ConversationContext,
  type ArchitectInput,
  type Layout,
  type ResearchInput,
  type ReviewerInput,
} from "../schemas/agent-responses";
import { CanvasSchema } from "../schemas/canvas";
import type { DesignModel } from "../services/ai-service";
import type { Message, Plan } from "../schemas/message";
import type { Progress } from "../schemas/workflow";

export async function designTurn(
  generate: DesignModel,
  messages: Message[],
  phase: ArchitectInput["phase"],
  emit: (event: Progress) => void,
  signal: AbortSignal,
  step: Step,
  // JSON requests yield between dependent stages. A streaming request runs through.
  pause: () => boolean = () => false,
) {
  const user = messages.at(-1);
  if (user?.type !== "user") throw new Error("Missing design request");
  const goal = buildConversationHistory({ messages });
  const context: ConversationContext = { messages };
  // The model client is request-scoped and never part of runnable inputs or outputs.
  const architect = RunnableLambda.from((input: ArchitectInput) =>
    orchestrate(generate, input),
  ).withConfig({ runName: "Architect" });
  const validator = RunnableLambda.from((input: ReviewerInput) =>
    validatePlan(generate, input),
  ).withConfig({ runName: "Reviewer" });
  const ask = (stage: string, task: ArchitectInput["task"]) =>
    step(stage, AgentBResponseSchema, () => architect.invoke({ task, context, phase }));
  let result = await ask("decision", user.content);
  if (result.type === "research_needed") {
    const { queries, query, context: topic } = result.data;
    const terms = queries?.length ? queries.map((q) => q.query.trim()) : [query?.trim() || topic];
    const unique = [...new Set(terms.filter(Boolean))].slice(0, 3);
    if (!unique.length) throw new Error("Missing research topic");
    emit({ type: "state", state: "researching" });
    if (pause()) return;
    const researcher = RunnableLambda.from(async (input: ResearchInput) => {
      const research = await step(
        "research-" + unique.indexOf(input.query),
        AgentAResearchResultSchema,
        () => performResearch(generate, input, signal),
      );
      emit({
        type: "research",
        query: input.query,
        sources: research.sources,
        summary: research.summary,
      });
      return research;
    }).withConfig({ runName: "Researcher" });
    context.researchResults = await researcher.batch(
      unique.map((query) => ({ query, context: topic })),
      { maxConcurrency: 3 },
    );
    emit({ type: "state", state: "thinking" });
    if (pause()) return;
    result = await ask("draft", "Use the research to generate the plan.");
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
    if (pause()) return;
    const plan = result.data;
    const review = await step("review-" + attempt, AgentDReviewResponseSchema, () =>
      validator.invoke({ plan, goal }),
    );
    if (review.status === "approved") {
      emit({
        type: "plan",
        plan: result.data,
        status: "pending",
        review: { ...review, status: "approved" },
      });
      return;
    }
    emit({ type: "review", ...review });
    if (attempt) return;
    emit({ type: "state", state: "thinking" });
    if (pause()) return;
    context.messages = [
      ...messages,
      {
        type: "system",
        id: "review",
        timestamp: Date.now(),
        content: `VALIDATOR FEEDBACK: ${review.feedback}\nDraft: ${JSON.stringify(result.data)}`,
      },
    ];
    result = await ask("revision", "Address the review and revise the plan.");
    if (result.type !== "plan") throw new Error("Missing revision");
  }
}

export function finishDesign(
  generate: DesignModel,
  plan: Plan,
  review: string,
  step: Step = runStep,
) {
  const layout = RunnableLambda.from((approved: Plan) =>
    step("layout", LayoutSchema.shape.rows.nullable(), () => proposeLayout(generate, approved)),
  ).withConfig({ runName: "Diagram specialist" });
  const architect = RunnableLambda.from((proposedRows: Layout["rows"] | null) =>
    step("diagram", CanvasSchema, () => finalizeDiagram(generate, { plan, review, proposedRows })),
  ).withConfig({ runName: "Architect final review" });
  return layout.pipe(architect).invoke(plan);
}
