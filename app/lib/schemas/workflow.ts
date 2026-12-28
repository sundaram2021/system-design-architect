import { z } from "zod";
import { AgentDReviewResponseSchema, PhaseSchema } from "./agent-responses";
import {
  PlanSchema,
  PlanMessageSchema,
  QuestionMessageSchema,
  UserMessageSchema,
  SystemMessageSchema,
  ResearchMessageSchema,
  ErrorMessageSchema,
  CanvasMessageSchema,
} from "./message";

const text = z.string().trim().min(1);
export const SelectionSchema = z.object({ ticket: text, model: text });
export const ModelChoiceSchema = z.object({ slug: text, display_name: text });
export const CatalogSchema = z.object({ ticket: text, models: z.array(ModelChoiceSchema) });

export const DesignRequestSchema = z.object({
  selection: SelectionSchema,
  messages: z
    .array(
      z.discriminatedUnion("type", [UserMessageSchema, QuestionMessageSchema, PlanMessageSchema]),
    )
    .min(1)
    .refine((items) => items.at(-1)?.type === "user"),
  phase: PhaseSchema.default("initial_design"),
});
export const DiagramRequestSchema = z.object({
  selection: SelectionSchema,
  plan: PlanSchema,
  review: text.max(4000),
});
export const ModelInputSchema = z.object({ instructions: text, prompt: text });

const meta = { id: true, timestamp: true } as const;
export const AgentStateSchema = z.enum(["thinking", "researching", "validating"]);
export const ProgressSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), state: AgentStateSchema }),
  z.object({ type: z.literal("retry"), attempt: z.number().int().min(1).max(2) }),
  z.object({ type: z.literal("done") }),
  SystemMessageSchema.omit(meta),
  ResearchMessageSchema.omit(meta),
  QuestionMessageSchema.omit({ timestamp: true }),
  PlanMessageSchema.omit(meta).extend({
    status: z.literal("pending"),
    review: AgentDReviewResponseSchema.extend({ status: z.literal("approved") }),
  }),
  AgentDReviewResponseSchema.extend({ type: z.literal("review") }),
  ErrorMessageSchema.omit(meta),
]);

export type Selection = z.infer<typeof SelectionSchema>;
export type Choice = z.infer<typeof ModelChoiceSchema>;
export type DesignRequest = z.infer<typeof DesignRequestSchema>;
export type DiagramRequest = z.infer<typeof DiagramRequestSchema>;
export type Progress = z.infer<typeof ProgressSchema>;
export type AgentState = z.infer<typeof AgentStateSchema> | "idle" | "generating";
export type CanvasNotice = Omit<z.infer<typeof CanvasMessageSchema>, "id" | "timestamp">;
