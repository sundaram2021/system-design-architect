"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { PlanControls } from "./plan-controls";
import { usePlan } from "../lib/chatgpt/provider";
import { ChatHeader } from "./chat/chat-header";
import { ChatInput } from "./chat/chat-input";
import { MessageList } from "./chat/message-list";
import { useReviewAttempts } from "./chat/hooks/use-review-attempts";
import { PlanReviewModal } from "./modals/plan-review-modal";
import { useArchitect } from "@/app/lib/context/architect-context";

interface ChatSidebarProps {
    isVisible: boolean;
    onToggle: () => void;
}

export function ChatSidebar({ isVisible, onToggle }: ChatSidebarProps) {
    const [showPlanModal, setShowPlanModal] = useState<boolean>(false);

    const {
        messages,
        currentPlan,
        agentState,
        isLoading,
        planApproved,
        sendMessage,
        selectOption,
        approvePlan
    } = useArchitect();

    const { model } = usePlan();
    const reviewAttempts = useReviewAttempts(messages);

    const handleApprove = async () => {
        setShowPlanModal(false);
        if (await approvePlan() && window.matchMedia("(max-width: 767px)").matches) onToggle();
    };

    const getPlanStatus = () => {
        if (planApproved) return "approved";
        return "pending";
    };

    return (
        <>
            <motion.aside
                initial={{ width: 400 }}
                animate={{ width: isVisible ? 400 : 80 }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="h-full shrink-0 max-w-[100vw] bg-sidebar border-r border-border z-40 flex flex-col shadow-2xl absolute md:relative overflow-hidden"
            >
                <ChatHeader isVisible={isVisible} onToggle={onToggle} />

                {isVisible && <div className="px-5 py-4 border-b border-border"><PlanControls disabled={isLoading} /></div>}
                <div className="flex flex-col min-h-0 flex-1" inert={!isVisible}>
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

                <motion.div
                    animate={{ opacity: isVisible ? 1 : 0 }}
                >
                    <ChatInput
                        isLoading={isLoading} disabled={!model}
                        onSendMessage={sendMessage}
                    />
                </motion.div>
                </div>
            </motion.aside>

            {currentPlan && (
                <PlanReviewModal
                    plan={currentPlan}
                    isOpen={showPlanModal}
                    onClose={() => setShowPlanModal(false)}
                    onApprove={handleApprove}
                    status={getPlanStatus()}
                />
            )}
        </>
    );
}
