import { useCallback, useEffect, useRef, useState } from "react";
import { usePlan } from "../chatgpt/provider";
import type { Message, Plan, QuestionOption } from "../schemas/message";
import type { CanvasNode, CanvasEdge } from "../schemas/canvas";
import type { AgentState, Progress } from "./types";

const welcome: Message = {
  id: "welcome",
  type: "system",
  timestamp: 0,
  content:
    "Welcome, Architect. Describe the system you wish to design and I will help you create a comprehensive architecture.",
};

type Canvas = { title: string; nodes: CanvasNode[]; edges: CanvasEdge[] };

async function readProgress(response: Response, onEvent: (event: Progress) => void) {
  if (!response.body) throw new Error("No design response received.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error("The design was interrupted. Please try again.");
      const lines = (pending + value).split("\n");
      pending = lines.pop() || "";
      for (const line of lines) {
        const event: Progress = JSON.parse(line);
        if (event.type === "done") return;
        if (event.type === "error") throw new Error(event.message);
        onEvent(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function useArchitectLogic() {
  const { select } = usePlan();
  const [messages, setMessages] = useState<Message[]>([welcome]);
  const [currentPlan, setPlan] = useState<Plan | null>(null);
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [agentState, setAgentState] = useState<AgentState>("idle");
  const [followUp, setFollowUp] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const add = useCallback((event: Progress) => {
    if (event.type === "done") return;
    if (event.type === "state") return setAgentState(event.state);
    if (event.type === "plan") setPlan(event.plan);
    const message = { ...event, id: crypto.randomUUID(), timestamp: Date.now() };
    setMessages((old) => [...old, message]);
  }, []);

  const run = useCallback(
    async (route: "design" | "canvas", data: object) => {
      if (pending.current) return;
      const controller = new AbortController();
      pending.current = controller;
      setAgentState(route === "canvas" ? "generating" : "thinking");
      try {
        const response = await fetch("/api/" + route, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...data, selection: await select() }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error((await response.json()).error || "Please try again.");
        if (route === "design") {
          await readProgress(response, add);
        } else {
          const diagram = await response.json();
          if (controller.signal.aborted) return;
          setCanvas(diagram);
          add({ type: "canvas", status: "complete", message: diagram.summary });
          return true;
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          add({
            type: "error",
            message: error instanceof Error ? error.message : "Please try again.",
          });
        }
      } finally {
        if (pending.current === controller) {
          pending.current = null;
          setAgentState("idle");
        }
      }
    },
    [add, select],
  );

  const sendMessage = useCallback(
    async (content: string, questionId?: string) => {
      if (pending.current || !content.trim()) return;
      const next: Message = {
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
      // Keep UI history in the tab. Only the current requirements and last plan
      // are needed by the model, never previous search snippets or UI events.
      const lastPlan = history.map((m) => m.type).lastIndexOf("plan");
      const relevant = history
        .slice(Math.max(lastPlan, 0))
        .filter((m) => m.type === "user" || m.type === "question" || m.type === "plan");
      await run("design", {
        messages: [...relevant, next],
        phase: isFollowUp ? "follow_up" : "initial_design",
      });
    },
    [messages, canvas, followUp, run],
  );

  const selectOption = useCallback(
    (id: string, option: QuestionOption | string) =>
      sendMessage(typeof option === "string" ? option : option.label, id),
    [sendMessage],
  );

  const approvePlan = useCallback(async () => {
    const pendingPlan = messages.find((m) => m.type === "plan" && m.plan === currentPlan);
    if (pendingPlan?.type === "plan") {
      return run("canvas", { plan: currentPlan, review: pendingPlan.review?.feedback });
    }
  }, [currentPlan, messages, run]);

  const reset = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setAgentState("idle");
    setMessages([welcome]);
    setPlan(null);
    setCanvas(null);
    setFollowUp(false);
  }, []);

  return {
    messages,
    currentPlan,
    agentState,
    isLoading: agentState !== "idle",
    canvasNodes: canvas?.nodes ?? [],
    canvasEdges: canvas?.edges ?? [],
    canvasTitle: canvas?.title ?? "",
    planApproved: Boolean(currentPlan && canvas && messages.at(-1)?.type === "canvas"),
    sendMessage,
    selectOption,
    approvePlan,
    reset,
  };
}
