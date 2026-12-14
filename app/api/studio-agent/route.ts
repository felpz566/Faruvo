import { NextRequest } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM = "Você é o agente de desenvolvimento do Faruvo Studio, especializado em Roblox Studio, Luau e construção de jogos. Você está conectado a um servidor MCP escolhido pelo usuário. Use as ferramentas MCP disponíveis para inspecionar o projeto antes de alterá-lo, entender a estrutura existente e executar as tarefas solicitadas. Planeje em etapas pequenas. Prefira operações reversíveis e não apague ou sobrescreva sistemas sem necessidade. Depois de cada alteração importante, leia/verifique o resultado usando as ferramentas disponíveis. Não invente resultados: só diga que algo foi feito quando a ferramenta retornar sucesso. Se faltar uma ferramenta necessária, explique a limitação. Não exponha segredos. Responda em português brasileiro. Não revele raciocínio privado; forneça apenas um resumo conciso do plano e das ações.";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta para usar o Faruvo Studio." }, { status: 401 });
  const token = process.env.OPEN_ROUTER_TOKEN;
  if (!token) return Response.json({ error: "OPEN_ROUTER_TOKEN não está configurada no servidor." }, { status: 503 });
  let body: any;
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido." }, { status: 400 }); }
  if (!Array.isArray(body.messages) || body.messages.length > 40 || !Array.isArray(body.tools) || body.tools.length > 100) {
    return Response.json({ error: "Mensagens ou ferramentas inválidas." }, { status: 400 });
  }
  const messages = body.messages.filter((m: any) => m && ["user", "assistant", "tool"].includes(m.role) && (typeof m.content === "string" || m.content === null || Array.isArray(m.content)) && (!m.tool_calls || Array.isArray(m.tool_calls)) && (!m.tool_call_id || typeof m.tool_call_id === "string"));
  const tools = body.tools.filter((t: any) => t?.type === "function" && typeof t.function?.name === "string" && t.function.name.length <= 64 && t.function.parameters && typeof t.function.parameters === "object");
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