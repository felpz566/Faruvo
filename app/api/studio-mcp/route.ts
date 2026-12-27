import { NextRequest } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The endpoint is intentionally server-only: never serialize it into the Studio page.
const MCP_ENDPOINT = process.env.RUSTUDIO_MCP_URL;
const ALLOWED_METHODS = new Set(["initialize", "notifications/initialized", "tools/list", "tools/call"]);

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return Response.json({ error: "Entre na sua conta para acessar o Rustudio MCP." }, { status: 401 });
  }

  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return Response.json({ error: "Origem da solicitação não permitida." }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Solicitação MCP inválida." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  if (typeof input.method !== "string" || !ALLOWED_METHODS.has(input.method)) {
    return Response.json({ error: "Método MCP não permitido." }, { status: 400 });
  }
  if (input.params !== undefined && (!input.params || typeof input.params !== "object" || Array.isArray(input.params))) {
    return Response.json({ error: "Parâmetros MCP inválidos." }, { status: 400 });
  }
  if (!MCP_ENDPOINT) return Response.json({ error: "O endpoint MCP ainda não foi configurado no servidor. Defina RUSTUDIO_MCP_URL na Vercel." }, { status: 503 });
  const token = process.env.RUSTUDIO_MCP_TOKEN || (typeof input.token === "string" ? input.token.trim() : "");
  if (!token) return Response.json({ error: "Configure RUSTUDIO_MCP_TOKEN no servidor ou informe seu token de acesso." }, { status: 503 });

  const headers = new Headers({
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-03-26",
    Authorization: "Bearer " + token,
  });
  if (typeof input.sessionId === "string" && input.sessionId.length <= 512) {
    headers.set("Mcp-Session-Id", input.sessionId);
  }

  const notification = input.method.startsWith("notifications/");
  try {
    const upstream = await fetch(MCP_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        ...(notification ? {} : { id: crypto.randomUUID() }),
        method: input.method,
        params: input.params || {},
      }),
      cache: "no-store",
      signal: request.signal,
    });
    if (!upstream.ok) {
      return Response.json({ error: "O servidor Rustudio recusou a solicitação (HTTP " + upstream.status + ")." }, { status: upstream.status === 401 || upstream.status === 403 ? upstream.status : 502 });
    }
    const responseHeaders = new Headers({
      "Cache-Control": "no-store",
      "Content-Type": upstream.headers.get("content-type") || "application/json",
    });
    const nextSessionId = upstream.headers.get("Mcp-Session-Id");
    if (nextSessionId) responseHeaders.set("X-Mcp-Session-Id", nextSessionId);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: "Não foi possível alcançar o servidor Rustudio MCP." }, { status: 502 });
  }
}
