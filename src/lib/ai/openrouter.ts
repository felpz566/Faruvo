import type { ChatMessage } from "@/types/chat";

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

type OpenRouterChunk = {
  choices?: Array<{ delta?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  error?: { message?: string };
};

export interface CompletionOptions {
  token: string;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string | Array<Record<string, unknown>> }>;
  signal: AbortSignal;
  onToken?: (token: string) => void;
  searchMode?: "off" | "auto" | "search" | "deep";
}

function extractText(content: string | Array<{ type?: string; text?: string }> | undefined) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((part) => typeof part.text === "string")
      .map((part) => part.text ?? "")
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
  searchMode = "auto",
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
      ...(searchMode !== "off" ? {
        tools: [{
          type: "openrouter:web_search",
          parameters: searchMode === "deep"
            ? { engine: "exa", mode: "deep-lite", max_results: 8, max_total_results: 20, max_uses: 5, search_context_size: "high" }
            : { engine: "exa", mode: "auto", max_results: searchMode === "auto" ? 5 : 5, max_total_results: searchMode === "auto" ? 8 : 8, max_uses: 2, search_context_size: "medium" },
        }],
      } : {}),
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

    const frames = buffer.split(/\r?\n\r?\n/);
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
  return messages.map((message) => {
    const attachments = message.attachments || [];
    if (attachments.length === 0) return { role: message.role, content: message.content };

    const content: Array<Record<string, unknown>> = [];
    if (message.content.trim()) content.push({ type: "text", text: message.content });
    for (const attachment of attachments) {
      if (attachment.mimeType.startsWith("image/")) {
        content.push({ type: "image_url", image_url: { url: attachment.dataUrl } });
      } else if (attachment.mimeType === "application/pdf") {
        content.push({ type: "file", file: { filename: attachment.name, file_data: attachment.dataUrl } });
      } else {
        const encoded = attachment.dataUrl.split(",")[1] || "";
        const text = Buffer.from(encoded, "base64").toString("utf8");
        content.push({ type: "text", text: "\n\n[Conteúdo do arquivo " + attachment.name + "]\n" + text.slice(0, 120000) + "\n[Fim do arquivo]" });
      }
    }
    return { role: message.role, content };
  });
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

export async function generateClarificationForm({
  token,
  model,
  request,
  signal,
}: {
  token: string;
  model: string;
  request: string;
  signal: AbortSignal;
}): Promise<ClarificationForm | null> {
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
      stream: false,
      temperature: 0.35,
      max_tokens: 1400,
      messages: [
        {
          role: "system",
          content: [
            "Você cria pequenos formulários de esclarecimento para o Faruvo.",
            "Responda SOMENTE com JSON válido, sem Markdown.",
            'Formato: {"kind":"form","title":"...","description":"...","questions":[{"id":"...","label":"...","description":"...","type":"multiple","options":["..."],"required":true}]}',
            'Se a solicitação já estiver suficientemente especificada ou não precisar de perguntas, retorne {"kind":"ready"}.',
            "Crie no máximo 4 perguntas, e só as realmente úteis. Nunca pergunte algo que o usuário já informou.",
            "Para escolhas, use type multiple com 3 a 6 opções curtas, adequadas a checkboxes. Para informação livre, use type text.",
            "Adapte as perguntas ao tipo de entrega: site (estilo, páginas, cores, recursos), app/sistema (plataforma, usuários, recursos, visual), jogo (gênero, mecânicas, plataforma), bot/automação (plataforma, gatilhos, ações), API/plugin/extensão (integrações, ambiente, funções), documento/relatório/apresentação/planilha (público, estrutura, estilo, conteúdo). Pergunte somente o que estiver faltando.",
            "Para quiz, use 4 perguntas por padrão se o usuário não indicar quantidade. Não pergunte a quantidade se já estiver no pedido; pergunte nível, público ou formato apenas se forem relevantes.",
            "Para programação avançada, não crie formulário por padrão: priorize análise e solução. Só pergunte se faltar requisito essencial.",
            "Escreva em português do Brasil. Seja específico para o pedido, não use perguntas genéricas.",
          ].join("\n"),
        },
        { role: "user", content: request },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Não foi possível preparar as perguntas adicionais (HTTP ${response.status}): ${body.slice(0, 300)}`);
  }

  const payload = await response.json() as {
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  };
  const raw = extractText(payload.choices?.[0]?.message?.content).trim();
  const cleaned = raw.replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  let parsed: { kind?: string; title?: string; description?: string; questions?: ClarificationQuestion[] };
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  if (parsed.kind !== "form" || !Array.isArray(parsed.questions)) return null;
  const questions = parsed.questions
    .filter((question) =>
      question &&
      typeof question.id === "string" &&
      typeof question.label === "string" &&
      (question.type === "multiple" || question.type === "text") &&
      (question.type !== "multiple" || (Array.isArray(question.options) && question.options.length > 0))
    )
    .slice(0, 4)
    .map((question) => ({
      ...question,
      options: question.type === "multiple" ? question.options?.filter((option) => typeof option === "string").slice(0, 6) : undefined,
    }));

  if (questions.length === 0) return null;
  return {
    title: typeof parsed.title === "string" ? parsed.title.slice(0, 100) : "Vamos definir alguns detalhes",
    description: typeof parsed.description === "string" ? parsed.description.slice(0, 240) : "Responda para eu preparar a melhor solução.",
    questions,
    originalRequest: request,
  };
}
