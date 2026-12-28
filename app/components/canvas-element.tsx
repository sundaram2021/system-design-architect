"use client";

import { useState, useRef } from "react";
import { CanvasView } from "./canvas/canvas-view";
import { NewChatModal } from "./modals/new-chat-modal";
import { useArchitect } from "@/app/lib/context/architect-context";
import { useCanvasExport } from "./canvas/hooks/use-canvas-export";
import { CanvasToolbar } from "./canvas/canvas-toolbar";
import { ExportButton } from "./canvas/export-button";

export function CanvasElement() {
  const { canvasNodes, canvasEdges, canvasTitle, canvasVersion, reset } = useArchitect();
  const [showNewChatModal, setShowNewChatModal] = useState<boolean>(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  const { isExporting, handleExport, exportError } = useCanvasExport(
    canvasRef,
    canvasTitle || "blueprint",
  );

  const handleNewChat = () => {
    reset();
    setShowNewChatModal(false);
  };

  return (
    <div className="w-full h-full p-4">
      <div
        ref={canvasRef}
        className="@container w-full h-full border border-border bg-black/40 rounded-xl relative overflow-hidden"
      >
        <CanvasToolbar
          title={canvasTitle || "System Architecture"}
          nodeCount={canvasNodes.length}
          edgeCount={canvasEdges.length}
          onNewDesign={() => setShowNewChatModal(true)}
        />

        {/* React Flow owns drag state. Reset it only when a new diagram is committed. */}
        <CanvasView key={canvasVersion} initialNodes={canvasNodes} initialEdges={canvasEdges} />

        <div className="absolute bottom-4 right-4 group z-10">
          <ExportButton isExporting={isExporting} onClick={handleExport} />
        </div>
      </div>

      {exportError && (
        <p
          role="alert"
          className="absolute bottom-24 right-8 z-20 rounded-lg bg-sidebar p-3 text-sm text-orange-200"
        >
          {exportError}
        </p>
      )}
      <NewChatModal
        isOpen={showNewChatModal}
        onClose={() => setShowNewChatModal(false)}
        onConfirm={handleNewChat}
      />
    </div>
  );
}
