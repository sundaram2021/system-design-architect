"use client";

import { useState } from "react";
import { VscSend } from "react-icons/vsc";
import { ArchitectInput } from "../ui/architect-input";
import { ArchitectButton } from "../ui/architect-button";

interface ChatInputProps {
    isLoading: boolean;
    disabled: boolean;
    onSendMessage: (message: string) => Promise<void>;
}

export function ChatInput({ isLoading, disabled, onSendMessage }: ChatInputProps) {
    const [input, setInput] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || isLoading || disabled) return;

        const message = input.trim();
        setInput("");
        await onSendMessage(message);
    };

    return (
        <div className="p-6 border-t border-border bg-sidebar/50 backdrop-blur-sm min-w-[min(400px,100vw)]">
            <form onSubmit={handleSubmit} className="relative flex gap-2">
                <div className="flex-1">
                    <ArchitectInput
                        value={input}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setInput(e.target.value)}
                        placeholder="Enter your idea..."
                        disabled={isLoading || disabled}
                    />
                </div>
                <ArchitectButton
                    type="submit"
                    disabled={isLoading || disabled || !input.trim()} aria-label="Send design request"
                    isLoading={isLoading}
                    icon={<VscSend />}
                />
            </form>
        </div>
    );
}
