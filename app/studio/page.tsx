"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { signIn, useSession } from "next-auth/react";
import { ArrowLeft, CheckCircle2, ChevronRight, Code2, Cpu, FolderTree, LoaderCircle, MessageSquare, Menu, Plus, Plug, Send, Settings2, ShieldCheck, Sparkles, Unplug, Wrench, X } from "lucide-react";
import Link from "next/link";
import { CodeResult } from "@/components/code-result";
import { MarkdownContent } from "@/components/markdown-content";
import { MODEL_CATALOG } from "@/lib/ai/model-catalog";

type McpTool = { name: string; description?: string; inputSchema?: Record<string, unknown> };
type ChatItem = { role: "user" | "assistant"; content: string };
type SavedStudioConversation = { id: string; title: string; messages: ChatItem[]; updatedAt: number };
type StreamToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const jsonRpc = async (token: string, method: string, params: unknown, sessionId?: string) => {
  const response = await fetch("/api/studio-mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
    },
    body: JSON.stringify({ token, sessionId, method, params }),
  });
  if (!response.ok) throw new Error(`O servidor MCP respondeu HTTP ${response.status}. Verifique a autenticação e tente novamente.`);
  const nextSession = response.headers.get("X-Mcp-Session-Id") || sessionId;
  const type = response.headers.get("content-type") || "";
  const raw = await response.text();
  let payload: Record<string, unknown>;
  if (type.includes("text/event-stream") || raw.startsWith("event:") || raw.startsWith("data:")) {
    const data = raw.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).filter(Boolean);
    payload = data.length ? JSON.parse(data[data.length - 1]) : {};
  } else payload = raw ? JSON.parse(raw) : {};
  if (payload.error) {
    const rpcError = payload.error as { message?: unknown };
    throw new Error(typeof rpcError.message === "string" ? rpcError.message : "Erro MCP.");
  }
  return { result: payload.result, sessionId: nextSession };
};

export default function FaruvoStudioPage() {
  const { data: session, status: sessionStatus } = useSession();
  const accountEmail = session?.user?.email?.toLowerCase() || "";
  const [token, setToken] = useState("");
  const [sessionId, setSessionId] = useState<string>();
  const [tools, setTools] = useState<McpTool[]>([]);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [chatHistory, setChatHistory] = useState<SavedStudioConversation[]>([]);
  const [activeChatId, setActiveChatId] = useState("");
  const [loadedAccountEmail, setLoadedAccountEmail] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activity, setActivity] = useState("Aguardando conexão");
  const [error, setError] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [openRouterModels, setOpenRouterModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(MODEL_CATALOG.defaultModel);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");

  useEffect(() => {
    if (sessionStatus !== "authenticated" || !accountEmail) return;
    try {
      const key = `faruvo:studio-chats:v1:${encodeURIComponent(accountEmail)}`;
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      const chats: SavedStudioConversation[] = Array.isArray(saved)
        ? saved.filter((chat) => chat && typeof chat.id === "string" && Array.isArray(chat.messages))
        : [];
      const lastId = localStorage.getItem(key + ":active");
      const active = chats.find((chat) => chat.id === lastId) || chats.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0];
      setChatHistory(chats);
      if (active) {
        setActiveChatId(active.id);
        setMessages(active.messages);
      } else {
        setActiveChatId(crypto.randomUUID());
        setMessages([]);
      }
    } catch {
      setChatHistory([]);
      setMessages([]);
      setActiveChatId(crypto.randomUUID());
    } finally {
      setLoadedAccountEmail(accountEmail);
    }
  }, [accountEmail, sessionStatus]);

  useEffect(() => {
    if (!accountEmail || loadedAccountEmail !== accountEmail || !activeChatId || messages.length === 0) return;
    const firstUser = messages.find((message) => message.role === "user");
    const title = firstUser?.content.trim().slice(0, 72) || "Nova conversa";
    setChatHistory((current) => {
      const existing = current.find((chat) => chat.id === activeChatId);
      const next = { id: activeChatId, title: existing?.title || title, messages, updatedAt: Date.now() };
      return existing ? current.map((chat) => chat.id === activeChatId ? next : chat) : [next, ...current];
    });
  }, [messages, activeChatId, accountEmail, loadedAccountEmail]);

  useEffect(() => {
    if (!accountEmail || loadedAccountEmail !== accountEmail || !activeChatId) return;
    try {
      const key = `faruvo:studio-chats:v1:${encodeURIComponent(accountEmail)}`;
      localStorage.setItem(key, JSON.stringify(chatHistory));
      localStorage.setItem(key + ":active", activeChatId);
    } catch {
      setError("Não foi possível salvar o histórico do Studio neste navegador.");
    }
  }, [chatHistory, activeChatId, accountEmail, loadedAccountEmail]);

  function openStudioConversation(chat: SavedStudioConversation) {
    if (busy) return;
    setActiveChatId(chat.id);
    setMessages(chat.messages);
    setError("");
    setActivity("Conversa recuperada");
    setHistoryOpen(false);
  }

  function startStudioConversation() {
    if (busy) return;
    setActiveChatId(crypto.randomUUID());
    setMessages([]);
    setPrompt("");
    setError("");
    setActivity("Nova conversa");
    setHistoryOpen(false);
  }

  useEffect(() => {
    if (sessionStatus !== "authenticated" || !accountEmail) return;
    let active = true;
    setModelsLoading(true);
    fetch("/api/models", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as { apinexModels?: string[]; openrouterModels?: string[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Não foi possível carregar os catálogos de modelos.");
        const apinex = Array.isArray(payload.apinexModels) ? payload.apinexModels : [];
        const openrouter = Array.isArray(payload.openrouterModels) ? payload.openrouterModels : [];
        if (apinex.length === 0 && openrouter.length === 0) throw new Error("APInex e OpenRouter não retornaram modelos disponíveis.");
        if (!active) return;
        setAvailableModels(apinex);
        setOpenRouterModels(openrouter);
        setSelectedModel((current) => apinex.includes(current) || openrouter.includes(current)
          ? current
          : apinex[0] || openrouter[0] || "");
        setModelsError("");
      })
      .catch((caught) => { if (active) setModelsError(caught instanceof Error ? caught.message : "Falha ao carregar os catálogos de modelos."); })
      .finally(() => { if (active) setModelsLoading(false); });
    return () => { active = false; };
  }, [sessionStatus, accountEmail]);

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
      const init = await jsonRpc(token.trim(), "initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "Faruvo Studio", version: "0.1.0" },
      });
      const sid = init.sessionId;
      setSessionId(sid);
      await jsonRpc(token.trim(), "notifications/initialized", {}, sid);
      const listed = await jsonRpc(token.trim(), "tools/list", {}, sid);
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
    const result = await jsonRpc(token.trim(), "tools/call", { name, arguments: args }, sessionId);
    return result.result;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = prompt.trim();
    if (!text || busy) return;
    if (!connected) { setError("Conecte ao MCP do Rustudio antes de enviar tarefas."); return; }
    if (!selectedModel) { setError("Selecione um modelo disponível."); return; }

    setPrompt("");
    setError("");
    setBusy(true);
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setActivity("Faruvo está pensando…");

    try {
      const history: Record<string, unknown>[] = next.map((message) => ({ role: message.role, content: message.content }));
      let completeText = "";

      for (let step = 0; step < 12; step++) {
        const response = await fetch("/api/studio-agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history, tools: toolSpecs, selectedModel }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({})) as { error?: string };
          throw new Error(payload.error || "Falha ao consultar a APINex.");
        }
        if (!response.body) throw new Error("A APINex não retornou um fluxo de resposta.");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let cycleText = "";
        const calls = new Map<number, StreamToolCall>();

        const processFrame = (frame: string) => {
          const dataLine = frame.split(/\r?\n/).find((line) => line.startsWith("data:"));
          if (!dataLine) return;
          const raw = dataLine.slice(5).trim();
          if (!raw || raw === "[DONE]") return;
          let payload: { choices?: Array<{ delta?: { content?: string | null; tool_calls?: Array<{ index?: number; id?: string; type?: "function"; function?: { name?: string; arguments?: string } }> } }> };
          try { payload = JSON.parse(raw); } catch { return; }
          const delta = payload.choices?.[0]?.delta;
          if (!delta) return;
          if (typeof delta.content === "string" && delta.content) {
            cycleText += delta.content;
            const visible = completeText + cycleText;
            setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: visible } : message));
          }
          for (const part of delta.tool_calls || []) {
            const index = part.index ?? 0;
            const current = calls.get(index) || { id: "", type: "function" as const, function: { name: "", arguments: "" } };
            if (part.id) current.id += part.id;
            if (part.function?.name) current.function.name += part.function.name;
            if (part.function?.arguments) current.function.arguments += part.function.arguments;
            calls.set(index, current);
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";
          for (const frame of frames) processFrame(frame);
        }
        buffer += decoder.decode();
        if (buffer.trim()) processFrame(buffer);

        const toolCalls = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, call]) => call);
        completeText += cycleText;
        if (!toolCalls.length) break;

        history.push({ role: "assistant", content: cycleText || null, tool_calls: toolCalls });
        for (const call of toolCalls) {
          const original = tools.find((tool) => tool.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) === call.function.name);
          if (!original) throw new Error("O modelo tentou chamar uma ferramenta MCP desconhecida.");
          setActivity("Executando " + original.name + "…");
          let args: unknown;
          try { args = JSON.parse(call.function.arguments || "{}"); }
          catch { throw new Error("A APINex gerou argumentos inválidos para " + original.name + "."); }
          try {
            const result = await invokeTool(original.name, args);
            history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result).slice(0, 18000) });
          } catch (toolError) {
            const reason = toolError instanceof Error ? toolError.message : "Falha ao executar ferramenta.";
            history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: reason }) });
          }
        }
        setActivity("Analisando o resultado das ferramentas…");
        if (step === 11) throw new Error("A execução atingiu o limite de 12 etapas. Envie uma nova mensagem para continuar.");
      }

      if (!completeText.trim()) throw new Error("A APINex terminou sem retornar texto. Tente novamente ou escolha outro modelo.");
      setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, content: completeText } : message));
      setActivity("Resposta concluída");
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : "Erro durante a execução.";
      setError(reason);
      setActivity("Execução interrompida");
      setMessages((current) => current.map((message, index) => index === current.length - 1 && !message.content ? { ...message, content: "Não consegui concluir esta solicitação." } : message));
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    setConnected(false); setSessionId(undefined); setTools([]);
    setActivity("Desconectado");
  }

  if (sessionStatus === "loading") return <main className="grid min-h-[100dvh] place-items-center bg-[#101311] text-[#aab8ad]"><p className="text-sm">Verificando sua sessão…</p></main>;
  if (sessionStatus !== "authenticated" || !accountEmail) return <main className="grid min-h-[100dvh] place-items-center bg-[#101311] px-5 text-[#e8eee9]"><section className="w-full max-w-md rounded-2xl border border-white/[0.09] bg-[#171e19] p-7 text-center shadow-2xl"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[#a5c5ad]/20 bg-[#a5c5ad]/10 text-[#b8d7c0]"><ShieldCheck size={22}/></div><h1 className="mt-5 text-xl font-semibold">Faruvo Studio protegido</h1><p className="mt-2 text-sm leading-6 text-[#9aa79e]">Entre na sua conta para acessar o workspace, conectar o Rustudio e consultar as ferramentas MCP.</p><button type="button" onClick={() => void signIn("google")} className="mt-6 w-full rounded-xl bg-[#c5ddca] px-4 py-3 text-sm font-semibold text-[#18231b] transition hover:bg-[#d7eadb]">Entrar com Google</button><Link href="/" className="mt-4 inline-block text-xs text-[#9aa79e] hover:text-white">Voltar ao Faruvo</Link></section></main>;

  return (
    <main className="flex h-[100dvh] min-h-[600px] flex-col overflow-hidden bg-[#101311] text-[#e8eee9] selection:bg-[#a7c9b0]/25">
      <header className="relative z-30 flex h-[68px] shrink-0 items-center border-b border-white/[0.075] bg-[#151a16] px-4 md:px-6">
        <Link href="/" className="mr-3 grid h-9 w-9 place-items-center rounded-lg text-[#91a096] transition hover:bg-white/[0.06] hover:text-white" aria-label="Voltar"><ArrowLeft size={17}/></Link>
        <div className="grid h-9 w-9 place-items-center rounded-[11px] border border-[#9cbea5]/20 bg-[#9cbea5]/10 text-[#b9d7c0]"><Code2 size={18}/></div>
        <div className="ml-3 min-w-0">
          <div className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.025em] text-[#edf3ee]">Faruvo <span className="font-normal text-[#829087]">Studio</span></div>
          <div className="mt-0.5 text-[10px] tracking-[0.11em] text-[#718076]">ROBLOX WORKSPACE</div>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <button onClick={() => setHistoryOpen((open) => !open)} className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 text-[11px] font-medium text-[#b8c3bb] transition hover:bg-white/[0.06] md:hidden"><Menu size={14}/> Histórico</button>
          <div className="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-black/15 px-3 py-2 sm:flex">
            <span className={"h-1.5 w-1.5 rounded-full " + (connected ? "bg-[#8ec99b] shadow-[0_0_9px_#8ec99b]" : "bg-[#78837b]")}/>
            <span className="text-[11px] text-[#a7b2aa]">{connected ? "Rustudio conectado" : "Aguardando conexão"}</span>
          </div>
          <button onClick={() => setShowSettings(true)} className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 text-[11px] font-medium text-[#b8c3bb] transition hover:border-[#a5c5ad]/30 hover:bg-[#a5c5ad]/[0.07] hover:text-white">
            <Settings2 size={14}/> <span className="hidden sm:inline">Conexão</span>
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[232px_minmax(0,1fr)_292px]">
        <aside className={(historyOpen ? "fixed inset-y-[68px] left-0 z-40 flex w-[280px] shadow-2xl" : "hidden") + " min-h-0 flex-col border-r border-white/[0.07] bg-[#141915] md:static md:z-auto md:flex md:w-auto md:shadow-none"}>
          <div className="px-4 pb-3 pt-5">
            <div className="mb-3 px-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#738077]">Workspace</div>
            <div className="flex items-center gap-3 rounded-xl border border-[#a5c5ad]/20 bg-[#a5c5ad]/[0.075] px-3 py-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#a5c5ad]/10 text-[#b8d7c0]"><FolderTree size={16}/></div>
              <div className="min-w-0"><div className="truncate text-[12px] font-semibold text-[#e0e9e2]">Projeto Rustudio</div><div className="mt-1 text-[10px] text-[#87968b]">{connected ? "Sessão ativa" : "Não conectado"}</div></div>
              <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#839087]"/>
            </div>
          </div>

          <div className="mx-4 my-3 border-t border-white/[0.07]"/>
          <div className="px-4">
            <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#738077]">Ferramentas</div>
            <div className="flex items-center gap-3 rounded-lg bg-white/[0.055] px-3 py-2.5 text-[12px] text-[#e1e9e2]"><Sparkles size={15} className="text-[#b4d4bc]"/> AI Assistant</div>
            <div className="mt-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] text-[#9aa69d]"><Wrench size={15} className="text-[#829187]"/> Ferramentas MCP <span className="ml-auto rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] tabular-nums text-[#aab6ad]">{tools.length}</span></div>
          </div>
          <div className="mx-4 my-4 border-t border-white/[0.07]"/>
          <div className="px-3">
            <div className="mb-2 flex items-center justify-between px-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#738077]">Conversas recentes</div>
              <button onClick={startStudioConversation} title="Nova conversa" className="grid h-7 w-7 place-items-center rounded-lg text-[#9eafa2] transition hover:bg-white/[0.07] hover:text-white"><Plus size={15}/></button>
            </div>
            <div className="max-h-[38vh] space-y-1 overflow-y-auto">
              {chatHistory.length ? chatHistory.slice().sort((a,b) => b.updatedAt-a.updatedAt).map((chat) => (
                <button key={chat.id} onClick={() => openStudioConversation(chat)} className={"flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[11px] transition " + (chat.id === activeChatId ? "border border-[#a5c5ad]/15 bg-[#a5c5ad]/[0.09] text-[#e3ece5]" : "text-[#9aa69d] hover:bg-white/[0.05] hover:text-white")}>
                  <MessageSquare size={13} className="shrink-0 opacity-70"/>
                  <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                </button>
              )) : <p className="px-3 py-2 text-[10px] leading-relaxed text-[#6f7d73]">Suas conversas do Studio aparecerão aqui automaticamente.</p>}
            </div>
          </div>

          <div className="mt-auto border-t border-white/[0.07] p-4">
            <div className="rounded-xl border border-white/[0.07] bg-[#1a211c] p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#c7d3ca]"><ShieldCheck size={14} className="text-[#9fc5a8]"/> Controle de execução</div>
              <p className="mt-2 text-[10px] leading-[1.65] text-[#89968d]">O agente só pode executar ações disponibilizadas pelas ferramentas do servidor MCP.</p>
            </div>
            <div className="mt-4 flex items-center justify-between px-1 text-[10px] text-[#657269]"><span>Faruvo Studio</span><span>v0.1.0</span></div>
          </div>
        </aside>

        <section className="relative flex min-h-0 min-w-0 flex-col bg-[#101511]">
          <div className="flex h-[52px] shrink-0 items-center border-b border-white/[0.065] px-5 md:px-7">
            <div className="flex items-center gap-2 text-[11px] text-[#718077]"><span>Workspace</span><ChevronRight size={12}/><span className="text-[#c4cec7]">AI Assistant</span></div>
            <div className="ml-auto flex items-center gap-2"><Cpu size={13} className="text-[#829087]"/>
              {availableModels.length > 0 || openRouterModels.length > 0 ? (
                <select value={selectedModel} onChange={(event) => setSelectedModel(event.target.value)} disabled={modelsLoading || busy} aria-label="Modelo de IA" className="max-w-[190px] rounded-lg border border-white/[0.09] bg-[#19211b] px-2.5 py-2 text-[10px] text-[#cbd5cd] outline-none focus:border-[#a5c5ad]/40 disabled:opacity-50">
                  {availableModels.length > 0 && <optgroup label={MODEL_CATALOG.providers.apinex.label + " · Ativos"}>{availableModels.map((model) => <option key={model} value={model}>{model}</option>)}</optgroup>}
                  {openRouterModels.length > 0 && <optgroup label={MODEL_CATALOG.providers.openrouter.label + " · Ativos"}>{openRouterModels.map((model) => <option key={model} value={model}>{model}</option>)}</optgroup>}
                  <optgroup label="Em desenvolvimento"><option value={MODEL_CATALOG.upcoming.id} disabled>{MODEL_CATALOG.upcoming.name} · {MODEL_CATALOG.upcoming.status}</option></optgroup>
                </select>
              ) : <span className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-[10px] text-[#89968d]">{modelsLoading ? "Carregando catálogo…" : "Catálogo temporariamente indisponível"}</span>}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {!messages.length ? (
              <div className="mx-auto flex w-full max-w-[790px] flex-1 flex-col justify-center px-5 pb-9 pt-10 md:px-9">
                <div className="mb-7 flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-[14px] border border-[#a5c5ad]/20 bg-[#a5c5ad]/[0.09] text-[#b8d7c0]"><Sparkles size={20}/></div>
                  <div><div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9fbea7]">Faruvo AI</div><div className="mt-1 text-[11px] text-[#78877d]">Seu parceiro de desenvolvimento no Roblox Studio</div></div>
                </div>
                <h1 className="max-w-[620px] text-[clamp(32px,4.5vw,49px)] font-semibold leading-[1.08] tracking-[-0.055em] text-[#edf3ee]">O que vamos <span className="text-[#a8c8b0]">construir</span> hoje?</h1>
                <p className="mt-4 max-w-[550px] text-[13px] leading-[1.8] text-[#96a39a]">Descreva uma tarefa em linguagem natural. O Faruvo pode consultar as ferramentas do Rustudio e trabalhar no seu projeto, conforme as permissões disponíveis.</p>

                <div className="mt-9">
                  <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#718077]">Comece por aqui</div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {[
                      ["Criar módulo Luau", "Crie um ModuleScript de inventário com tipagem e validação no servidor.", "PackagePlus"],
                      ["Analisar scripts", "Inspecione a arquitetura do projeto Roblox e explique Scripts e ModuleScripts.", "Network"],
                      ["Depurar RemoteEvents", "Investigue um bug de RemoteEvent e proponha uma correção segura no servidor.", "Bug"],
                      ["Montar uma HUD", "Crie uma HUD com ScreenGui, componentes reutilizáveis e scripts Luau.", "PanelsTopLeft"],
                    ].map(([title, body]) => <button key={title} onClick={() => setPrompt(body)} className="group flex min-h-[86px] items-start gap-3 rounded-xl border border-white/[0.075] bg-[#171e19] p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[#a5c5ad]/30 hover:bg-[#1b261e]">
                      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.035] text-[#a8c8b0]"><Sparkles size={14}/></span>
                      <span className="min-w-0"><span className="block text-[12px] font-semibold text-[#dce6de] group-hover:text-white">{title}</span><span className="mt-1.5 block text-[11px] leading-[1.6] text-[#87958b]">{body}</span></span>
                      <ChevronRight size={14} className="ml-auto mt-1 shrink-0 text-[#66746a] transition group-hover:translate-x-0.5 group-hover:text-[#b6d2bd]"/>
                    </button>)}
                  </div>
                </div>
                {!connected && <button onClick={() => setShowSettings(true)} className="mt-6 flex w-full items-center gap-3 rounded-xl border border-[#b5a16d]/20 bg-[#b5a16d]/[0.055] px-4 py-3.5 text-left transition hover:border-[#b5a16d]/35 hover:bg-[#b5a16d]/[0.09]">
                  <Plug size={16} className="shrink-0 text-[#c9b783]"/>
                  <span className="min-w-0 flex-1"><span className="block text-[11px] font-semibold text-[#e2d4ad]">Conecte o Rustudio para começar</span><span className="mt-1 block text-[10px] text-[#a99d7e]">Configure o endpoint MCP e seu token de acesso.</span></span>
                  <ChevronRight size={15} className="text-[#b9a879]"/>
                </button>}
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-[820px] flex-1 flex-col gap-7 px-5 py-8 md:px-9">
                {messages.map((message, index) => <div key={index} className={"flex gap-3.5 " + (message.role === "user" ? "flex-row-reverse" : "")}>
                  <div className={"mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl " + (message.role === "assistant" ? "border border-[#a5c5ad]/20 bg-[#a5c5ad]/10 text-[#b8d7c0]" : "border border-white/[0.08] bg-white/[0.055] text-[#c1cbc3]")}>{message.role === "assistant" ? <Sparkles size={15}/> : <MessageSquare size={14}/>}</div>
                  <div className={"max-w-[88%] rounded-2xl px-4 py-3.5 text-[13px] leading-[1.75] " + (message.role === "user" ? "border border-[#a5c5ad]/15 bg-[#243329] text-[#e8f0e9]" : "border border-white/[0.07] bg-[#171e19] text-[#cbd5cd]")}>
                    <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#829187]">{message.role === "assistant" ? "Faruvo" : "Você"}</div>
                    <div className="studio-message-content">{message.role === "assistant" ? <CodeResult content={message.content} /> : <MarkdownContent content={message.content} />}</div>
                  </div>
                </div>)}
                {busy && <div className="flex items-center gap-3 text-[11px] text-[#a3b1a7]"><div className="grid h-8 w-8 place-items-center rounded-xl border border-[#a5c5ad]/20 bg-[#a5c5ad]/10 text-[#b8d7c0]"><Sparkles size={15}/></div><LoaderCircle size={14} className="animate-spin text-[#a8c8b0]"/>{activity}</div>}
                <div aria-live="polite"/>
              </div>
            )}
          </div>

          {error && <div className="mx-auto mb-2 w-[calc(100%-2rem)] max-w-[790px] rounded-xl border border-[#b96c62]/25 bg-[#b96c62]/[0.08] px-4 py-3 text-[11px] leading-relaxed text-[#e3aaa2]"><div className="flex items-start gap-2"><X size={14} className="mt-0.5 shrink-0"/>{error}</div></div>}{modelsError && <div className="mx-auto mb-2 w-[calc(100%-2rem)] max-w-[790px] rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-[11px] leading-relaxed text-[#9aa79e]">O catálogo de modelos está temporariamente indisponível. Tente novamente mais tarde.</div>}
          <div className="shrink-0 border-t border-white/[0.055] bg-[#131a15]/90 px-4 pb-4 pt-4 md:px-7">
            <form onSubmit={submit} className="mx-auto max-w-[790px]">
              <div className="rounded-2xl border border-white/[0.11] bg-[#1a211c] p-2 shadow-[0_12px_42px_rgba(0,0,0,0.2)] transition focus-within:border-[#a5c5ad]/35 focus-within:shadow-[0_0_0_3px_rgba(165,197,173,0.06)]">
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder={connected ? "Descreva o que você quer fazer no Roblox Studio…" : "Conecte o Rustudio para enviar uma tarefa…"} disabled={!connected || busy} rows={2} className="max-h-40 min-h-[58px] w-full resize-y bg-transparent px-3 py-2 text-[13px] leading-6 text-[#edf3ee] outline-none placeholder:text-[#65736a] disabled:opacity-45"/>
                <div className="flex items-center justify-between gap-3 px-1 pb-0.5">
                  <div className="flex min-w-0 items-center gap-2 pl-2 text-[10px] text-[#77857b]"><Sparkles size={12} className="shrink-0 text-[#9fbea7]"/><span className="truncate">{selectedModel.endsWith(":free") ? "OpenRouter" : "APINex"} · {selectedModel || "Carregando modelo"} · ferramentas MCP</span></div>
                  <button type="submit" disabled={!connected || busy || !prompt.trim() || !selectedModel || modelsLoading} className="flex h-9 shrink-0 items-center gap-2 rounded-xl bg-[#c5ddca] px-4 text-[11px] font-semibold text-[#18231b] transition hover:bg-[#d7eadb] disabled:cursor-not-allowed disabled:opacity-30">{busy ? <LoaderCircle size={14} className="animate-spin"/> : <Send size={13}/>} Enviar</button>
                </div>
              </div>
              <div className="mt-2 text-center text-[9px] text-[#59675e]">Revise as alterações realizadas no projeto antes de publicar.</div>
            </form>
          </div>
        </section>

        <aside className="hidden min-h-0 flex-col border-l border-white/[0.07] bg-[#141915] xl:flex">
          <div className="flex h-[52px] shrink-0 items-center border-b border-white/[0.065] px-4"><span className="text-[11px] font-semibold text-[#d4ded6]">Visão geral</span><button onClick={() => setShowSettings(true)} className="ml-auto grid h-7 w-7 place-items-center rounded-lg text-[#829087] transition hover:bg-white/[0.06] hover:text-white" aria-label="Configurar"><Settings2 size={14}/></button></div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78867d]">Servidor MCP</span><span className={"rounded-md px-2 py-1 text-[9px] font-semibold " + (connected ? "bg-[#8ec99b]/10 text-[#a9d6b2]" : "bg-white/[0.055] text-[#87948b]")}>{connected ? "ONLINE" : "OFFLINE"}</span></div>
            <div className="rounded-xl border border-white/[0.08] bg-[#19211b] p-3.5">
              <div className="flex items-center gap-3">
                <div className={"grid h-9 w-9 shrink-0 place-items-center rounded-xl " + (connected ? "bg-[#8ec99b]/10 text-[#a9d6b2]" : "bg-white/[0.055] text-[#89968d]")}>{connected ? <CheckCircle2 size={17}/> : <Plug size={17}/>}</div>
                <div className="min-w-0"><div className="text-[12px] font-semibold text-[#dce6de]">Rustudio Web</div><div className="mt-1 text-[10px] text-[#829087]">{connected ? "Sessão estabelecida" : "Aguardando autenticação"}</div></div>
              </div>
              <div className="mt-4 border-t border-white/[0.07] pt-3"><div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#718077]">Conexão MCP</div><div className="mt-1.5 text-[10px] leading-[1.65] text-[#a1ada4]">Endpoint gerenciado com segurança pelo servidor Faruvo.</div></div>
              <button onClick={() => setShowSettings(true)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.025] py-2.5 text-[10px] font-semibold text-[#c3cec5] transition hover:border-[#a5c5ad]/30 hover:bg-[#a5c5ad]/[0.06]"><Settings2 size={13}/> Configurar conexão</button>
              {connected && <button onClick={disconnect} className="mt-1.5 flex w-full items-center justify-center gap-2 rounded-lg py-2 text-[10px] text-[#849188] transition hover:bg-[#b96c62]/[0.08] hover:text-[#e1a59d]"><Unplug size={13}/> Desconectar</button>}
            </div>

            <div className="mb-3 mt-7 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78867d]">Ferramentas disponíveis</span><span className="text-[10px] tabular-nums text-[#9eaaa1]">{tools.length}</span></div>
            {tools.length ? <div className="space-y-2">{tools.map((tool) => <div key={tool.name} className="rounded-lg border border-white/[0.065] bg-[#19211b] px-3 py-2.5"><div className="flex items-center gap-2"><Wrench size={12} className="shrink-0 text-[#a5c5ad]"/><span className="min-w-0 break-all font-mono text-[10px] font-medium text-[#c8d3cb]">{tool.name}</span></div>{tool.description && <p className="mt-1.5 pl-5 text-[9px] leading-[1.6] text-[#7f8d83]">{tool.description}</p>}</div>)}</div> : <div className="rounded-xl border border-dashed border-white/[0.1] px-3 py-6 text-center"><Wrench size={17} className="mx-auto text-[#69776e]"/><p className="mt-2 text-[10px] leading-relaxed text-[#7d8b81]">{connected ? "O servidor não anunciou ferramentas." : "As ferramentas aparecerão aqui após a conexão."}</p></div>}

            <div className="mb-3 mt-7 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78867d]">Atividade recente</div>
            <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.065] bg-[#19211b] p-3"><span className={"mt-1 h-1.5 w-1.5 shrink-0 rounded-full " + (busy ? "animate-pulse bg-[#b6d2bd]" : connected ? "bg-[#8ec99b]" : "bg-[#718077]")}/><div className="min-w-0"><div className="text-[10px] font-medium text-[#c0cbc3]">{activity}</div><div className="mt-1 text-[9px] leading-relaxed text-[#77857b]">Estado da sessão atual</div></div></div>
          </div>
          <div className="border-t border-white/[0.065] px-4 py-3 text-[9px] text-[#718077]"><div className="flex items-center gap-2"><ShieldCheck size={12} className="text-[#9fbea7]"/> Token enviado somente durante a conexão autenticada.</div></div>
        </aside>
      </div>

      {showSettings && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070b08]/75 p-4 backdrop-blur-md" onClick={() => setShowSettings(false)}>
        <div className="w-full max-w-[470px] overflow-hidden rounded-2xl border border-white/[0.1] bg-[#171e19] shadow-[0_28px_100px_rgba(0,0,0,0.55)]" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between border-b border-white/[0.07] px-5 py-5">
            <div><div className="text-[15px] font-semibold tracking-[-0.02em] text-[#e8f0e9]">Conectar ao Rustudio</div><div className="mt-1.5 text-[11px] text-[#87958b]">Configure a sessão do servidor MCP.</div></div>
            <button onClick={() => setShowSettings(false)} className="grid h-8 w-8 place-items-center rounded-lg text-[#87958b] transition hover:bg-white/[0.07] hover:text-white" aria-label="Fechar"><X size={16}/></button>
          </div>
          <div className="space-y-4 px-5 py-5">
            <div className="rounded-xl border border-white/[0.08] bg-[#0e140f] px-3.5 py-3"><div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9aa79e]">Endpoint MCP</div><p className="mt-1.5 text-[10px] leading-relaxed text-[#829087]">Definido no backend pela variável RUSTUDIO_MCP_URL. O endereço não é enviado ao navegador.</p></div>
            <div><label className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9aa79e]">Token de acesso</label><input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token Bearer (se não estiver configurado no servidor)" className="w-full rounded-xl border border-white/[0.1] bg-[#0e140f] px-3.5 py-3 text-[11px] text-[#e0e9e2] outline-none transition placeholder:text-[#58665d] focus:border-[#a5c5ad]/45 focus:ring-2 focus:ring-[#a5c5ad]/[0.08]"/></div>
            <div className="flex items-start gap-2 rounded-xl border border-[#a5c5ad]/10 bg-[#a5c5ad]/[0.045] px-3.5 py-3"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-[#a5c5ad]"/><p className="text-[10px] leading-[1.65] text-[#9aa99f]">O token é enviado ao backend autenticado do Faruvo para estabelecer a conexão. Ele não é exibido a visitantes deslogados nem retornado pelo servidor. Não compartilhe esse segredo.</p></div>
            {error && <p className="text-[10px] leading-relaxed text-[#e1a59d]">{error}</p>}
          </div>
          <div className="flex gap-2 border-t border-white/[0.07] bg-black/[0.08] px-5 py-4">
            <button onClick={() => setShowSettings(false)} className="flex-1 rounded-xl border border-white/[0.1] py-2.5 text-[11px] font-medium text-[#aab6ad] transition hover:bg-white/[0.045]">Cancelar</button>
            <button onClick={async () => { setShowSettings(false); if (!connected) await connect(); }} disabled={connecting} className="flex-1 rounded-xl bg-[#c5ddca] py-2.5 text-[11px] font-semibold text-[#18231b] transition hover:bg-[#d7eadb] disabled:cursor-not-allowed disabled:opacity-40">{connecting ? "Conectando…" : connected ? "Salvar" : "Conectar ao Rustudio"}</button>
          </div>
        </div>
      </div>}
    </main>
  );
}
