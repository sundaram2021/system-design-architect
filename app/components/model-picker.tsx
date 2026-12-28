"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { VscCheck, VscClose, VscRefresh, VscSearch } from "react-icons/vsc";
import { usePlan } from "../lib/chatgpt/provider";

export function ModelPicker({ close, disabled }: { close: () => void; disabled: boolean }) {
  const { choices, model, setModel, refresh, refreshing, error } = usePlan();
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const filter = query.trim().toLowerCase();
  const matches = choices.filter(({ slug, display_name }) =>
    (display_name + " " + slug).toLowerCase().includes(filter),
  );
  useEffect(() => {
    const active = list.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    (active ?? list.current?.querySelector("button"))?.focus();
  }, []);
  function navigate(e: KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = Array.from(
      list.current?.querySelectorAll<HTMLButtonElement>("button:enabled") || [],
    );
    if (!buttons.length) return;
    e.preventDefault();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? index + 1 : index < 0 ? -1 : index - 1;
    buttons[(next + buttons.length) % buttons.length].focus();
  }
  return (
    <div
      role="dialog"
      aria-label="Choose a model"
      onKeyDown={navigate}
      className="absolute top-12 right-0 flex max-h-[calc(100dvh-6rem)] w-[min(21rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#191919] text-sm shadow-2xl shadow-black/60"
    >
      <div className="flex items-center gap-1 px-3 pt-2 pb-1">
        <h2 className="mr-auto pl-1 font-semibold">Choose a model</h2>
        <button
          type="button"
          aria-label="Refresh models"
          title="Refresh models"
          onClick={() => void refresh()}
          aria-disabled={refreshing}
          className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
        >
          <VscRefresh className={refreshing ? "animate-spin" : ""} size={17} />
        </button>
        <button
          type="button"
          aria-label="Close model picker"
          onClick={close}
          className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
        >
          <VscClose size={18} />
        </button>
      </div>
      {(choices.length > 5 || query) && (
        <label className="mx-3 my-1 flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-zinc-400 focus-within:border-accent/60">
          <VscSearch />
          <input
            type="search"
            value={query}
            aria-label="Search models"
            placeholder="Search models"
            onChange={(e) => setQuery(e.target.value)}
            className="w-full min-w-0 bg-transparent text-zinc-100 outline-none placeholder:text-zinc-500"
          />
        </label>
      )}
      <div
        ref={list}
        role="menu"
        aria-label="Available models"
        aria-busy={refreshing}
        className="my-1 max-h-[min(23.125rem,48dvh)] min-h-0 overflow-y-auto overscroll-contain px-2"
      >
        {matches.map(({ slug, display_name }) => (
          <button
            type="button"
            key={slug}
            role="menuitemradio"
            aria-checked={model === slug}
            disabled={disabled}
            onClick={() => {
              setModel(slug);
              close();
            }}
            className="my-0.5 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-zinc-300 hover:bg-white/[0.06] focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-orange-400 aria-checked:bg-orange-500/10 aria-checked:font-medium aria-checked:text-orange-300 disabled:opacity-60"
          >
            <span className="flex-1 wrap-anywhere">{display_name}</span>
            {model === slug && <VscCheck size={18} className="shrink-0 text-accent" />}
          </button>
        ))}
        {!matches.length && (
          <p role="status" className="p-4 text-center text-zinc-400">
            {refreshing ? "Loading models…" : filter ? "No matching models" : "No models available"}
          </p>
        )}
      </div>
      <div
        className="border-t border-white/10 px-4 py-3 text-xs text-zinc-400"
        role={error ? "alert" : "status"}
      >
        {refreshing ? (
          "Updating models…"
        ) : error ? (
          <div className="flex items-center gap-2 text-orange-200">
            <span>{error}</span>
            <button
              type="button"
              className="ml-auto shrink-0 rounded-md bg-white/10 px-2 py-2 font-medium hover:bg-white/15"
              onClick={() => void refresh()}
            >
              Retry
            </button>
          </div>
        ) : disabled ? (
          "You can switch models when this step finishes."
        ) : (
          "Models available on your ChatGPT account"
        )}
      </div>
    </div>
  );
}
