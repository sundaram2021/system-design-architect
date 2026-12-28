import type { DesignModel } from "../services/ai-service";
import { parseJsonSafely } from "../services/json-parser";
import { AGENT_D_SYSTEM_PROMPT } from "./prompts";
import { AgentDReviewResponseSchema, type AgentDReviewResponse } from "../schemas/agent-responses";
import type { Plan } from "../schemas/message";

export async function validatePlan(
  generate: DesignModel,
  plan: Plan,
  context: string
): Promise<AgentDReviewResponse> {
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
      `- Name: ${c.name} (${c.type})\n  Tech: ${c.technologies.join(", ")}\n  Desc: ${c.description}\n  Connects to: ${c.connections.join(", ")}`
  )
  .join("\n")}

### DATA FLOW
${plan.dataFlow.map((f) => `- ${f.from} -> ${f.to} (${f.description})`).join("\n")}

Remember: Validate pragmatically. Do NOT demand unnecessary complexity. If the system is realistic and sound, APPROVE it.
`;

  for (const input of [planDescription, `${planDescription}\nReturn valid JSON with status, title and feedback.`]) {
    const response = await generate(AGENT_D_SYSTEM_PROMPT, input);
    const parsed = parseJsonSafely(response, AgentDReviewResponseSchema);
    if (parsed.success) return parsed.data;
  }
  throw new Error("Invalid review response");
}
