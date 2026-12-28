import { PlanError } from "../chatgpt/session";
import type { DesignModel } from "../services/ai-service";
import { AGENT_D_SYSTEM_PROMPT } from "./prompts";
import {
  AgentDReviewResponseSchema,
  type AgentDReviewResponse,
  ReviewerInputSchema,
  type ReviewerInput,
} from "../schemas/agent-responses";

export async function validatePlan(
  generate: DesignModel,
  input: ReviewerInput,
): Promise<AgentDReviewResponse> {
  const { plan, goal: context } = ReviewerInputSchema.parse(input);
  const planDescription = `
## CONTEXT
The user is building: ${context}

## PROPOSED ARCHITECTURAL PLAN
Title: ${plan.title}
Summary: ${plan.summary}

### COMPONENTS
${plan.components
  .map(
    (c) =>
      `- ${c.id}: ${c.name} (${c.type})\n  Tech: ${c.technologies.join(", ")}\n  Desc: ${c.description}\n  Connects to: ${c.connections.join(", ")}`,
  )
  .join("\n")}

### DATA FLOW
${plan.dataFlow.map((f) => `- ${f.from} -> ${f.to} (${f.description})`).join("\n")}

If a prior architecture is supplied, check that the components, technologies and flows implement the requested changes. Request changes if the draft only describes a structural change in its title or summary.

Remember: Validate pragmatically. Do NOT demand unnecessary complexity. If the system is realistic and sound, APPROVE it.
`;

  for (const input of [
    planDescription,
    `${planDescription}\nReturn valid JSON with status, title and feedback.`,
  ]) {
    const parsed = await generate(AGENT_D_SYSTEM_PROMPT, input, AgentDReviewResponseSchema);
    if (parsed.success) return parsed.data;
  }
  throw new PlanError(
    "The reviewer couldn’t validate the plan. Please clarify your requirements.",
    502,
  );
}
