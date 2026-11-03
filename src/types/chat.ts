export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  sourcePrompt?: string;\n  attachments?: Array<{ id: string; name: string; mimeType: string; size: number; dataUrl: string }>;
}

export interface ClarificationQuestion {
  id: string;
  label: string;
  description?: string;
  type: "multiple" | "text";
  options?: string[];
  required?: boolean;
}

export interface ClarificationForm {
  title: string;
  description: string;
  questions: ClarificationQuestion[];
  originalRequest: string;
}

export interface ChatStreamEvent {
  type: "activity" | "token" | "done" | "error" | "task" | "form";
  event?: import("@/types/activity").ActivityEvent;
  token?: string;
  message?: string;
  taskKind?: "writing" | "programming" | "reasoning";
  form?: ClarificationForm;
}
