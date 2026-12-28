import type { Plan } from "../schemas/message";
import type { CanvasNode, CanvasEdge } from "../schemas/canvas";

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
export function buildCanvas(plan: Plan, rows: string[][], summary: string) {
  const parts = new Map(plan.components.map((c) => [c.id, c]));
  const nodes: CanvasNode[] = rows.flatMap((row, y) =>
    row.map((id, x) => {
      const component = parts.get(id)!;
      return {
        id,
        type: "architectureNode",
        data: { label: component.name, nodeType: component.type, icon: icons[component.type] },
        position: { x: 850 + (x - (row.length - 1) / 2) * 340, y: 100 + y * 250 },
      };
    }),
  );
  const edges: CanvasEdge[] = plan.dataFlow.map(({ from, to }, i) => ({
    id: "flow-" + i,
    source: from,
    target: to,
    animated: true,
  }));
  return { title: plan.title, summary, nodes, edges };
}
