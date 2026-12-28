import { z } from "zod";

const BaseMessageSchema = z.object({
  id: z.string().trim().min(1),
  timestamp: z.number(),
});

export const UserMessageSchema = BaseMessageSchema.extend({
  type: z.literal("user"),
  content: z.string().trim().min(1).max(12000),
});

export const SystemMessageSchema = BaseMessageSchema.extend({
  type: z.literal("system"),
  content: z.string(),
});

export const ResearchSourceSchema = z.object({
  title: z.string().trim().min(1),
  url: z.httpUrl(),
  snippet: z.string(),
});

export const ResearchMessageSchema = BaseMessageSchema.extend({
  type: z.literal("research"),
  query: z.string().trim().min(1),
  sources: z.array(ResearchSourceSchema),
  summary: z.string().trim().min(1),
});

export const QuestionOptionSchema = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1),
  description: z.string().optional(),
});

export const QuestionMessageSchema = BaseMessageSchema.extend({
  type: z.literal("question"),
  question: z.string().trim().min(1),
  options: z.array(QuestionOptionSchema),
  allowCustom: z.boolean(),
  allowMultiple: z.boolean().optional(),
  answered: z.boolean().optional(),
});

export const PlanComponentSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string(),
  type: z.enum([
    "frontend",
    "backend",
    "database",
    "cache",
    "queue",
    "gateway",
    "service",
    "external",
  ]),
  description: z.string(),
  technologies: z.array(z.string()),
  connections: z.array(z.string()),
});

export const DataFlowSchema = z.object({
  from: z.string(),
  to: z.string(),
  description: z.string(),
});

export const PlanSchema = z
  .object({
    title: z.string().trim().min(1),
    summary: z.string().trim().min(1),
    components: z.array(PlanComponentSchema).min(1).max(30),
    dataFlow: z.array(DataFlowSchema).max(150),
  })
  .refine((plan) => {
    const ids = new Set(plan.components.map((c) => c.id));
    return (
      ids.size === plan.components.length &&
      plan.components.every(
        (c) => c.id.trim() && c.name.trim() && c.connections.every((id) => ids.has(id)),
      ) &&
      (ids.size === 1 || plan.dataFlow.length > 0) &&
      plan.dataFlow.every((flow) => ids.has(flow.from) && ids.has(flow.to))
    );
  }, "Provide unique IDs and reference only components in the plan.");

export const PlanMessageSchema = BaseMessageSchema.extend({
  type: z.literal("plan"),
  plan: PlanSchema,
  review: z.object({ title: z.string(), feedback: z.string() }).optional(),
  status: z.enum(["pending", "approved", "editing"]),
});

export const CanvasMessageSchema = BaseMessageSchema.extend({
  type: z.literal("canvas"),
  status: z.literal("complete"),
  message: z.string(),
});

export const ReviewMessageSchema = BaseMessageSchema.extend({
  type: z.literal("review"),
  status: z.enum(["approved", "changes_requested"]),
  title: z.string().optional(),
  feedback: z.string(),
});

export const ErrorMessageSchema = BaseMessageSchema.extend({
  type: z.literal("error"),
  status: z.number().optional(),
  message: z.string(),
});

export const MessageSchema = z.discriminatedUnion("type", [
  UserMessageSchema,
  SystemMessageSchema,
  ResearchMessageSchema,
  QuestionMessageSchema,
  PlanMessageSchema,
  CanvasMessageSchema,
  ReviewMessageSchema,
  ErrorMessageSchema,
]);

export type Message = z.infer<typeof MessageSchema>;
export type Plan = z.infer<typeof PlanSchema>;
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;
export type ResearchSource = z.infer<typeof ResearchSourceSchema>;
