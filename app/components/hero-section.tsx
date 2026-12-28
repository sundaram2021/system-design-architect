"use client";

import { HiOutlineLibrary } from "react-icons/hi";
import { VscLock } from "react-icons/vsc";
import { usePlan } from "../lib/chatgpt/provider";
import { useArchitect } from "../lib/context/architect-context";
import { SignIn } from "./sign-in";

function Blueprint() {
  return (
    <svg
      viewBox="0 0 360 148"
      fill="none"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mx-auto mb-6 w-full max-w-[22rem]"
      aria-hidden="true"
    >
      <g stroke="#535353">
        <path
          d="M12 74H146M210 74H234Q248 74 248 60V48Q248 34 262 34H344M234 74Q248 74 248 88V100Q248 114 262 114H344"
          strokeDasharray="4 5"
        />
        <rect x="33" y="49" width="50" height="50" rx="13" fill="#181818" />
        <rect x="277" y="10" width="48" height="48" rx="13" fill="#181818" />
        <rect x="277" y="90" width="48" height="48" rx="13" fill="#181818" />
      </g>
      <g stroke="#adadad">
        <rect x="47" y="64" width="22" height="16" rx="3" />
        <path d="M58 80v4m-5 0h10M47 69h22" />
        <ellipse cx="301" cy="27" rx="9" ry="4" />
        <path d="M292 27v14c0 5 18 5 18 0V27m-18 7c0 5 18 5 18 0" />
        <path d="m301 103 11 6-11 6-11-6zM290 114l11 6 11-6m-22 5 11 6 11-6" />
      </g>
      <g stroke="currentColor" className="text-accent">
        <rect x="146" y="42" width="64" height="64" rx="17" fill="#24160f" />
        <rect x="166" y="60" width="24" height="11" rx="3" />
        <rect x="166" y="77" width="24" height="11" rx="3" />
        <path d="M171 65h2m-2 17h2M83 74h63m-6-5 6 5-6 5M210 74h24Q248 74 248 60V48Q248 34 262 34h15m-6-5 6 5-6 5" />
        <circle cx="235" cy="74" r="2.6" fill="currentColor" />
      </g>
    </svg>
  );
}

export function HeroSection({
  showLogin = false,
  onOpen,
  sidebar,
}: {
  showLogin?: boolean;
  onOpen?: () => void;
  sidebar?: boolean;
}) {
  const { error } = usePlan();
  const { isLoading, currentPlan, messages } = useArchitect();
  return (
    <div className="flex h-full overflow-auto bg-[radial-gradient(ellipse_at_center,#17130f99,transparent_65%)] px-5">
      {showLogin ? (
        <div className="m-auto py-8 text-center">
          <HiOutlineLibrary className="mx-auto mb-5 text-5xl text-accent" />
          <h1 className="text-5xl font-black uppercase tracking-tighter sm:text-7xl">
            Design <span className="text-accent">Void</span>
          </h1>
          <p className="mx-auto my-5 max-w-sm text-balance text-sm leading-6 text-zinc-400">
            Describe your system, review the plan and turn it into an interactive architecture
            diagram.
          </p>
          <div className="mx-auto max-w-xs">
            <SignIn />
            <p id="chatgpt-privacy" className="mt-4 text-balance text-xs leading-5 text-zinc-300">
              <VscLock
                aria-hidden="true"
                className="mr-1 inline-block align-text-bottom text-accent"
              />
              We don’t keep your account details or designs after this session. Refreshing clears
              your work.
            </p>
            <p className="mt-2 text-xs text-zinc-400">Uses your ChatGPT plan’s Codex allowance.</p>
            {error && (
              <p role="alert" className="mt-2 text-sm text-orange-300">
                {error}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="m-auto w-full max-w-md py-8 text-center">
          <Blueprint />
          <h2 className="text-2xl font-semibold tracking-tight">
            {isLoading
              ? "Working on your design"
              : currentPlan
                ? "Your plan is ready"
                : "Your architecture canvas"}
          </h2>
          <p className="mx-auto mt-3 max-w-xs text-balance text-sm leading-6 text-zinc-400">
            {isLoading
              ? "Follow progress in the chat."
              : currentPlan
                ? "Review the plan in the chat to generate your diagram."
                : messages.length > 1
                  ? "Continue in the chat to refine your plan."
                  : "Describe your system in the chat. Your diagram will appear here once you approve the plan."}
          </p>
          {!sidebar && (
            <button
              className="mt-5 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2 text-sm font-medium text-orange-300 hover:bg-accent/20"
              onClick={onOpen}
            >
              Open chat
            </button>
          )}
        </div>
      )}
    </div>
  );
}
