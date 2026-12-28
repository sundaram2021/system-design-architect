import { useCallback, useEffect, useRef, useState } from "react";
import { usePlan, useLossWarning } from "../chatgpt/provider";
import { SessionError } from "../chatgpt/browser";
import type { Message, Plan, QuestionOption } from "../schemas/message";
import type { AgentState, Progress, CanvasNotice } from "../schemas/workflow";
import type { Canvas } from "../schemas/canvas";
import { updateCanvas } from "./update-canvas";
import { runWorkflow, type Job } from "./run-workflow";

const welcome: Message = {
  id: "welcome",
  type: "system",
  timestamp: 0,
  content:
    "What are we designing? Describe the system and who will use it. I’ll ask about any missing details before drawing the architecture.",
};

export function useArchitectLogic() {
  const { select, expire, refresh } = usePlan();
  const [messages, setMessages] = useState<Message[]>([welcome]);
  useLossWarning(messages.length > 1);
  const [currentPlan, setPlan] = useState<Plan | null>(null);
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [canvasVersion, bump] = useState(0);
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [followUp, setFollowUp] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState("");
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    return () => {
      window.removeEventListener("offline", update);
      window.removeEventListener("online", update);
    };
  }, []);
  const pending = useRef<AbortController | null>(null);
  const unfinished = useRef<Extract<Job, { route: "design" }> | null>(null);

  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );

  const add = useCallback((event: Progress | CanvasNotice) => {
    if (event.type === "done") return;
    if (event.type === "retry") return setRetryNotice("Restoring the connection…");
    if (event.type === "state") {
      setRetryNotice("");
      return setAgentState(event.state);
    }
    if (event.type === "plan") setPlan(event.plan);
    const message = { ...event, id: crypto.randomUUID(), timestamp: Date.now() };
    setMessages((old) => [...old, message]);
  }, []);

  const run = useCallback(
    async (job: Job) => {
      if (pending.current) return;
      const controller = new AbortController();
      const timeout = AbortSignal.timeout(170_000);
      const signal = AbortSignal.any([controller.signal, timeout]);
      pending.current = controller;
      setProblem(null);
      setAgentState(job.route === "canvas" ? "generating" : "thinking");
      try {
        if (job.route === "design") unfinished.current = job;
        const result = await runWorkflow(job, select, signal, add, (value) => {
          if (!signal.aborted && job.route === "design") job.data.checkpoint = value;
        });
        signal.throwIfAborted();
        if (result.route === "design") {
          unfinished.current = null;
          for (const event of result.messages) add(event);
        } else {
          const { diagram } = result;
          setCanvas(diagram);
          bump((id) => id + 1);
          add({ type: "canvas", status: "complete", message: diagram.summary });
          return true;
        }
      } catch (error) {
        if (pending.current !== controller) return;
        const status = error instanceof SessionError ? error.status : 0;
        if (status === 401) expire();
        if (status === 409) void refresh();
        const message = controller.signal.aborted
          ? "Stopped."
          : timeout.aborted
            ? "This step timed out. Try again."
            : error instanceof SessionError
              ? error.message
              : !navigator.onLine
                ? "You’re offline. Your design is still open."
                : "The design server is unavailable. Your chat is still here.";
        setProblem(message);
      } finally {
        if (pending.current === controller) {
          pending.current = null;
          setAgentState("idle");
          setRetryNotice("");
        }
      }
    },
    [select, add, expire, refresh],
  );

  const sendMessage = useCallback(
    async (content: string, questionId?: string) => {
      if (pending.current || !content.trim()) return;
      // Resubmitting an unanswered request resumes the very same turn. Keep
      // its original ID and timestamp so its checkpoint remains valid.
      const last = messages.at(-1);
      if (last?.type === "user" && last.content === content && unfinished.current) {
        await run(unfinished.current);
        return;
      }
      const next: Extract<Message, { type: "user" }> = {
        id: crypto.randomUUID(),
        type: "user",
        content,
        timestamp: Date.now(),
      };
      const history = messages.map((m) =>
        m.type === "question" && !m.answered ? { ...m, answered: true } : m,
      );
      setMessages([...history, next]);
      const isFollowUp = questionId ? followUp : Boolean(canvas || currentPlan);
      setFollowUp(isFollowUp);
      if (!questionId) setPlan(null);
      const lastPlan = history.map((m) => m.type).lastIndexOf("plan");
      const relevant = history
        .slice(Math.max(lastPlan, 0))
        .filter((m) => m.type === "user" || m.type === "question" || m.type === "plan");
      await run({
        route: "design",
        data: { messages: [...relevant, next], phase: isFollowUp ? "follow_up" : "initial_design" },
      });
    },
    [messages, canvas, currentPlan, followUp, run],
  );

  const selectOption = (id: string, option: QuestionOption | string) =>
    sendMessage(typeof option === "string" ? option : option.label, id);
  const approvePlan = async () => {
    const pendingPlan = messages.find((m) => m.type === "plan" && m.plan === currentPlan);
    if (pending.current || !currentPlan || pendingPlan?.type !== "plan" || !pendingPlan.review)
      return;
    const updated = canvas && updateCanvas(canvas, currentPlan);
    if (updated) {
      setProblem(null);
      setCanvas(updated);
      add({ type: "canvas", status: "complete", message: updated.summary });
      return true;
    }
    return run({
      route: "canvas",
      data: { plan: currentPlan, review: pendingPlan.review.feedback },
    });
  };
  const reset = () => {
    unfinished.current = null;
    pending.current?.abort();
    pending.current = null;
    setRetryNotice("");
    setProblem(null);
    setAgentState("idle");
    setMessages([welcome]);
    setPlan(null);
    setCanvas(null);
    setFollowUp(false);
  };

  return {
    messages,
    currentPlan,
    agentState,
    isLoading: agentState !== "idle",
    canvasNodes: canvas?.nodes ?? [],
    canvasEdges: canvas?.edges ?? [],
    canvasTitle: canvas?.title ?? "",
    canvasVersion,
    planApproved: Boolean(currentPlan && canvas && messages.at(-1)?.type === "canvas"),
    sendMessage,
    selectOption,
    approvePlan,
    reset,
    problem,
    retryNotice: offline ? "Waiting for your connection…" : retryNotice,
    stop: () => pending.current?.abort(),
  };
}
