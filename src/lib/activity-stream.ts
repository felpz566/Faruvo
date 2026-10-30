import type { ActivityStreamMessage } from "@/types/activity";

export interface ActivityStreamHandlers {
  onEvent: (event: ActivityStreamMessage) => void;
  onError?: (error: Event) => void;
}

/**
 * Connects a chat task to the live activity stream.
 * The backend should emit ActivityStreamMessage objects as SSE "message" events.
 */
export function subscribeToActivity(
  taskId: string,
  handlers: ActivityStreamHandlers,
): () => void {
  const url = `/api/activity?taskId=${encodeURIComponent(taskId)}`;
  const source = new EventSource(url);

  source.onmessage = (message) => {
    try {
      handlers.onEvent(JSON.parse(message.data) as ActivityStreamMessage);
    } catch {
      handlers.onError?.(new Event("invalid-activity-event"));
    }
  };

  source.onerror = (error) => handlers.onError?.(error);

  return () => source.close();
}
