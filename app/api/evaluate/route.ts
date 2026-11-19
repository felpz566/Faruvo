import { NextRequest } from "next/server";
import { auth } from "@/auth";
import { selectModel } from "@/lib/ai/model-router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return Response.json({ error: "Entre na sua conta para usar o Faruvo." }, { status: 401 });
  const trainingAdmins = new Set(["felipe.anastacio1904@gmail.com","felipinho.anastacio13@gmail.com"]);
  if (!trainingAdmins.has(session.user.email?.trim().toLowerCase() || "")) {
    return Response.json({ error: "A avaliação do AI Training é exclusiva para administradores autorizados." }, { status: 403 });
  }

  const token = process.env.OPEN_ROUTER_TOKEN;
  if (!token) return Response.json({ error: "OPEN_ROUTER_TOKEN não configurado." }, { status: 503 });
  let body: { prompt?: unknown; answer?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "JSON inválido." }, { status: 400 }); }
  if (typeof body.prompt !== "string" || typeof body.answer !== "string" || !body.prompt.trim() || !body.answer.trim() || body.prompt.length > 24000 || body.answer.length > 50000) {
    return Response.json({ error: "Informe uma pergunta e uma resposta válidas." }, { status: 400 });
  }
  try {
    const model = await selectModel(token, "reasoning");
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://faruvo.com", "X-Title": "Faruvo AI Evaluation" },
      body: JSON.stringify({
        model, stream: false, temperature: 0.15, max_tokens: 2200,
        messages: [
          { role: "system", content: "Você é o avaliador de qualidade do Faruvo. Avalie a resposta considerando a pergunta original. Priorize correção, completude, aderência, clareza e segurança. Não invente erros. Para código, considere sintaxe, APIs, compatibilidade, lógica, segurança e desempenho. Não afirme que executou testes. Responda somente JSON válido, sem Markdown ou raciocínio privado. Formato: {\"score\":0,\"verdict\":\"Aprovada | Parcial | Precisa corrigir\",\"summary\":\"...\",\"strengths\":[\"...\"],\"issues\":[\"...\"],\"improvements\":[\"...\"]}. score inteiro de 0 a 100; listas com no máximo 5 itens. Português do Brasil." },
          { role: "user", content: "PERGUNTA ORIGINAL:\n" + body.prompt + "\n\nRESPOSTA ORIGINAL:\n" + body.answer }
        ]
      }),
      signal: request.signal
    });
    if (!response.ok) return Response.json({ error: "O avaliador não conseguiu concluir a análise (HTTP " + response.status + ")." }, { status: 502 });
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }> };
    const content = payload.choices?.[0]?.message?.content;
    const raw = typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part.text || "").join("") : "";
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as { score?: number; verdict?: string; summary?: string; strengths?: unknown[]; issues?: unknown[]; improvements?: unknown[] };
    if (typeof parsed.score !== "number" || typeof parsed.summary !== "string" || typeof parsed.verdict !== "string") throw new Error("Formato de avaliação inválido.");
    const list = (items: unknown[] | undefined) => Array.isArray(items) ? items.filter((item): item is string => typeof item === "string").slice(0, 5) : [];
    return Response.json({ evaluation: { score: Math.max(0, Math.min(100, Math.round(parsed.score))), verdict: parsed.verdict.slice(0, 80), summary: parsed.summary.slice(0, 1800), strengths: list(parsed.strengths), issues: list(parsed.issues), improvements: list(parsed.improvements) } });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    return Response.json({ error: error instanceof Error ? error.message : "Não foi possível avaliar a resposta." }, { status: 502 });
  }
}
