import type { ChatMessage } from "@/types/chat";

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

type OpenRouterChunk = {
  choices?: Array<{ delta?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  error?: { message?: string };
};

export interface CompletionOptions {
  token: string;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  signal: AbortSignal;
  onToken?: (token: string) => void;
}

function extractText(content: OpenRouterChunk["choices"] extends Array<infer T> ? T extends { delta?: infer D } ? D extends { content?: infer C } ? C : never : never : never) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((part) => part && typeof part === "object" && "text" in part)
      .map((part) => (part as { text: string }).text)
      .join("");
  }
  return "";
}

export async function streamOpenRouterCompletion({
  token,
  model,
  messages,
  signal,
  onToken,
}: CompletionOptions): Promise<string> {
  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://faruvo.com",
      "X-Title": "Faruvo",
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      max_tokens: 6000,
      temperature: 0.65,
    }),
    signal,
  });

  if (!response.ok) {
    const body = await response.text();
    let message = `OpenRouter request failed (${response.status}).`;
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string } };
      message = parsed.error?.message || message;
    } catch {
      // Keep the generic message if the provider did not return JSON.
    }
    throw new Error(message);
  }

  if (!response.body) throw new Error("OpenRouter returned an empty response stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const dataLine = frame
        .split("\n")
        .find((line) => line.startsWith("data:"));
      if (!dataLine) continue;

      const data = dataLine.slice(5).trim();
      if (!data || data === "[DONE]") continue;

      let chunk: OpenRouterChunk;
      try {
        chunk = JSON.parse(data) as OpenRouterChunk;
      } catch {
        continue;
      }

      if (chunk.error?.message) throw new Error(chunk.error.message);
      const content = extractText(chunk.choices?.[0]?.delta?.content);
      if (!content) continue;
      result += content;
      onToken?.(content);
    }
  }

  return result;
}

export function toModelMessages(messages: ChatMessage[]) {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}
