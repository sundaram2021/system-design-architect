import { searchAndSummarize } from "../services/exa-service";
import type { DesignModel } from "../services/ai-service";
import { parseJsonSafely } from "../services/json-parser";
import { AGENT_A_SUMMARY_PROMPT } from "./prompts";
import type { AgentAResearchResult } from "../schemas/agent-responses";

interface AgentASummaryResponse {
  summary?: string;
  recommendation?: string;
}

export async function performResearch(
  generate: DesignModel,
  query: string,
  context: string
): Promise<AgentAResearchResult> {
  let sources: { title: string; url: string; snippet: string }[] = [];
  let combinedText = "";

  try {
    const searchData = await searchAndSummarize(query, context);
    sources = searchData.sources;
    combinedText = searchData.rawResults
      .map((r, i) => `Source ${i + 1}: ${r.title}\n${r.text.substring(0, 500)}`)
      .join("\n\n");
  } catch {
    // Exa is optional. Do not fabricate sources when search is unavailable.
    combinedText = `Analyze realistic architectural technology trade-offs for: "${query}". Context: "${context}".`;
  }

  const summaryPrompt = `Research Query: "${query}"\nContext: ${context}\n\nSearch Context:\n${combinedText || query}\n\nAnalyze and provide a practical, realistic summary and recommendation.`;

  const summaryResponse = await generate(
    AGENT_A_SUMMARY_PROMPT,
    summaryPrompt
  );

  const parsed = parseJsonSafely<AgentASummaryResponse>(summaryResponse);
  if (!parsed.success || typeof parsed.data?.summary !== "string") throw new Error("Invalid research response");
  return {
    sources, summary: parsed.data.summary,
    recommendation: typeof parsed.data.recommendation === "string" ? parsed.data.recommendation : ""
  };
}
