"use client";

import { CopyCode } from "./copy-code";
import { useRef } from "react";
import { usePlan } from "../lib/chatgpt/provider";

export function SignIn({ reconnect = false }: { reconnect?: boolean }) {
  const { challenge, busy, signIn, cancel } = usePlan();
  const className =
    "w-full py-3 px-4 text-sm bg-foreground text-background rounded-lg font-semibold hover:bg-white disabled:opacity-60";
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-describedby={reconnect ? undefined : "chatgpt-privacy"}
        className={
          reconnect
            ? "shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-black"
            : className
        }
        disabled={busy}
        onClick={() => dialog.current?.showModal()}
      >
        {busy ? "Connecting…" : reconnect ? "Reconnect" : "Continue with ChatGPT"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="chatgpt-title"
        onCancel={cancel}
        className="m-auto max-h-[90dvh] w-[min(90vw,24rem)] rounded-2xl border border-white/15 bg-[#151515] p-6 text-left text-sm leading-6 text-zinc-300 backdrop:bg-black/75"
      >
        <h2 id="chatgpt-title" className="mb-3 text-lg font-semibold text-white">
          Connect System Design Architect
        </h2>
        {challenge ? (
          <>
            <p>
              Enter this one-time code only on <strong>auth.openai.com</strong>. Never share it with
              anyone.
            </p>
            <CopyCode key={challenge.code} code={challenge.code} />
            <a
              href={challenge.url}
              target="_blank"
              rel="noopener noreferrer"
              className={className + " block text-center"}
            >
              Open OpenAI to approve
            </a>
            <p role="status" className="mt-3 text-center text-xs">
              Waiting for approval… Keep this tab open.
            </p>
          </>
        ) : (
          <>
            <p>
              System Design Architect uses the third-party OpenCore SDK to connect to Codex. OpenAI
              may show Codex CLI during approval. You are authorizing this site to use your Codex
              allowance.
            </p>
            <p className="my-3">
              This server lists models and sends your prompts to OpenAI. Your password stays with
              OpenAI. This browser remembers your sign-in for up to 10 hours. Sign out on shared
              devices.
            </p>
            <button
              type="button"
              className={className}
              disabled={busy}
              onClick={async () => {
                await signIn();
                dialog.current?.close();
              }}
            >
              {busy ? "Connecting…" : "I agree, get a code"}
            </button>
          </>
        )}
        <button
          type="button"
          className="mt-4 w-full text-center text-zinc-300 hover:text-white"
          onClick={() => {
            cancel();
            dialog.current?.close();
          }}
        >
          Cancel
        </button>
      </dialog>
    </>
  );
}
