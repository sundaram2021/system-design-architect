"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Choice, Selection } from "../schemas/workflow";
import {
  type Account,
  type Grant,
  loadModels,
  loginDevice,
  type Challenge,
  request,
  SessionError,
} from "./browser";
import { forgetLogin, remember, renewLogin, resumeLogin } from "./remember";

function message(error: unknown) {
  return error instanceof Error ? error.message : "Could not connect to ChatGPT.";
}

function usePlanSession() {
  const current = useRef<Account | null>(null);
  const pendingLogin = useRef<AbortController | null>(null);
  const renewing = useRef<Promise<Grant> | null>(null);
  const [restoring, setRestoring] = useState(true);
  const channel = useRef<BroadcastChannel | null>(null);
  const [account, setAccount] = useState("");
  const [deadline, setDeadline] = useState(0);
  const [challenge, show] = useState<Challenge | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [model, updateModel] = useState("");
  const selected = useRef("");
  const setModel = useCallback((value: string) => {
    selected.current = value;
    updateModel(value);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(0);
  const loading = useRef<Account | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reconnect, setReconnect] = useState(false);
  const expire = useCallback(() => {
    const session = current.current;
    if (session) void forgetLogin(session);
    current.current = null;
    loading.current = null;
    setRefreshing(false);
    setChoices([]);
    setModel("");
    setDeadline(0);
    setReconnect(true);
    setError("Reconnect to continue. Your design is still in this tab.");
  }, [setModel]);
  const [generation, reset] = useState(0);

  const getTicket = useCallback(async () => {
    const session = current.current;
    if (!session) throw new Error("Sign in with ChatGPT first.");
    if (session.end <= Date.now()) {
      expire();
      throw new SessionError("Your ChatGPT session ended. Sign in again.", 401);
    }
    if (session.expires - Date.now() < 60_000) {
      renewing.current ??= renewLogin(session)
        .catch((error) => {
          if (current.current === session && error instanceof SessionError && error.status === 401)
            expire();
          throw error;
        })
        .finally(() => {
          renewing.current = null;
        });
      const grant = await renewing.current;
      if (current.current !== session) throw new Error("Session ended.");
      Object.assign(session, grant);
    }
    return session.ticket;
  }, [expire]);

  const refresh = useCallback(async () => {
    const session = current.current;
    if (!session || loading.current === session) return;
    loading.current = session;
    setRefreshing(true);
    try {
      const previous = await getTicket();
      const { models, ticket } = await loadModels(previous);
      if (session !== current.current || session.ticket !== previous) return;
      session.ticket = ticket;
      void remember(session, previous);
      setChoices(models);
      const removed = Boolean(
        selected.current && !models.some((item) => item.slug === selected.current),
      );
      if (!latest.current) setModel(models[0]?.slug || "");
      else if (removed) setModel("");
      latest.current = Date.now();
      setError(
        !models.length
          ? "No models available. Check your ChatGPT account or refresh the list."
          : removed
            ? "Your model is no longer available. Choose another to continue."
            : "",
      );
    } catch (err) {
      if (session !== current.current) return;
      if (err instanceof SessionError && err.status === 401) return expire();
      if (err instanceof SessionError && err.status === 403) {
        setModel("");
        setChoices([]);
      }
      setError(message(err));
    } finally {
      if (loading.current === session) {
        loading.current = null;
        setRefreshing(false);
      }
    }
  }, [getTicket, setModel, expire]);

  const refreshIfStale = useCallback(() => {
    if (document.visibilityState === "visible" && Date.now() - latest.current > 60_000)
      void refresh();
  }, [refresh]);

  const choose = (value: string) => {
    if (choices.some((item) => item.slug === value)) {
      setModel(value);
      setError("");
    }
  };

  const clear = useCallback(() => {
    current.current = null;
    renewing.current = null;
    loading.current = null;
    setChoices([]);
    setModel("");
    setRefreshing(false);
    setReconnect(false);
    setDeadline(0);
    setAccount("");
    setError("");
    reset((id) => id + 1);
  }, [setModel]);

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline, expire]);

  useEffect(() => {
    const controller = new AbortController();
    let events: BroadcastChannel | null = null;
    try {
      events = new BroadcastChannel("design-void-login");
    } catch {
      // Storage-restricted browsers can still use the active tab.
    }
    channel.current = events;
    let restoring = false;
    let version = 0;
    if (events)
      events.onmessage = ({ data }) => {
        if (data !== "logout") return;
        version++;
        clear();
      };
    const restore = async () => {
      if (restoring || current.current || pendingLogin.current) return;
      restoring = true;
      const started = version;
      try {
        const session = await resumeLogin(controller.signal);
        if (
          controller.signal.aborted ||
          version !== started ||
          !session ||
          current.current ||
          pendingLogin.current
        )
          return;
        current.current = session;
        latest.current = 0;
        setDeadline(session.end);
        setAccount(session.account);
        setReconnect(false);
        setRestoring(false);
        await refresh();
      } catch (err) {
        if (!controller.signal.aborted && version === started && !current.current)
          setError(message(err));
      } finally {
        restoring = false;
        if (!controller.signal.aborted) setRestoring(false);
      }
    };
    void restore();
    window.addEventListener("online", restore);
    return () => {
      controller.abort();
      events?.close();
      channel.current = null;
      window.removeEventListener("online", restore);
    };
  }, [clear, refresh]);

  const signIn = async () => {
    if (pendingLogin.current) return;
    const controller = new AbortController();
    pendingLogin.current = controller;
    setBusy(true);
    setError("");
    try {
      const session = await loginDevice(controller.signal, show);
      if (controller.signal.aborted) return;
      setReconnect(false);
      latest.current = 0;
      current.current = session;
      await remember(session);
      if (current.current !== session) return;
      setDeadline(session.end);
      setAccount(session.account);
      await refresh();
    } catch (err) {
      if (!controller.signal.aborted) setError(message(err));
    } finally {
      show(null);
      pendingLogin.current = null;
      setBusy(false);
    }
  };

  useEffect(() => {
    const stop = () => pendingLogin.current?.abort();
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      window.removeEventListener("pagehide", stop);
    };
  }, []);

  const signOut = async () => {
    if (!window.confirm("Sign out on this browser and clear your open designs?")) return;
    const session = current.current;
    clear();
    channel.current?.postMessage("logout");
    if (!session) return;
    setBusy(true);
    const ticket = await forgetLogin(session, true);
    const result = await request<{ cleared: boolean }>("logout", { ticket }).catch(() => null);
    if (!result?.cleared)
      setError("Session cleared in this tab. The server could not confirm sign-out.");
    setBusy(false);
  };

  useEffect(() => {
    if (!account) return;
    const update = refreshIfStale;
    document.addEventListener("visibilitychange", update);
    window.addEventListener("online", update);
    const interval = window.setInterval(update, 5 * 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("online", update);
      window.removeEventListener("focus", update);
    };
  }, [account, refreshIfStale]);

  const select = useCallback(async (): Promise<Selection> => {
    const model = selected.current;
    if (!model) throw new SessionError("Choose a ChatGPT model first.", 409);
    return { ticket: await getTicket(), model };
  }, [getTicket]);

  const cancel = () => pendingLogin.current?.abort();
  return {
    account,
    restoring,
    challenge,
    cancel,
    choices,
    model,
    setModel: choose,
    refreshing,
    refreshIfStale,
    reconnect,
    expire,
    busy,
    error,
    signIn,
    signOut,
    select,
    refresh,
    generation,
  };
}

const PlanContext = createContext<ReturnType<typeof usePlanSession> | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  const plan = usePlanSession();
  return (
    <PlanContext.Provider key={plan.generation} value={plan}>
      {children}
    </PlanContext.Provider>
  );
}

export function usePlan() {
  const value = useContext(PlanContext);
  if (!value) throw new Error("PlanProvider is missing.");
  return value;
}

export function useLossWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.removeEventListener("beforeunload", warn);
        window.location.reload();
      }
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pageshow", restored);
    };
  }, [active]);
}
