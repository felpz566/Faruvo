export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
}

export interface ChatStreamEvent {
  type: "activity" | "token" | "done" | "error" | "task";
  event?: import("@/types/activity").ActivityEvent;
  token?: string;
  message?: string;
  taskKind?: "writing" | "programming" | "reasoning";
}
