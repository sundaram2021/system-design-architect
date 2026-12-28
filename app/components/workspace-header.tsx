"use client";

import { useEffect, useRef, useState } from "react";
import {
  VscChevronDown,
  VscChip,
  VscRefresh,
  VscSignOut,
  VscSplitHorizontal,
} from "react-icons/vsc";
import { HiOutlineLibrary } from "react-icons/hi";
import { usePlan } from "../lib/chatgpt/provider";
import { useArchitect } from "../lib/context/architect-context";
import { ModelPicker } from "./model-picker";
import { SignIn } from "./sign-in";

export function WorkspaceHeader({ sidebar, toggle }: { sidebar: boolean; toggle: () => void }) {
  const {
    account,
    model,
    choices,
    busy,
    refreshing,
    signOut,
    error,
    reconnect,
    refresh,
    refreshIfStale,
  } = usePlan();
  const { isLoading } = useArchitect();
  const [panel, setPanel] = useState<"models" | "account" | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const current = choices.find((entry) => entry.slug === model);
  const close = () => {
    setPanel(null);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (!panel) return;
    const dismiss = (event: Event) => {
      if (!controls.current?.contains(event.target as Node)) setPanel(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanel(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [panel]);

  return (
    <header className="relative z-40 shrink-0 border-b border-border bg-[#101010]">
      <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-5">
        <div className="flex shrink-0 items-center gap-4">
          <button
            type="button"
            onClick={toggle}
            aria-label={sidebar ? "Close sidebar" : "Open sidebar"}
            aria-expanded={sidebar}
            aria-controls="design-chat"
            className="rounded-lg p-2 text-foreground/75 hover:bg-white/10 hover:text-white"
          >
            <VscSplitHorizontal size={21} />
          </button>
          <div className="hidden items-center gap-2 border-l border-border pl-5 sm:flex">
            <HiOutlineLibrary className="text-accent" size={22} />
            <span className="font-black uppercase tracking-tight">
              Design <span className="text-accent">Void</span>
            </span>
          </div>
        </div>
        <div ref={controls} className="relative flex min-w-0 items-center gap-3">
          {reconnect ? (
            <SignIn reconnect />
          ) : (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={panel === "models"}
              aria-label={"ChatGPT model, " + (current?.display_name || "Choose model")}
              className="flex h-10 min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm font-medium transition-colors hover:bg-white/[0.08] aria-expanded:border-accent/60"
              onClick={(e) => {
                trigger.current = e.currentTarget;
                setPanel(panel === "models" ? null : "models");
                if (panel !== "models") refreshIfStale();
              }}
            >
              {refreshing ? (
                <VscRefresh className="shrink-0 animate-spin text-accent" size={17} />
              ) : (
                <VscChip size={18} className="shrink-0 text-accent" />
              )}
              <span className="max-w-60 truncate">
                {current?.display_name || (refreshing ? "Loading models…" : "Choose model")}
              </span>
              <VscChevronDown className="shrink-0 text-foreground/60" />
            </button>
          )}
          <button
            type="button"
            aria-label="Account"
            aria-haspopup="dialog"
            aria-expanded={panel === "account"}
            onClick={(e) => {
              trigger.current = e.currentTarget;
              setPanel(panel === "account" ? null : "account");
            }}
            className="size-9 shrink-0 rounded-full border border-orange-300/20 bg-orange-500/10 text-sm font-semibold uppercase text-orange-300 hover:bg-orange-500/20"
          >
            {account.charAt(0)}
          </button>
          {panel === "models" && !reconnect && (
            <ModelPicker close={close} disabled={isLoading || busy} />
          )}
          {panel === "account" && (
            <div
              role="dialog"
              aria-label="ChatGPT account"
              className="absolute top-12 right-0 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-white/10 bg-[#191919] p-4 text-sm shadow-2xl"
            >
              <p className="truncate font-medium">{account}</p>
              <p className="my-3 text-xs leading-5 text-zinc-400">
                This session uses your ChatGPT plan’s Codex allowance. Refreshing or signing out
                clears the design.
              </p>
              <button
                type="button"
                disabled={busy || isLoading}
                className="flex w-full items-center gap-2 rounded-lg bg-white/5 p-2.5 hover:bg-white/10 disabled:opacity-50"
                onClick={() => {
                  close();
                  void signOut();
                }}
              >
                <VscSignOut /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
      {error && (panel !== "models" || reconnect) && (
        <div
          role="alert"
          className="flex items-center justify-center gap-3 border-t border-orange-400/15 bg-orange-500/5 px-4 py-2 text-xs text-orange-200"
        >
          <span>{error}</span>
          {!reconnect && (
            <button
              type="button"
              disabled={refreshing}
              className="shrink-0 font-semibold underline"
              onClick={() => void refresh()}
            >
              Retry
            </button>
          )}
        </div>
      )}
    </header>
  );
}
