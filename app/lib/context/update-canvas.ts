import type { Canvas } from "../schemas/canvas";
import type { Plan } from "../schemas/message";

// When only labels or technology choices change, an approved plan can be
// applied directly. Keep each React Flow node's position and the user's zoom.
export function updateCanvas(canvas: Canvas, plan: Plan): Canvas | null {
  const parts = new Map(plan.components.map((part) => [part.id, part]));
  if (
    canvas.nodes.length !== parts.size ||
    canvas.nodes.some((node) => parts.get(node.id)?.type !== node.data.nodeType) ||
    canvas.edges.length !== plan.dataFlow.length ||
    canvas.edges.some(
      (edge, index) =>
        edge.source !== plan.dataFlow[index].from || edge.target !== plan.dataFlow[index].to,
    )
  )
    return null;
  return {
    title: plan.title,
    summary: plan.summary.slice(0, 1200),
    nodes: canvas.nodes.map((node) => {
      const { name, description, technologies } = parts.get(node.id)!;
      return { ...node, data: { ...node.data, label: name, description, technologies } };
    }),
    edges: canvas.edges.map((edge, index) => ({
      ...edge,
      label: plan.dataFlow[index].description,
    })),
  };
}
