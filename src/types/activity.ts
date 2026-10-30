export type ActivityType =
  | "thinking"
  | "searching"
  | "reading"
  | "creating"
  | "editing"
  | "deleting"
  | "executing"
  | "generating"
  | "completed"
  | "error";

export type ActivityStatus = "running" | "completed" | "failed";

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  message: string;
  detail?: string;
  status: ActivityStatus;
  timestamp: number;
  target?: string;
}

export interface ActivityStreamMessage {
  taskId: string;
  event: ActivityEvent;
}
