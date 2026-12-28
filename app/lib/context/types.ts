import type { Message } from "../schemas/message";

export type AgentState = "idle" | "thinking" | "researching" | "generating" | "validating";
type WithoutMetadata<T> = T extends Message ? Omit<T, "id" | "timestamp"> : never;
export type Progress =
  | { type: "state"; state: AgentState }
  | { type: "done" }
  | WithoutMetadata<Message>;
