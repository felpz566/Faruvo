import { NextRequest } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const ADMINS = new Set(["felipe.anastacio1904@gmail.com", "felipinho.anastacio13@gmail.com"]);

function config() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase não configurado.");
  return { url, key };
}
function headers(key: string, extra?: Record<string,string>) {
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}
export async function GET(_request: NextRequest, context: { params: Promise<{ modelId: string }> }) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta." }, { status: 401 });
  try {
    const { modelId } = await context.params;
    const { url, key } = config();
    const query = new URLSearchParams({ select: "id,prompt,answer,category,notes,token_count,created_at", model_id: `eq.${modelId}`, order: "created_at.desc", limit: "2000" });
    const response = await fetch(`${url}/rest/v1/faruvo_model_datasets?${query}`, { headers: headers(key), cache: "no-store" });
    if (!response.ok) throw new Error("Falha ao carregar Dataset do modelo.");
    return Response.json({ entries: await response.json() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falha ao carregar Dataset." }, { status: 503 });
  }
}
export async function POST(request: NextRequest, context: { params: Promise<{ modelId: string }> }) {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return Response.json({ error: "Entre na sua conta." }, { status: 401 });
  if (!ADMINS.has(email)) return Response.json({ error: "Apenas Devs podem alterar o Dataset dos modelos." }, { status: 403 });
  try {
    const { modelId } = await context.params;
    const body = await request.json() as { entries?: unknown[] };
    if (!Array.isArray(body.entries) || body.entries.length > 2000) return Response.json({ error: "Envie até 2.000 exemplos." }, { status: 400 });
    const rows = body.entries.filter((item): item is { prompt: string; answer: string; category?: string; notes?: string; token_count?: number } =>
      !!item && typeof item === "object" && typeof (item as {prompt?:unknown}).prompt === "string" &&
      typeof (item as {answer?:unknown}).answer === "string" && (item as {prompt:string}).prompt.trim().length > 0
    ).map(item => ({ model_id: modelId, user_id: email, prompt: item.prompt.slice(0,12000), answer: item.answer.slice(0,24000), category: (item.category || "Geral").slice(0,100), notes: (item.notes || "").slice(0,1000), token_count: Math.max(0, Math.floor(item.token_count || 0)) }));
    if (rows.length !== body.entries.length) return Response.json({ error: "Há exemplos inválidos." }, { status: 400 });
    const { url, key } = config();
    const remove = await fetch(`${url}/rest/v1/faruvo_model_datasets?model_id=eq.${encodeURIComponent(modelId)}`, { method: "DELETE", headers: headers(key) });
    if (!remove.ok) throw new Error("Não foi possível atualizar o Dataset.");
    if (rows.length) {
      const insert = await fetch(`${url}/rest/v1/faruvo_model_datasets`, { method: "POST", headers: headers(key, { Prefer: "return=minimal" }), body: JSON.stringify(rows) });
      if (!insert.ok) throw new Error("Não foi possível salvar os exemplos.");
    }
    const tokenTotal = rows.reduce((sum,row) => sum + row.token_count,0);
    await fetch(`${url}/rest/v1/faruvo_models?id=eq.${encodeURIComponent(modelId)}`, { method: "PATCH", headers: headers(key, { Prefer: "return=minimal" }), body: JSON.stringify({ dataset_tokens: tokenTotal, updated_at: new Date().toISOString() }) });
    return Response.json({ saved: rows.length, dataset_tokens: tokenTotal });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Falha ao salvar Dataset." }, { status: 503 });
  }
}
