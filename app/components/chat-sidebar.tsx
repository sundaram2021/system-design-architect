"use client";

import { useState } from "react";
import { HiOutlineChatAlt2 } from "react-icons/hi";
import { VscDebugStop, VscRefresh, VscWarning } from "react-icons/vsc";
import { usePlan } from "../lib/chatgpt/provider";
import { ChatInput } from "./chat/chat-input";
import { MessageList } from "./chat/message-list";
import { useReviewAttempts } from "./chat/hooks/use-review-attempts";
import { PlanReviewModal } from "./modals/plan-review-modal";
import { useArchitect } from "@/app/lib/context/architect-context";

export function ChatSidebar({
  isVisible,
  onDiagram,
}: {
  isVisible: boolean;
  onDiagram: (showCanvas: boolean) => void;
}) {
  const [showPlanModal, setShowPlanModal] = useState(false);
  const {
    canvasNodes,
    messages,
    currentPlan,
    agentState,
    isLoading,
    planApproved,
    sendMessage,
    selectOption,
    approvePlan,
    problem,
    retry,
    stop,
    retryNotice,
  } = useArchitect();
  const { model } = usePlan();
  const reviewAttempts = useReviewAttempts(messages);

  // Show the first diagram being built on phones. Return to chat on failure or Stop.
  async function showDiagram(run: typeof approvePlan | typeof retry) {
    if (!canvasNodes.length) onDiagram(true);
    const completed = await run();
    onDiagram(Boolean(completed));
  }

  function handleApprove() {
    setShowPlanModal(false);
    void showDiagram(approvePlan);
  }

  return (
    <>
      <aside
        id="design-chat"
        aria-label="Design chat"
        inert={!isVisible}
        className={`absolute z-30 flex h-full w-full shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar md:relative md:w-[25rem] ${isVisible ? "" : "hidden"}`}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
          <HiOutlineChatAlt2 className="text-xl text-accent" />
          <h2 className="text-sm font-semibold">AI Architect</h2>
          <span className="ml-auto text-xs text-zinc-400" title="Refreshing clears your design">
            Session only
          </span>
        </div>
        <MessageList
          messages={messages}
          agentState={agentState}
          reviewAttempts={reviewAttempts}
          isLoading={isLoading || !model}
          planApproved={planApproved}
          currentPlan={currentPlan}
          isVisible={isVisible}
          onSelectOption={selectOption}
          onReviewPlan={() => setShowPlanModal(true)}
        />
        {isLoading && (
          <div className="flex items-center gap-2 px-5 pb-3 text-xs text-zinc-300">
            <span role="status" className="mr-auto">
              {retryNotice ||
                (agentState === "generating"
                  ? "Generating your diagram…"
                  : "Working on your design…")}
            </span>
            <button
              type="button"
              onClick={stop}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-white/15 px-3 py-2 hover:bg-white/5"
            >
              <VscDebugStop />
              Stop
            </button>
          </div>
        )}
        {problem && (
          <div
            role="alert"
            className="mx-4 mb-3 rounded-xl border border-orange-500/25 bg-orange-500/5 p-3 text-sm text-orange-100"
          >
            <p className="flex gap-2">
              <VscWarning className="mt-0.5 shrink-0 text-accent" />
              {problem.message}
            </p>
            {problem.retryable && (
              <button
                type="button"
                disabled={!model}
                onClick={() => (problem.route === "canvas" ? showDiagram(retry) : retry())}
                className="mt-2 ml-5 flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/15 disabled:opacity-50"
              >
                <VscRefresh /> {problem.route === "canvas" ? "Retry diagram" : "Retry request"}
              </button>
            )}
          </div>
        )}
        <ChatInput isLoading={isLoading} disabled={!model} onSendMessage={sendMessage} />
      </aside>
      {currentPlan && (
        <PlanReviewModal
          plan={currentPlan}
          isOpen={showPlanModal}
          onClose={() => setShowPlanModal(false)}
          onApprove={handleApprove}
          status={planApproved ? "approved" : "pending"}
        />
      )}
    </>
  );
}
