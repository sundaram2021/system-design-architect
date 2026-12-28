"use client";

import { useState } from "react";
import { PlanProvider, usePlan } from "../lib/chatgpt/provider";
import { ChatSidebar } from "./chat-sidebar";
import { CanvasArea } from "./canvas-area";
import { ArchitectProvider, useArchitect } from "../lib/context/architect-context";

function HomeContent() {
    const { account } = usePlan();
    const [sidebar, setSidebar] = useState<boolean | null>(null);
    const isSidebarVisible = sidebar ?? Boolean(account);
    const { canvasNodes, agentState } = useArchitect();

    const toggleSidebar = () => {
        setSidebar(!isSidebarVisible);
    };

    let canvasState: 1 | 2 | 3 = 1;

    if (agentState === "generating") {
        canvasState = 2;
    } else if (canvasNodes.length > 0) {
        canvasState = 3;
    }

    return (
        <main className="relative flex h-dvh w-screen bg-background architect-grid overflow-hidden">
            <ChatSidebar
                isVisible={isSidebarVisible}
                onToggle={toggleSidebar}
            />

            <div className="relative flex-1 h-full overflow-hidden max-md:ml-20">
                <CanvasArea state={canvasState} showLogin={!account && !isSidebarVisible} onOpen={() => setSidebar(true)} />
            </div>
        </main>
    );
}

export function HomeClient() {
    return (
        <PlanProvider><ArchitectProvider>
            <HomeContent />
        </ArchitectProvider></PlanProvider>
    );
}
