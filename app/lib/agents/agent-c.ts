import type { DesignModel } from "../services/ai-service";
import { AGENT_C_SYSTEM_PROMPT } from "./prompts";
import { LayoutSchema, coversPlan, type Layout } from "../schemas/agent-responses";
import { PlanSchema, type Plan } from "../schemas/message";

export async function proposeLayout(
  generate: DesignModel,
  input: Plan,
): Promise<Layout["rows"] | null> {
  const plan = PlanSchema.parse(input);
  const prompt = JSON.stringify({
    components: plan.components.map(({ id, name, type }) => ({ id, name, type })),
    flows: plan.dataFlow,
  });
  const schema = LayoutSchema.refine(({ rows }) => coversPlan(plan, rows));
  const result = await generate(AGENT_C_SYSTEM_PROMPT, prompt, schema, "low");
  // The orchestrator can reconstruct a layout. Never pass malformed rows to it.
  return result.success ? result.data.rows : null;
}
