import { z } from "zod";
import {
  MessageSchema,
  PlanSchema,
  QuestionMessageSchema,
  ResearchSourceSchema,
  type Plan,
} from "./message";

const text = z.string().trim().min(1);
export const PhaseSchema = z.enum(["initial_design", "follow_up"]);

export const ResearchInputSchema = z.object({ query: text, context: text });
export const ResearchSummarySchema = z.object({ summary: text, recommendation: text });
export const AgentAResearchResultSchema = ResearchSummarySchema.extend({
  sources: z.array(ResearchSourceSchema).max(5),
});

export const ConversationSchema = z.object({
  messages: z.array(MessageSchema).min(1),
  researchResults: z.array(AgentAResearchResultSchema).min(1).max(3).optional(),
});
export const ArchitectInputSchema = z.object({
  task: text,
  context: ConversationSchema,
  phase: PhaseSchema,
});
const question = QuestionMessageSchema.omit({ type: true, timestamp: true, answered: true })
  .extend({ context: z.string().optional() })
  .refine(
    ({ options, allowCustom }) =>
      (allowCustom || options.length > 0) &&
      new Set(options.map((o) => o.id)).size === options.length,
    "Offer unique choices or allow custom input.",
  );

export const AgentBResponseSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("question"), data: question }),
  z.object({
    type: z.literal("research_needed"),
    data: z.object({
      queries: z.array(z.object({ query: text, purpose: text })).optional(),
      query: text.optional(),
      context: text,
      purpose: text.optional(),
    }),
  }),
  z.object({ type: z.literal("plan"), data: PlanSchema, keepDiagram: z.boolean().optional() }),
  z.object({ type: z.literal("out_of_scope"), data: z.object({ message: text }) }),
]);

// A compact technology-only reply is merged into the prior plan on the
// server. Checkpoints and the reviewer always receive a full validated plan.
export const ArchitectOutputSchema = z.discriminatedUnion("type", [
  AgentBResponseSchema,
  z.object({
    type: z.literal("technologies"),
    data: z.object({
      summary: text.max(1200),
      updates: z
        .array(
          z.object({
            id: text,
            technologies: z.array(text.max(100)).min(1).max(12),
          }),
        )
        .min(1)
        .max(30)
        .refine((updates) => new Set(updates.map((u) => u.id)).size === updates.length),
    }),
  }),
]);

export const ReviewerInputSchema = z.object({ plan: PlanSchema, goal: text });
export const AgentDReviewResponseSchema = z.object({
  status: z.enum(["approved", "changes_requested"]),
  title: text,
  feedback: text.max(4000),
});

export const LayoutSchema = z.object({
  rows: z.array(z.array(text).min(1).max(30)).min(1).max(30),
});
export const FinalDiagramSchema = LayoutSchema.extend({ summary: text.max(1200) });
export const FinalReviewInputSchema = z
  .object({
    plan: PlanSchema,
    review: text.max(4000),
    proposedRows: LayoutSchema.shape.rows.nullable(),
  })
  .refine(({ plan, proposedRows }) => !proposedRows || coversPlan(plan, proposedRows));

export const CanvasInputSchema = z
  .object({ plan: PlanSchema, layout: FinalDiagramSchema })
  .refine(({ plan, layout }) => coversPlan(plan, layout.rows));

export function coversPlan(plan: Plan, rows: z.infer<typeof LayoutSchema>["rows"]) {
  const ids = rows.flat();
  const unique = new Set(ids);
  return ids.length === plan.components.length && plan.components.every((c) => unique.has(c.id));
}

export type ConversationContext = z.infer<typeof ConversationSchema>;
export type ArchitectInput = z.infer<typeof ArchitectInputSchema>;
export type AgentBResponse = z.infer<typeof AgentBResponseSchema>;
export type ReviewerInput = z.infer<typeof ReviewerInputSchema>;
export type AgentDReviewResponse = z.infer<typeof AgentDReviewResponseSchema>;
export type ResearchInput = z.infer<typeof ResearchInputSchema>;
export type AgentAResearchResult = z.infer<typeof AgentAResearchResultSchema>;
export type Layout = z.infer<typeof LayoutSchema>;
export type FinalReviewInput = z.infer<typeof FinalReviewInputSchema>;
export type CanvasInput = z.infer<typeof CanvasInputSchema>;
