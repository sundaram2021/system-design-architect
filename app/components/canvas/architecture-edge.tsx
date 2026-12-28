"use client";

import { memo } from "react";
import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react";

function ArchitectureEdgeComponent({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    style = {},
    label,
    markerEnd
}: EdgeProps) {
    const [edgePath, labelX, labelY] = getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        borderRadius: 16
    });

    return (
        <>
            <BaseEdge
                path={edgePath}
                style={{
                    stroke: "rgba(245, 158, 11, 0.15)",
                    strokeWidth: 8,
                    filter: "blur(4px)"
                }}
            />
            <BaseEdge
                path={edgePath}
                markerEnd={markerEnd}
                label={label}
                labelX={labelX}
                labelY={labelY}
                labelStyle={{ fill: "#fcd6ac", fontSize: 10 }}
                labelBgStyle={{ fill: "#17120e", fillOpacity: 0.96 }}
                labelBgPadding={[6, 3]}
                labelBgBorderRadius={4}
                style={{
                    ...style,
                    stroke: "rgba(245, 158, 11, 0.6)",
                    strokeWidth: 2
                }}
            />
        </>
    );
}

export const ArchitectureEdge = memo(ArchitectureEdgeComponent);
