import { z } from "zod";
import { maxRetries } from "../chatgpt/recovery";
import { CanvasSchema } from "./canvas";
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

export const checkpointLimit = 256 * 1024;
const checkpoint = text.max(checkpointLimit);
const retryCount = z.number().int().min(0).max(maxRetries);
export const DesignRequestSchema = z.object({
  selection: SelectionSchema,
  checkpoint: checkpoint.optional(),
  retriesUsed: retryCount.optional(),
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
  checkpoint: checkpoint.optional(),
  retriesUsed: retryCount.optional(),
  plan: PlanSchema,
  review: text.max(4000),
});
export const ModelInputSchema = z.object({
  instructions: text,
  prompt: text,
  effort: z.enum(["low", "medium"]),
});

const meta = { id: true, timestamp: true } as const;
export const AgentStateSchema = z.enum(["thinking", "researching", "validating"]);
const DesignMessageSchema = z.discriminatedUnion("type", [
  SystemMessageSchema.omit(meta),
  ResearchMessageSchema.omit(meta),
  QuestionMessageSchema.omit({ timestamp: true }),
  PlanMessageSchema.omit(meta).extend({
    status: z.literal("pending"),
    review: AgentDReviewResponseSchema.extend({ status: z.literal("approved") }),
  }),
  AgentDReviewResponseSchema.extend({ type: z.literal("review") }),
]);
const RequestErrorSchema = ErrorMessageSchema.omit(meta).extend({
  resumable: z.boolean().optional(),
});
export const ProgressSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), state: AgentStateSchema }),
  z.object({ type: z.literal("retry"), attempt: z.number().int().min(1).max(maxRetries) }),
  z.object({ type: z.literal("done") }),
  DesignMessageSchema,
  RequestErrorSchema,
]);

// Step responses never expose provisional drafts. A completed plan still
// requires the same explicit reviewer approval as the streaming protocol.
export const DesignStepSchema = z.object({
  retriesUsed: retryCount,
  result: z.discriminatedUnion("type", [
    z.object({ type: z.literal("next"), checkpoint, state: AgentStateSchema }),
    z.object({
      type: z.literal("done"),
      messages: z
        .array(DesignMessageSchema)
        .min(1)
        .refine((items) => items.at(-1)?.type !== "research"),
    }),
    RequestErrorSchema.extend({ checkpoint: checkpoint.optional() }),
  ]),
});

export const StreamEventSchema = z.discriminatedUnion("type", [
  ProgressSchema,
  z.object({ type: z.literal("checkpoint"), checkpoint }),
  z.object({ type: z.literal("diagram"), diagram: CanvasSchema }),
]);
export type StreamEvent = z.infer<typeof StreamEventSchema>;
export type Selection = z.infer<typeof SelectionSchema>;
export type Choice = z.infer<typeof ModelChoiceSchema>;
export type DesignRequest = z.infer<typeof DesignRequestSchema>;
export type DiagramRequest = z.infer<typeof DiagramRequestSchema>;
export type Progress = z.infer<typeof ProgressSchema>;
export type AgentState = z.infer<typeof AgentStateSchema> | "idle" | "generating";
export type CanvasNotice = Omit<z.infer<typeof CanvasMessageSchema>, "id" | "timestamp">;
