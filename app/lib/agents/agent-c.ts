import type { DesignModel } from "../services/ai-service";
import { parseJsonSafely } from "../services/json-parser";
import { AGENT_C_SYSTEM_PROMPT } from "./prompts";
import { LayoutSchema } from "../schemas/agent-responses";
import type { Plan } from "../schemas/message";

export async function proposeLayout(generate: DesignModel, plan: Plan) {
  const prompt = JSON.stringify({
    components: plan.components.map(({ id, name, type }) => ({ id, name, type })),
    flows: plan.dataFlow,
  });
  const result = parseJsonSafely(await generate(AGENT_C_SYSTEM_PROMPT, prompt), LayoutSchema);
  // The orchestrator can reconstruct a layout if the specialist returned malformed JSON.
  return result.success ? result.data.rows : null;
}
