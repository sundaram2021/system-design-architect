import { z } from "zod";
import { ResearchInputSchema, type ResearchInput } from "../schemas/agent-responses";
import { ResearchSourceSchema } from "../schemas/message";

const SearchRequestSchema = z.object({
  query: z.string().trim().min(1),
  numResults: z.number().int().min(1).max(5),
  type: z.literal("neural"),
  useAutoprompt: z.boolean(),
  contents: z.object({ text: z.boolean() }),
});
const SearchResultSchema = ResearchSourceSchema.omit({ snippet: true }).extend({
  text: z.string().trim().min(1),
});
const SearchResponseSchema = z.object({ results: z.array(SearchResultSchema).max(5) });
const SearchOutputSchema = z.object({
  sources: z.array(ResearchSourceSchema).max(5),
  rawResults: SearchResponseSchema.shape.results,
});
export async function searchAndSummarize(
  input: ResearchInput,
  signal: AbortSignal,
): Promise<z.infer<typeof SearchOutputSchema>> {
  const { query, context } = ResearchInputSchema.parse(input);
  if (!process.env.EXA_API_KEY) throw new Error("Search unavailable");
  const body = SearchRequestSchema.parse({
    query: query + " in context of " + context,
    numResults: 5,
    type: "neural",
    useAutoprompt: true,
    contents: { text: true },
  });
  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    headers: { "Content-Type": "application/json", "x-api-key": process.env.EXA_API_KEY },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Search unavailable");
  const { results } = SearchResponseSchema.parse(await response.json());
  return SearchOutputSchema.parse({
    rawResults: results,
    sources: results.map(({ title, url, text }) => ({ title, url, snippet: text.slice(0, 300) })),
  });
}
