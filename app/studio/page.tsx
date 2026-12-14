"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  ArrowLeft, Bot, Check, CheckCircle2, ChevronRight, Circle, Code2,
  Command, Cpu, ExternalLink, FolderTree, LoaderCircle, MessageSquare,
  MoreHorizontal, Plug, Plus, Send, Settings2, ShieldCheck, Sparkles,
  Unplug, Wrench, X,
} from "lucide-react";
import Link from "next/link";

type McpTool = { name: string; description?: string; inputSchema?: Record<string, unknown> };
type ChatItem = { role: "user" | "assistant"; content: string };
type AgentResponse = { error?: string; choices?: Array<{ message?: { content?: string | null; tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }> } }> };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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
    const data = raw.split("\\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).filter(Boolean);
    payload = data.length ? JSON.parse(data[data.length - 1]) : {};
  } else payload = raw ? JSON.parse(raw) : {};
  if (payload.error) {
    const rpcError = payload.error as { message?: unknown };
    throw new Error(typeof rpcError.message === "string" ? rpcError.message : "Erro MCP.");
  }
  return { result: payload.result, sessionId: nextSession };
};

export default function FaruvoStudioPage() {
  const [url, setUrl] = useState("https://web.rustudio.org/__mcp/d689ef85416e2ef8");
  const [token, setToken] = useState("");
  const [sessionId, setSessionId] = useState<string>();
  const [tools, setTools] = useState<McpTool[]>([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [activity, setActivity] = useState("Aguardando conexão");
  const [error, setError] = useState("");
  const [showSettings, setShowSettings] = useState(false);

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
      if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) throw new Error("Informe uma URL HTTP ou HTTPS do servidor MCP.");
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
      setActivity("Rustudio conectado");
    } catch (e) {
      setConnected(false); setSessionId(undefined); setTools([]);
      setError(e instanceof Error ? e.message : "Não foi possível conectar.");
      setActivity("Falha na conexão");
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
    setMessages(next); setActivity("Faruvo está pensando…");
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
        if (step === 11) finalText += "\\n\\nA execução atingiu o limite de etapas desta solicitação.";
      }
      setMessages((current) => [...current, { role: "assistant", content: finalText || "Tarefa executada." }]);
      setActivity("Tarefa concluída");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro durante a execução.");
      setActivity("Execução interrompida");
    } finally { setBusy(false); }
  }

  function disconnect() {
    setConnected(false); setSessionId(undefined); setTools([]);
    setActivity("Desconectado");
  }

  return (
    <main className="flex h-[100dvh] min-h-[620px] flex-col overflow-hidden bg-[#0b0c0f] text-[#f1f2f4]">
      <header className="z-20 flex h-[62px] shrink-0 items-center border-b border-white/[0.07] bg-[#0d0e12] px-4 md:px-6">
        <Link href="/" className="mr-3 flex h-9 w-9 items-center justify-center rounded-xl text-white/55 transition hover:bg-white/[0.07] hover:text-white" aria-label="Voltar"><ArrowLeft size={18}/></Link>
        <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-gradient-to-br from-violet-400/25 to-indigo-500/10 text-violet-200 ring-1 ring-violet-300/15"><Code2 size={17}/></div>
        <div className="ml-3 leading-tight"><div className="text-[14px] font-semibold tracking-[-0.02em]">Faruvo <span className="text-white/45">Studio</span></div><div className="mt-1 text-[10px] tracking-wide text-white/35">ROBLOX DEVELOPMENT WORKSPACE</div></div>
        <div className="ml-auto flex items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 sm:flex"><span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-white/25"}`}/><span className="text-[11px] text-white/55">{connected ? "Rustudio online" : "Sem conexão"}</span></div>
          <button onClick={() => setShowSettings((v) => !v)} className="flex h-9 w-9 items-center justify-center rounded-xl text-white/45 transition hover:bg-white/[0.07] hover:text-white" aria-label="Configurações"><Settings2 size={17}/></button>
          <button className="hidden h-9 items-center gap-2 rounded-xl border border-white/10 px-3 text-[11px] text-white/55 transition hover:bg-white/[0.05] md:flex"><MoreHorizontal size={15}/> Menu</button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[228px_minmax(0,1fr)_286px]">
        <aside className="hidden min-h-0 flex-col border-r border-white/[0.07] bg-[#0e0f13] md:flex">
          <div className="p-4">
            <div className="mb-3 flex items-center justify-between px-1"><span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">Workspace</span><button className="rounded-md p-1 text-white/30 hover:bg-white/5 hover:text-white/70"><Plus size={14}/></button></div>
            <div className="flex items-center gap-2.5 rounded-xl border border-violet-300/10 bg-violet-400/[0.07] px-3 py-3"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-300/10 text-violet-200"><FolderTree size={16}/></div><div className="min-w-0"><div className="truncate text-xs font-medium text-white/85">Projeto conectado</div><div className="mt-0.5 text-[10px] text-white/35">Rustudio MCP</div></div><ChevronRight size={14} className="ml-auto text-white/25"/></div>
          </div>
          <div className="mx-4 border-t border-white/[0.06]"/>
          <div className="p-4">
            <div className="mb-3 px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">Ferramentas</div>
            <div className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-white/65"><Wrench size={14} className="text-white/35"/> Descobertas <span className="ml-auto rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] tabular-nums text-white/45">{tools.length}</span></div>
            <div className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-white/40"><FolderTree size={14} className="text-white/25"/> Explorer <span className="ml-auto text-[9px] text-white/25">via MCP</span></div>
            <div className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-white/40"><Code2 size={14} className="text-white/25"/> Scripts <span className="ml-auto text-[9px] text-white/25">via MCP</span></div>
          </div>
          <div className="mt-auto border-t border-white/[0.06] p-4">
            <div className="rounded-xl bg-white/[0.025] p-3"><div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-white/65"><ShieldCheck size={14} className="text-emerald-300/70"/> Execução segura</div><p className="text-[10px] leading-relaxed text-white/35">A IA só consegue executar ações expostas pelo servidor MCP conectado.</p></div>
            <div className="mt-4 flex items-center gap-2 px-1 text-[10px] text-white/25"><Command size={12}/> Faruvo Studio <span className="ml-auto">0.1.0</span></div>
          </div>
        </aside>

        <section className="relative flex min-h-0 min-w-0 flex-col bg-[radial-gradient(ellipse_at_50%_0%,rgba(124,93,220,0.07),transparent_45%)]">
          <div className="flex h-12 shrink-0 items-center border-b border-white/[0.06] px-5">
            <div className="flex items-center gap-2 text-[11px] text-white/35"><span>Workspace</span><ChevronRight size={12}/><span className="text-white/75">AI Assistant</span></div>
            <div className="ml-auto flex items-center gap-1.5 text-[10px] text-white/30"><Cpu size={12}/><span>OpenRouter</span></div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {!messages.length ? (
              <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-5 pb-10 pt-12">
                <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/15 bg-violet-400/[0.08] text-violet-200 shadow-[0_0_40px_rgba(139,92,246,0.08)]"><Sparkles size={22}/></div>
                <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-violet-200/65">Faruvo AI · Studio Agent</div>
                <h1 className="mt-3 text-[clamp(27px,4vw,38px)] font-semibold leading-[1.13] tracking-[-0.045em] text-white">Vamos tirar sua ideia<br className="hidden sm:block"/> do papel.</h1>
                <p className="mt-4 max-w-[470px] text-[13px] leading-6 text-white/42">Descreva o que você quer construir. O Faruvo entende a tarefa, usa as ferramentas do Rustudio e acompanha a execução no Roblox Studio.</p>
                <div className="mt-9 grid gap-2 sm:grid-cols-2">
                  {[
                    ["Criar um sistema", "Monte um sistema de inventário com UI e lógica."],
                    ["Analisar o projeto", "Analise a estrutura atual do meu jogo."],
                    ["Corrigir um script", "Encontre e corrija erros nos scripts do projeto."],
                    ["Construir uma interface", "Crie uma HUD moderna para meu jogo."],
                  ].map(([title, body]) => <button key={title} onClick={() => setPrompt(body)} className="group rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 text-left transition hover:border-violet-300/20 hover:bg-violet-300/[0.045]"><div className="text-[12px] font-medium text-white/75 transition group-hover:text-white">{title}</div><div className="mt-1.5 text-[11px] leading-relaxed text-white/35">{body}</div></button>)}
                </div>
                {!connected && <div className="mt-6 flex items-center gap-2 rounded-xl border border-amber-200/10 bg-amber-200/[0.035] px-3.5 py-3 text-[11px] text-amber-100/55"><Circle size={13}/> Conecte o Rustudio no painel à direita para começar.</div>}
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-6 px-5 py-8">
                {messages.map((message, index) => <div key={index} className={`flex gap-3 ${message.role === "user" ? "flex-row-reverse" : ""}`}>
                  <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${message.role === "assistant" ? "bg-violet-300/10 text-violet-200" : "bg-white/10 text-white/65"}`}>{message.role === "assistant" ? <Sparkles size={14}/> : <MessageSquare size={13}/>}</div>
                  <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3.5 text-[13px] leading-6 ${message.role === "user" ? "bg-[#292432] text-white/90" : "border border-white/[0.06] bg-white/[0.035] text-white/75"}`}>{message.content}</div>
                </div>)}
                {busy && <div className="flex items-center gap-3 text-[11px] text-white/40"><div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-300/10 text-violet-200"><Sparkles size={14}/></div><LoaderCircle size={13} className="animate-spin"/>{activity}</div>}
                <div aria-live="polite"/>
              </div>
            )}
          </div>
          {error && <div className="mx-auto mb-2 w-[calc(100%-2rem)] max-w-[720px] rounded-xl border border-red-400/15 bg-red-400/[0.07] px-3.5 py-2.5 text-[11px] text-red-200/85"><div className="flex items-start gap-2"><X size={14} className="mt-0.5 shrink-0"/>{error}</div></div>}
          <div className="shrink-0 px-4 pb-4 pt-2 md:px-6">
            <form onSubmit={submit} className="mx-auto max-w-[760px]">
              <div className="rounded-2xl border border-white/[0.11] bg-[#15161c] p-2 shadow-[0_12px_50px_rgba(0,0,0,0.22)] transition focus-within:border-violet-300/25">
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder={connected ? "Peça ao Faruvo para criar, editar ou analisar seu jogo…" : "Conecte o Rustudio para enviar uma tarefa…"} disabled={!connected || busy} rows={2} className="max-h-40 min-h-[54px] w-full resize-y bg-transparent px-3 py-2 text-[13px] leading-6 text-white outline-none placeholder:text-white/25 disabled:opacity-45"/>
                <div className="flex items-center justify-between px-1 pb-0.5"><div className="flex items-center gap-1.5 pl-2 text-[10px] text-white/25"><Sparkles size={12}/> A IA pode executar ações no Studio</div><button type="submit" disabled={!connected || busy || !prompt.trim()} className="flex h-9 items-center gap-2 rounded-xl bg-[#e9e5f2] px-3.5 text-[11px] font-semibold text-[#17131e] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-25">{busy ? <LoaderCircle size={14} className="animate-spin"/> : <Send size={13}/>} Enviar</button></div>
              </div>
              <div className="mt-2 text-center text-[9px] text-white/20">Faruvo pode cometer erros. Revise as alterações feitas no seu projeto.</div>
            </form>
          </div>
        </section>

        <aside className="hidden min-h-0 flex-col border-l border-white/[0.07] bg-[#0e0f13] xl:flex">
          <div className="flex h-12 shrink-0 items-center border-b border-white/[0.06] px-4"><span className="text-[11px] font-semibold text-white/70">Painel do projeto</span><button onClick={() => setShowSettings((v) => !v)} className="ml-auto rounded-md p-1.5 text-white/35 hover:bg-white/5 hover:text-white"><Settings2 size={14}/></button></div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/30">Conexão MCP</span><span className={`rounded-md px-2 py-1 text-[9px] ${connected ? "bg-emerald-300/10 text-emerald-200/80" : "bg-white/[0.05] text-white/35"}`}>{connected ? "CONECTADO" : "OFFLINE"}</span></div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5">
              <div className="flex items-center gap-2.5"><div className={`flex h-9 w-9 items-center justify-center rounded-xl ${connected ? "bg-emerald-300/10 text-emerald-200" : "bg-white/[0.06] text-white/45"}`}>{connected ? <CheckCircle2 size={17}/> : <Plug size={17}/>}</div><div className="min-w-0"><div className="text-[12px] font-medium text-white/80">Rustudio Web</div><div className="mt-0.5 truncate text-[10px] text-white/35">{connected ? "Sessão MCP ativa" : "Servidor não conectado"}</div></div></div>
              <div className="mt-3 rounded-lg bg-black/20 px-2.5 py-2"><div className="text-[9px] uppercase tracking-wider text-white/25">Endpoint</div><div className="mt-1 break-all font-mono text-[10px] leading-4 text-white/45">{url || "Nenhuma URL definida"}</div></div>
              <button onClick={() => setShowSettings((v) => !v)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.09] py-2 text-[10px] font-medium text-white/65 transition hover:bg-white/[0.05]"><Settings2 size={13}/> Configurar conexão</button>
              {connected ? <button onClick={disconnect} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg py-2 text-[10px] text-white/35 transition hover:bg-red-300/[0.06] hover:text-red-200"><Unplug size={13}/> Desconectar</button> : null}
            </div>

            <div className="mb-3 mt-7 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-white/30">Ferramentas MCP</span><span className="text-[10px] tabular-nums text-white/35">{tools.length}</span></div>
            {tools.length ? <div className="space-y-1.5">{tools.map((tool) => <div key={tool.name} className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2"><div className="flex items-center gap-2"><Wrench size={11} className="shrink-0 text-violet-200/60"/><span className="min-w-0 break-all font-mono text-[10px] text-white/65">{tool.name}</span></div>{tool.description && <p className="mt-1.5 line-clamp-2 pl-5 text-[9px] leading-relaxed text-white/30">{tool.description}</p>}</div>)}</div> : <div className="rounded-xl border border-dashed border-white/[0.09] px-3 py-5 text-center"><Wrench size={17} className="mx-auto text-white/20"/><p className="mt-2 text-[10px] text-white/35">As ferramentas aparecerão aqui quando a conexão for estabelecida.</p></div>}
            <div className="mb-3 mt-7 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/30">Atividade</div>
            <div className="flex items-start gap-2 rounded-lg bg-white/[0.025] p-2.5"><span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${busy ? "animate-pulse bg-violet-300" : connected ? "bg-emerald-300/70" : "bg-white/20"}`}/><div><div className="text-[10px] text-white/60">{activity}</div><div className="mt-1 text-[9px] text-white/25">Status da sessão atual</div></div></div>
          </div>
          <div className="border-t border-white/[0.06] px-4 py-3 text-[9px] leading-relaxed text-white/25"><div className="flex items-center gap-1.5"><ShieldCheck size={11}/> Sua sessão é controlada pelo navegador.</div></div>
        </aside>
      </div>

      {showSettings && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
        <div className="w-full max-w-[440px] rounded-2xl border border-white/10 bg-[#15161c] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
          <div className="mb-5 flex items-center justify-between"><div><div className="text-sm font-semibold">Conexão com Rustudio</div><div className="mt-1 text-[11px] text-white/35">Configure o endpoint MCP e a autenticação.</div></div><button onClick={() => setShowSettings(false)} className="rounded-lg p-2 text-white/40 hover:bg-white/5 hover:text-white"><X size={16}/></button></div>
          <label className="mb-1.5 block text-[10px] font-medium text-white/50">URL do servidor MCP</label>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://servidor/mcp" className="mb-4 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-3 font-mono text-[11px] text-white/80 outline-none focus:border-violet-300/30"/>
          <label className="mb-1.5 block text-[10px] font-medium text-white/50">Token de autenticação</label>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Cole seu token Bearer aqui" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-[11px] text-white/80 outline-none focus:border-violet-300/30"/>
          <p className="mt-2 text-[10px] leading-relaxed text-white/30">O token fica no estado desta página e é enviado pelo navegador ao endpoint MCP. Não compartilhe esse segredo.</p>
          {error && <p className="mt-3 text-[10px] text-red-200/80">{error}</p>}
          <div className="mt-5 flex gap-2"><button onClick={() => setShowSettings(false)} className="flex-1 rounded-xl border border-white/10 py-2.5 text-[11px] text-white/55 hover:bg-white/5">Fechar</button><button onClick={async () => { setShowSettings(false); if (!connected) await connect(); }} disabled={connecting || !url.trim()} className="flex-1 rounded-xl bg-[#e9e5f2] py-2.5 text-[11px] font-semibold text-[#17131e] hover:bg-white disabled:opacity-40">{connecting ? "Conectando…" : connected ? "Salvar alterações" : "Conectar"}</button></div>
        </div>
      </div>}
    </main>
  );
}
