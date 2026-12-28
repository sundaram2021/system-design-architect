"use client";

import { useRef, useState } from "react";
import { VscCheck, VscCopy } from "react-icons/vsc";

export function CopyCode({ code }: { code: string }) {
  const value = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<"ready" | "copied" | "manual">("ready");

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      if (!value.current) return;
      const range = document.createRange();
      range.selectNodeContents(value.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setStatus("manual");
    }
  }

  return (
    <div className="my-4">
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 p-2 pl-4">
        <code
          ref={value}
          className="min-w-0 flex-1 select-all break-all text-lg tracking-widest text-white"
        >
          {code}
        </code>
        <button
          type="button"
          onClick={copy}
          aria-label="Copy sign-in code"
          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/15"
        >
          {status === "copied" ? <VscCheck className="text-accent" /> : <VscCopy />}
          <span aria-live="polite">{status === "copied" ? "Copied" : "Copy"}</span>
        </button>
      </div>
      {status === "manual" && (
        <p role="status" className="mt-2 text-xs text-orange-200">
          Copy the selected code using your device’s Copy command.
        </p>
      )}
    </div>
  );
}
