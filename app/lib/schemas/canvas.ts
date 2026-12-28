import { z } from "zod";
import { PlanComponentSchema } from "./message";

const id = z.string().trim().min(1);
export const CanvasNodeSchema = z.object({
  id,
  type: z.literal("architectureNode"),
  data: z.object({
    label: id,
    icon: id,
    nodeType: PlanComponentSchema.shape.type,
    technologies: PlanComponentSchema.shape.technologies,
    description: PlanComponentSchema.shape.description,
  }),
  position: z.object({ x: z.number(), y: z.number() }),
});
export const CanvasEdgeSchema = z.object({
  id,
  source: id,
  target: id,
  label: z.string(),
  animated: z.boolean().optional(),
});

export const CanvasSchema = z
  .object({
    title: id,
    summary: id.max(1200),
    nodes: z.array(CanvasNodeSchema).min(1).max(30),
    edges: z.array(CanvasEdgeSchema).max(150),
  })
  .refine(({ nodes, edges }) => {
    const ids = new Set(nodes.map((node) => node.id));
    return (
      ids.size === nodes.length &&
      new Set(edges.map((e) => e.id)).size === edges.length &&
      (ids.size === 1 || edges.length > 0) &&
      edges.every((e) => ids.has(e.source) && ids.has(e.target))
    );
  }, "The diagram contains duplicate or missing references.");
export type CanvasNode = z.infer<typeof CanvasNodeSchema>;
export type CanvasEdge = z.infer<typeof CanvasEdgeSchema>;
export type Canvas = z.infer<typeof CanvasSchema>;
