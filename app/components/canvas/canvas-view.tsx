"use client";

import { useMemo } from "react";
import {
    ReactFlow,
    Background,
    Controls,
    useNodesState,
    useEdgesState,
    type NodeTypes,
    type EdgeTypes
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArchitectureNode } from "./architecture-node";
import { ArchitectureEdge } from "./architecture-edge";
import type { CanvasNode, CanvasEdge } from "@/app/lib/schemas/canvas";

interface CanvasViewProps {
    initialNodes: CanvasNode[];
    initialEdges: CanvasEdge[];
}

const nodeTypes: NodeTypes = {
    architectureNode: ArchitectureNode
};

const edgeTypes: EdgeTypes = {
    default: ArchitectureEdge
};

export function CanvasView({
    initialNodes,
    initialEdges
}: CanvasViewProps) {
    const [nodesState, , onNodesChange] = useNodesState(initialNodes);
    const [edgesState, , onEdgesChange] = useEdgesState(initialEdges);

    // Metadata can change on approval without remounting the layout.
    const nodes = useMemo(() => {
        const data = new Map(initialNodes.map(node => [node.id, node.data]));
        return nodesState.map(node => {
            const next = data.get(node.id);
            return next && next !== node.data ? { ...node, data: next } : node;
        });
    }, [nodesState, initialNodes]);
    const edges = useMemo(() => {
        const labels = new Map(initialEdges.map(edge => [edge.id, edge.label]));
        return edgesState.map(edge => {
            const label = labels.get(edge.id);
            return label !== undefined && label !== edge.label ? { ...edge, label } : edge;
        });
    }, [edgesState, initialEdges]);

    return (
        <div className="w-full h-full">
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                fitView
                fitViewOptions={{ padding: 0.35, maxZoom: 1.25 }}
                minZoom={0.05}
                maxZoom={2}
                defaultEdgeOptions={{
                    animated: true,
                    type: "default"
                }}
                proOptions={{ hideAttribution: true }}
            >
                <Background
                    color="rgba(255, 255, 255, 0.03)"
                    gap={40}
                    size={1}
                />
                <Controls
                    className="!bg-sidebar !border-border !rounded-lg !shadow-lg"
                    showInteractive={false}
                />
            </ReactFlow>
        </div>
    );
}
