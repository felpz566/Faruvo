"use server";

import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { getApinexModels } from "@/lib/ai/apinex";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta para usar o Faruvo Studio." }, { status: 401 });

  const token = process.env.APINEX_API_KEY;
  if (!token) return Response.json({ error: "APINEX_API_KEY não está configurada no servidor." }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido." }, { status: 400 }); }
  if (!isRecord(body) || !Array.isArray(body.messages) || body.messages.length > 40 || !Array.isArray(body.tools) || body.tools.length > 100 || typeof body.selectedModel !== "string") {
    return Response.json({ error: "Mensagens, modelo ou ferramentas inválidas." }, { status: 400 });
  }

  const messages = body.messages.filter((value): value is JsonRecord => {
    if (!isRecord(value) || !["user", "assistant", "tool"].includes(String(value.role))) return false;
    return (typeof value.content === "string" || value.content === null) &&
      (value.tool_calls === undefined || Array.isArray(value.tool_calls)) &&
      (value.tool_call_id === undefined || typeof value.tool_call_id === "string");
  });
  if (!messages.length || !messages.some((message) => message.role === "user")) return Response.json({ error: "Envie uma mensagem para começar." }, { status: 400 });

  const tools = body.tools.filter((value): value is JsonRecord => {
    if (!isRecord(value) || !isRecord(value.function)) return false;
    return value.type === "function" && typeof value.function.name === "string" &&
      value.function.name.length <= 64 && isRecord(value.function.parameters);
  });

  try {
    const models = await getApinexModels();
    if (!models.includes(body.selectedModel)) return Response.json({ error: "O modelo selecionado não está disponível no catálogo APINex." }, { status: 400 });

    const upstream = await fetch("https://api.apinex.bond/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({
        model: body.selectedModel,
        messages: [{ role: "system", content: "Você é o Faruvo Studio, um agente de desenvolvimento especializado em Roblox Studio e Luau. Responda em português brasileiro. Quando ferramentas MCP estiverem disponíveis, use-as para inspecionar e executar as tarefas solicitadas. Não invente ações ou resultados. Prefira alterações pequenas e reversíveis; verifique o resultado com ferramentas quando possível. Se não houver ferramenta adequada, explique a limitação. Não revele raciocínio privado nem segredos." }, ...messages],
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
        stream: true,
        temperature: 0.2,
        max_tokens: 5000,
      }),
      signal: request.signal,
    });

    if (!upstream.ok) {
      const payload = await upstream.json().catch(() => null) as { error?: { message?: string } } | null;
      return Response.json({ error: payload?.error?.message || "A APINex não conseguiu processar a solicitação." }, { status: upstream.status === 429 ? 429 : 502 });
    }
    if (!upstream.body) return Response.json({ error: "A APINex não retornou um fluxo de resposta." }, { status: 502 });
    return new Response(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falha ao consultar a APINex." }, { status: 502 });
  }
}
