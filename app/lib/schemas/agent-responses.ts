import { z } from "zod";
import { PlanSchema } from "./message";

export const AgentBQuestionResponseSchema = z.object({
  type: z.literal("question"),
  data: z.object({
    id: z.string(),
    question: z.string(),
    context: z.string().optional(),
    options: z.array(z.object({
      id: z.string(),
      label: z.string(),
      description: z.string().optional()
    })),
    allowCustom: z.boolean(),
    allowMultiple: z.boolean().optional()
  })
});

export const ResearchQuerySchema = z.object({
  query: z.string(),
  purpose: z.string()
});

export const AgentBResearchRequestSchema = z.object({
  type: z.literal("research_needed"),
  data: z.object({
    queries: z.array(ResearchQuerySchema).optional(),
    query: z.string().optional(),
    context: z.string(),
    purpose: z.string().optional()
  })
});

export const AgentBPlanResponseSchema = z.object({
  type: z.literal("plan"), data: PlanSchema
});

export const AgentBOutOfScopeResponseSchema = z.object({
  type: z.literal("out_of_scope"),
  data: z.object({
    message: z.string()
  })
});

export const AgentBResponseSchema = z.discriminatedUnion("type", [
  AgentBQuestionResponseSchema,
  AgentBResearchRequestSchema,
  AgentBPlanResponseSchema,
  AgentBOutOfScopeResponseSchema
]);

export const LayoutSchema = z.object({ rows: z.array(z.array(z.string()).min(1)).min(1) });
export const FinalDiagramSchema = LayoutSchema.extend({ summary: z.string().trim().min(1).max(1200) });

export const AgentDReviewResponseSchema = z.object({
  status: z.enum(["approved", "changes_requested"]),
  title: z.string().describe("Short 3-6 word summary of the critique or approval (e.g. 'Missing Authentication Layer'). Required."),
  feedback: z.string().describe("Detailed feedback if changes are needed, or approval remarks. Must address Agent-B directly.")
});

export const AgentAResearchResultSchema = z.object({
  sources: z.array(z.object({
    title: z.string(),
    url: z.string(),
    snippet: z.string()
  })),
  summary: z.string(),
  recommendation: z.string()
});

export type AgentBQuestionResponse = z.infer<typeof AgentBQuestionResponseSchema>;
export type AgentBResearchRequest = z.infer<typeof AgentBResearchRequestSchema>;
export type AgentDReviewResponse = z.infer<typeof AgentDReviewResponseSchema>;
export type AgentAResearchResult = z.infer<typeof AgentAResearchResultSchema>;
export type ResearchQuery = z.infer<typeof ResearchQuerySchema>;
export type AgentBResponse = z.infer<typeof AgentBResponseSchema>;
