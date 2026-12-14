import { NextRequest } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);

const SYSTEM = "Você é o agente de desenvolvimento do Faruvo Studio, especializado em Roblox Studio, Luau e construção de jogos. Você está conectado a um servidor MCP escolhido pelo usuário. Use as ferramentas MCP disponíveis para inspecionar o projeto antes de alterá-lo, entender a estrutura existente e executar as tarefas solicitadas. Planeje em etapas pequenas. Prefira operações reversíveis e não apague ou sobrescreva sistemas sem necessidade. Depois de cada alteração importante, leia/verifique o resultado usando as ferramentas disponíveis. Não invente resultados: só diga que algo foi feito quando a ferramenta retornar sucesso. Se faltar uma ferramenta necessária, explique a limitação. Não exponha segredos. Responda em português brasileiro. Não revele raciocínio privado; forneça apenas um resumo conciso do plano e das ações.";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta para usar o Faruvo Studio." }, { status: 401 });
  const token = process.env.OPEN_ROUTER_TOKEN;
  if (!token) return Response.json({ error: "OPEN_ROUTER_TOKEN não está configurada no servidor." }, { status: 503 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido." }, { status: 400 }); }
  if (!isRecord(body) || !Array.isArray(body.messages) || body.messages.length > 40 || !Array.isArray(body.tools) || body.tools.length > 100) {
    return Response.json({ error: "Mensagens ou ferramentas inválidas." }, { status: 400 });
  }
  const messages = body.messages.filter((value): value is JsonRecord => {
    if (!isRecord(value)) return false;
    return ["user", "assistant", "tool"].includes(String(value.role)) &&
      (typeof value.content === "string" || value.content === null || Array.isArray(value.content)) &&
      (value.tool_calls === undefined || Array.isArray(value.tool_calls)) &&
      (value.tool_call_id === undefined || typeof value.tool_call_id === "string");
  });
  const tools = body.tools.filter((value): value is JsonRecord => {
    if (!isRecord(value) || !isRecord(value.function)) return false;
    return value.type === "function" && typeof value.function.name === "string" &&
      value.function.name.length <= 64 && isRecord(value.function.parameters);
  });
  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(process.env.NEXT_PUBLIC_APP_URL ? { "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL } : {}), "X-Title": "Faruvo Studio" },
      body: JSON.stringify({ model: "openrouter/auto", messages: [{ role: "system", content: SYSTEM }, ...messages], ...(tools.length ? { tools, tool_choice: "auto" } : {}), temperature: 0.2, max_tokens: 5000 }),
      signal: AbortSignal.timeout(60000),
    });
    const payload = await upstream.json();
    if (!upstream.ok) return Response.json({ error: payload?.error?.message || "A OpenRouter não conseguiu processar a solicitação." }, { status: upstream.status === 429 ? 429 : 502 });
    return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falha ao consultar a OpenRouter." }, { status: 502 });
  }
}