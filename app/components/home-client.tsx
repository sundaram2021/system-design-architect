"use client";

import { useState } from "react";
import { PlanProvider, usePlan } from "../lib/chatgpt/provider";
import { ChatSidebar } from "./chat-sidebar";
import { CanvasArea } from "./canvas-area";
import { ArchitectProvider, useArchitect } from "../lib/context/architect-context";
import { WorkspaceHeader } from "./workspace-header";
import { HeroSection } from "./hero-section";

function HomeContent() {
  const { account, reconnect, restoring } = usePlan();
  const [sidebar, setSidebar] = useState(true);
  const { canvasNodes, agentState } = useArchitect();
  if (restoring)
    return (
      <main
        role="status"
        className="architect-grid grid h-dvh place-items-center text-sm text-zinc-400"
      >
        Opening your workspace…
      </main>
    );
  if (!account)
    return (
      <main className="architect-grid h-dvh">
        <HeroSection showLogin />
      </main>
    );
  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-background">
      <WorkspaceHeader
        key={reconnect ? "reconnect" : "connected"}
        sidebar={sidebar}
        toggle={() => setSidebar(!sidebar)}
      />
      <div className="relative flex min-h-0 flex-1 architect-grid">
        <ChatSidebar
          isVisible={sidebar}
          onDiagram={(showCanvas) => {
            if (window.matchMedia("(max-width: 767px)").matches) setSidebar(!showCanvas);
          }}
        />
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <CanvasArea
            state={canvasNodes.length ? 3 : agentState === "generating" ? 2 : 1}
            onOpen={() => setSidebar(true)}
            sidebar={sidebar}
          />
        </div>
      </div>
    </main>
  );
}

export function HomeClient() {
  return (
    <PlanProvider>
      <ArchitectProvider>
        <HomeContent />
      </ArchitectProvider>
    </PlanProvider>
  );
}
