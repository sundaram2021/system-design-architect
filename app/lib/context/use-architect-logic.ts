import { useCallback, useEffect, useRef, useState } from "react";
import { usePlan } from "../chatgpt/provider";
import { SessionError } from "../chatgpt/browser";
import type { Message, Plan, QuestionOption } from "../schemas/message";
import type {
  AgentState,
  Progress,
  CanvasNotice,
  DesignRequest,
  DiagramRequest,
} from "../schemas/workflow";
import type { Canvas } from "../schemas/canvas";
import { checkResponse, readProgress } from "./design-response";

const welcome: Message = {
  id: "welcome",
  type: "system",
  timestamp: 0,
  content:
    "What are we designing? Describe the system and who will use it. I’ll ask about any missing details before drawing the architecture.",
};

type Job =
  | { route: "design"; data: Omit<DesignRequest, "selection"> }
  | { route: "canvas"; data: Omit<DiagramRequest, "selection"> };
type Problem = { route: Job["route"]; message: string; retryable: boolean };

export function useArchitectLogic() {
  const { select, expire, refresh } = usePlan();
  const [messages, setMessages] = useState<Message[]>([welcome]);
  const [currentPlan, setPlan] = useState<Plan | null>(null);
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [canvasVersion, bump] = useState(0);
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [followUp, setFollowUp] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [retryNotice, setRetryNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const failed = useRef<Job | null>(null);

  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );

  const add = useCallback((event: Progress | CanvasNotice) => {
    if (event.type === "done") return;
    if (event.type === "retry")
      return setRetryNotice("Temporary failure. Retrying (" + event.attempt + "/2)…");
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
      let checkpoint = job.data.checkpoint;
      pending.current = controller;
      failed.current = null;
      setProblem(null);
      setAgentState(job.route === "canvas" ? "generating" : "thinking");
      try {
        const selection = await select();
        signal.throwIfAborted();
        const response = await fetch("/api/" + job.route, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
          cache: "no-store",
          body: JSON.stringify({ ...job.data, selection }),
          signal,
        });
        await checkResponse(response);
        const result = await readProgress(response, job.route, (event) => {
          if (signal.aborted) return;
          if (event.type === "checkpoint") checkpoint = event.checkpoint;
          else add(event);
        });
        signal.throwIfAborted();
        if (result.route === "design") {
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
          ? "Stopped. You can retry this step."
          : timeout.aborted
            ? "This step timed out. Try again."
            : error instanceof SessionError
              ? error.message
              : !navigator.onLine
                ? "You’re offline. Reconnect and retry this step."
                : "Couldn’t reach the design server. Retry this step.";
        const retryable = ![400, 403, 413].includes(status);
        if (retryable) {
          job.data.checkpoint = checkpoint;
          failed.current = job;
        }
        setProblem({ route: job.route, message, retryable });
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
      const isFollowUp = questionId ? followUp : Boolean(canvas);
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
    [messages, canvas, followUp, run],
  );

  const selectOption = (id: string, option: QuestionOption | string) =>
    sendMessage(typeof option === "string" ? option : option.label, id);
  const approvePlan = async () => {
    const pendingPlan = messages.find((m) => m.type === "plan" && m.plan === currentPlan);
    if (currentPlan && pendingPlan?.type === "plan" && pendingPlan.review)
      return run({
        route: "canvas",
        data: { plan: currentPlan, review: pendingPlan.review.feedback },
      });
  };
  const reset = () => {
    pending.current?.abort();
    pending.current = null;
    failed.current = null;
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
    retryNotice,
    retry: () => (failed.current ? run(failed.current) : undefined),
    stop: () => pending.current?.abort(),
  };
}
