import { CanvasInputSchema, type CanvasInput } from "../schemas/agent-responses";
import { CanvasSchema, type Canvas, type CanvasNode, type CanvasEdge } from "../schemas/canvas";

const icons = {
  frontend: "FaReact",
  backend: "FaServer",
  database: "FaDatabase",
  cache: "FaBolt",
  queue: "FaLayerGroup",
  gateway: "FaShieldAlt",
  service: "FaCog",
  external: "FaCloud",
};

// Model output controls order. Geometry and connections follow the approved plan.
export function buildCanvas(input: CanvasInput): Canvas {
  const {
    plan,
    layout: { rows, summary },
  } = CanvasInputSchema.parse(input);
  const parts = new Map(plan.components.map((c) => [c.id, c]));
  const nodes: CanvasNode[] = rows.flatMap((row, y) =>
    row.map((id, x) => {
      const component = parts.get(id)!;
      return {
        id,
        type: "architectureNode",
        data: {
          label: component.name,
          nodeType: component.type,
          icon: icons[component.type],
          technologies: component.technologies,
          description: component.description,
        },
        position: { x: 850 + (x - (row.length - 1) / 2) * 340, y: 100 + y * 250 },
      };
    }),
  );
  const edges: CanvasEdge[] = plan.dataFlow.map(({ from, to, description }, i) => ({
    id: "flow-" + i,
    source: from,
    target: to,
    label: description,
    animated: true,
  }));
  return CanvasSchema.parse({ title: plan.title, summary, nodes, edges });
}

// When the layout service is unreachable, position the approved graph in
// dependency order. Break cycles in plan order and keep rows readable.
export function layoutApprovedPlan(plan: CanvasInput["plan"]) {
  const remaining = new Set(plan.components.map(({ id }) => id));
  const rows: string[][] = [];
  while (remaining.size) {
    const blocked = new Set(plan.dataFlow.filter((f) => remaining.has(f.from)).map((f) => f.to));
    const available = [...remaining].filter((id) => !blocked.has(id));
    if (!available.length) available.push([...remaining][0]);
    for (let i = 0; i < available.length; i += 4) rows.push(available.slice(i, i + 4));
    for (const id of available) remaining.delete(id);
  }
  const summary = (
    "I used the approved plan for the layout because the diagram service was unavailable. " +
    plan.summary
  ).slice(0, 1200);
  return buildCanvas({ plan, layout: { rows, summary } });
}
