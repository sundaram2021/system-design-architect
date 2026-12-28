"use client";

import { VscLock, VscRefresh, VscSignOut } from "react-icons/vsc";
import { usePlan } from "../lib/chatgpt/provider";

export function PlanControls({ disabled = false }: { disabled?: boolean }) {
  const {
    account,
    registration,
    cancel,
    model,
    choices,
    setModel,
    busy,
    error,
    signIn,
    signOut,
    refresh,
  } = usePlan();
  return (
    <div className="w-full space-y-2 text-xs text-foreground/60">
      {account ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{account}</span>
            <button
              className="flex items-center gap-1 shrink-0 hover:text-accent"
              onClick={signOut}
              disabled={busy || disabled}
            >
              <VscSignOut /> Sign out
            </button>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={model}
              aria-label="ChatGPT model"
              onChange={(e) => setModel(e.target.value)}
              disabled={!choices.length || busy || disabled}
              className="flex-1 min-w-0 bg-background border border-border rounded-lg p-3 text-sm text-foreground focus:border-accent"
            >
              {!model && (
                <option value="" disabled>
                  {choices.length ? "Choose another model" : "No models available"}
                </option>
              )}
              {choices.map((choice) => (
                <option key={choice.slug} value={choice.slug}>
                  {choice.display_name}
                </option>
              ))}
            </select>
            <button
              aria-label="Refresh models"
              title="Refresh models"
              onClick={refresh}
              disabled={busy || disabled}
              className="p-3 text-accent border border-border rounded-lg hover:bg-white/5"
            >
              <VscRefresh size={17} />
            </button>
          </div>
        </>
      ) : (
        <button
          data-oai-siwc-button=""
          aria-describedby="chatgpt-privacy"
          onClick={signIn}
          disabled={busy}
          className="w-full py-3 px-4 text-sm bg-foreground text-background rounded-lg font-semibold hover:bg-white disabled:opacity-60"
        >
          {busy ? "Connecting…" : "Continue with ChatGPT"}
        </button>
      )}
      {!account && (
        <p
          id="chatgpt-privacy"
          className="text-balance text-center leading-relaxed text-foreground/80"
        >
          <VscLock
            aria-hidden="true"
            className="mr-1 inline-block align-text-bottom text-sm text-accent"
          />
          We don’t save your ChatGPT account details or designs.
        </p>
      )}
      <p className="text-balance text-center text-xs leading-relaxed">
        Uses your ChatGPT plan. Refreshing clears your design.
      </p>
      {busy && !account && (
        <button type="button" className="w-full text-center underline" onClick={cancel}>
          Cancel
        </button>
      )}
      {registration && (
        <details className="text-left text-xs">
          <summary className="cursor-pointer">Local sign-in details</summary>
          <p className="mt-1 break-all">
            To reuse this registration on this computer, set{" "}
            <code>CHATGPT_LOCAL_CLIENT_ID={registration}</code> in .env.local.
          </p>
        </details>
      )}
      {error && (
        <p role="alert" className="text-center text-orange-300">
          {error}
        </p>
      )}
    </div>
  );
}
