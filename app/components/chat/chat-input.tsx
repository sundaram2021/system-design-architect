"use client";

import { useRef, useState } from "react";
import { VscSend, VscArrowRight } from "react-icons/vsc";
import { ArchitectInput } from "../ui/architect-input";
import { ArchitectButton } from "../ui/architect-button";
import { useArchitect } from "@/app/lib/context/architect-context";

const starters = [
  ["URL shortener", "Design a URL shortener with custom aliases and click analytics."],
  ["Live chat", "Design a real-time group chat with offline message delivery."],
  ["Video streaming", "Design a video streaming platform with adaptive playback."],
];

interface ChatInputProps {
  isLoading: boolean;
  disabled: boolean;
  onSendMessage: (message: string) => Promise<void>;
}

export function ChatInput({ isLoading, disabled, onSendMessage }: ChatInputProps) {
  const [input, setInput] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const { messages } = useArchitect();
  return (
    <div className="px-4 pb-5">
      {messages.length === 1 && !input && (
        <div className="mb-4 flex flex-wrap gap-2">
          {starters.map(([label, value]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setInput(value);
                field.current?.focus();
              }}
              className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:border-accent/60 hover:text-white"
            >
              {label}
              <VscArrowRight className="text-zinc-500" />
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const prompt = input.trim();
          if (!prompt || isLoading || disabled) return;
          setInput("");
          void onSendMessage(prompt);
        }}
        className="flex items-center gap-2"
      >
        <div className="min-w-0 flex-1">
          <ArchitectInput
            ref={field}
            aria-label="Design request"
            value={input}
            maxLength={12000}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Enter your idea..."
            className="placeholder:text-zinc-500"
          />
        </div>
        <ArchitectButton
          type="submit"
          disabled={isLoading || disabled || !input.trim()}
          aria-label="Send design request"
          isLoading={isLoading}
          icon={<VscSend />}
        />
      </form>
    </div>
  );
}
