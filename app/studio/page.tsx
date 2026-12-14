"use client";

import { FormEvent, useMemo, useState } from "react";
import { ArrowLeft, Bot, CheckCircle2, Circle, Code2, LoaderCircle, Plug, Send, Unplug, Wrench } from "lucide-react";
import Link from "next/link";

type McpTool = { name: string; description?: string; inputSchema?: Record<string, unknown> };
type ChatItem = { role: "user" | "assistant"; content: string };
type AgentResponse = { error?: string; choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }> };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const jsonRpc = async (url: string, token: string, method: string, params: unknown, sessionId?: string) => {
  const notification = method.startsWith("notifications/");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
      "MCP-Protocol-Version": "2025-03-26",
    },
    body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : { id: crypto.randomUUID() }), method, params }),
  });
  if (!response.ok) throw new Error(`MCP respondeu HTTP ${response.status}. Verifique a URL, autenticação e CORS.`);
  const nextSession = response.headers.get("Mcp-Session-Id") || sessionId;
  const type = response.headers.get("content-type") || "";
  const raw = await response.text();
  let payload: Record<string, unknown>;
  if (type.includes("text/event-stream") || raw.startsWith("event:") || raw.startsWith("data:")) {
    const data = raw.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).filter(Boolean);
    payload = data.length ? JSON.parse(data[data.length - 1]) : {};
  } else payload = raw ? JSON.parse(raw) : {};
  if (payload.error) {
    const rpcError = payload.error as { message?: unknown };
    throw new Error(typeof rpcError.message === "string" ? rpcError.message : "Erro MCP.");
  }
  return { result: payload.result, sessionId: nextSession };
};

export default function FaruvoStudioPage() {
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [sessionId, setSessionId] = useState<string>();
  const [tools, setTools] = useState<McpTool[]>([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [activity, setActivity] = useState("Pronto para conectar.");
  const [error, setError] = useState("");

  const toolSpecs = useMemo(() => tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64),
      description: `Ferramenta MCP ${tool.name}. ${tool.description || ""}`,
      parameters: tool.inputSchema || { type: "object", properties: {} },
    },
  })), [tools]);

  async function connect() {
    setConnecting(true); setError(""); setActivity("Iniciando sessão MCP…");
    try {
      const cleanUrl = url.trim();
      if (!/^https?:\/\//i.test(cleanUrl)) throw new Error("Informe uma URL HTTP ou HTTPS do servidor MCP.");
      const init = await jsonRpc(cleanUrl, token.trim(), "initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "Faruvo Studio", version: "0.1.0" },
      });
      const sid = init.sessionId;
      setSessionId(sid);
      await jsonRpc(cleanUrl, token.trim(), "notifications/initialized", {}, sid);
      const listed = await jsonRpc(cleanUrl, token.trim(), "tools/list", {}, sid);
      const resultData = listed.result;
      const available = isRecord(resultData) && Array.isArray(resultData.tools) ? resultData.tools as McpTool[] : [];
      setTools(available);
      setConnected(true);
      setActivity(`Conectado. ${available.length} ferramentas disponíveis.`);
    } catch (e) {
      setConnected(false); setSessionId(undefined); setTools([]);
      setError(e instanceof Error ? e.message : "Não foi possível conectar.");
      setActivity("Falha na conexão.");
    } finally { setConnecting(false); }
  }

  async function invokeTool(name: string, args: unknown) {
    const result = await jsonRpc(url.trim(), token.trim(), "tools/call", { name, arguments: args }, sessionId);
    return result.result;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = prompt.trim();
    if (!text || busy) return;
    if (!connected) { setError("Conecte ao MCP do Rustudio antes de enviar tarefas."); return; }
    setPrompt(""); setError(""); setBusy(true);
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next); setActivity("Faruvo está planejando a tarefa…");
    try {
      const history: Record<string, unknown>[] = next.map((m) => ({ role: m.role, content: m.content }));
      let finalText = "";
      for (let step = 0; step < 12; step++) {
        const response = await fetch("/api/studio-agent", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history, tools: toolSpecs }),
        });
        const data = await response.json() as AgentResponse;
        if (!response.ok) throw new Error(data.error || "Falha ao consultar o modelo.");
        const message = data.choices?.[0]?.message;
        if (!message) throw new Error("O modelo não retornou uma resposta.");
        if (message.content) finalText += message.content;
        if (!message.tool_calls?.length) break;
        history.push(message);
        for (const call of message.tool_calls) {
          const original = tools.find((t) => t.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) === call.function.name);
          if (!original) throw new Error("O modelo tentou chamar uma ferramenta desconhecida.");
          setActivity(`Executando ${original.name}…`);
          let args: unknown;
          try { args = JSON.parse(call.function.arguments || "{}"); } catch { throw new Error("Argumentos inválidos gerados para uma ferramenta."); }
          const result = await invokeTool(original.name, args);
          history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result).slice(0, 18000) });
        }
        if (step === 11) finalText += "\n\nA execução atingiu o limite de etapas desta solicitação.";
      }
      setMessages((current) => [...current, { role: "assistant", content: finalText || "Tarefa executada." }]);
      setActivity("Tarefa concluída.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro durante a execução.");
      setActivity("A execução foi interrompida.");
    } finally { setBusy(false); }
  }

  function disconnect() {
    setConnected(false); setSessionId(undefined); setTools([]);
    setActivity("Desconectado do servidor MCP.");
  }

  return (
    <main className="min-h-screen bg-[#0b0c0f] text-[#f3f4f6]">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0c0f]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link href="/" className="rounded-lg p-2 text-white/65 hover:bg-white/10 hover:text-white" aria-label="Voltar ao Faruvo"><ArrowLeft size={19}/></Link>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10"><Code2 size={19}/></div>
          <div><div className="font-semibold">Faruvo Studio</div><div className="text-xs text-white/45">Desenvolvimento de jogos com MCP</div></div>
          <div className="ml-auto flex items-center gap-2 text-xs text-white/55">{connected ? <><CheckCircle2 size={15} className="text-emerald-400"/> Conectado</> : <><Circle size={13}/> Desconectado</>}</div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-4">
          <section className="rounded-2xl border border-white/10 bg-[#121419] p-4">
            <div className="mb-3 flex items-center gap-2 font-medium"><Plug size={17}/> Conexão MCP</div>
            <label className="mb-1 block text-xs text-white/55">URL do servidor Rustudio</label>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://seu-servidor/mcp" className="mb-3 w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm outline-none focus:border-white/30"/>
            <label className="mb-1 block text-xs text-white/55">Token (opcional)</label>
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Bearer token" className="mb-3 w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm outline-none focus:border-white/30"/>
            {connected ? <button onClick={disconnect} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 py-2.5 text-sm hover:bg-white/5"><Unplug size={15}/> Desconectar</button> : <button onClick={connect} disabled={connecting || !url.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-semibold text-black disabled:opacity-50">{connecting ? <LoaderCircle size={16} className="animate-spin"/> : <Plug size={16}/>} {connecting ? "Conectando…" : "Conectar ao Rustudio"}</button>}
            <p className="mt-3 text-xs leading-relaxed text-white/40">A conexão é iniciada pelo navegador. O servidor precisa aceitar conexões web (CORS) e estar acessível pela internet/rede do dispositivo.</p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-[#121419] p-4">
            <div className="mb-3 flex items-center gap-2 font-medium"><Wrench size={17}/> Ferramentas descobertas <span className="ml-auto text-xs text-white/40">{tools.length}</span></div>
            {tools.length ? <div className="max-h-72 space-y-2 overflow-auto">{tools.map((tool) => <div key={tool.name} className="rounded-lg bg-white/[0.04] p-2.5"><div className="break-all text-xs font-medium">{tool.name}</div>{tool.description && <p className="mt-1 line-clamp-2 text-[11px] text-white/40">{tool.description}</p>}</div>)}</div> : <p className="text-xs text-white/40">As ferramentas do Rustudio aparecerão aqui após a conexão.</p>}
          </section>
        </aside>

        <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121419]">
          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3"><Bot size={18}/><span className="text-sm font-medium">Agente de desenvolvimento</span><span className="ml-auto text-xs text-white/40">{activity}</span></div>
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {!messages.length && <div className="mx-auto mt-16 max-w-md text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5"><Code2 size={26}/></div><h1 className="text-xl font-semibold">O que vamos construir?</h1><p className="mt-2 text-sm leading-relaxed text-white/45">Conecte ao MCP do Rustudio e descreva o sistema ou jogo. O Faruvo poderá descobrir e chamar as ferramentas disponibilizadas pelo servidor.</p></div>}
            {messages.map((message, index) => <div key={index} className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "ml-auto bg-white text-black" : "bg-white/[0.06] text-white/90"}`}>{message.content}</div>)}
            {busy && <div className="flex items-center gap-2 text-xs text-white/45"><LoaderCircle size={14} className="animate-spin"/>{activity}</div>}
          </div>
          {error && <div className="mx-4 mb-2 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs text-red-200">{error}</div>}
          <form onSubmit={submit} className="border-t border-white/10 p-3">
            <div className="flex items-end gap-2 rounded-xl border border-white/10 bg-black/20 p-2">
              <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder={connected ? "Descreva o que a IA deve fazer no Roblox Studio…" : "Conecte ao Rustudio para começar…"} disabled={!connected || busy} rows={2} className="max-h-40 min-h-12 flex-1 resize-y bg-transparent px-2 py-2 text-sm outline-none placeholder:text-white/30 disabled:opacity-50"/>
              <button type="submit" disabled={!connected || busy || !prompt.trim()} className="mb-1 flex h-9 w-9 items-center justify-center rounded-lg bg-white text-black disabled:opacity-30"><Send size={16}/></button>
            </div>
            <p className="mt-2 text-center text-[10px] text-white/30">A IA executa ações reais no Studio. Revise as permissões do servidor MCP antes de conectar.</p>
          </form>
        </section>
      </div>
    </main>
  );
}
