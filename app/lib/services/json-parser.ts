import type { z } from "zod";

/**
 * Extracts and sanitizes raw JSON text from a model response.
 * Strips markdown code blocks and isolates valid JSON boundaries.
 */
export function extractJson(text: string): string {
  if (!text) return "";

  const trimmed = text.trim();

  // Handle markdown code blocks ```json ... ``` or ``` ... ```
  const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    return codeBlockMatch[1].trim();
  }

  // Find first opening brace/bracket and last closing brace/bracket
  const firstBrace = trimmed.indexOf("{");
  const firstBracket = trimmed.indexOf("[");

  let startIdx = -1;
  let endIdx = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    endIdx = trimmed.lastIndexOf("}");
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    endIdx = trimmed.lastIndexOf("]");
  }

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return trimmed.substring(startIdx, endIdx + 1).trim();
  }

  return trimmed;
}

/**
 * Keep JSON untrusted until it matches the required output schema.
 */
export function parseJsonSafely<T>(rawText: string, schema: z.ZodType<T>) {
  let value: unknown;
  try {
    value = JSON.parse(extractJson(rawText));
  } catch {
    return { success: false } as const;
  }
  return schema.safeParse(value);
}
