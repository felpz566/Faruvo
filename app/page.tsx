"use client";

import { FormEvent, KeyboardEvent, useEffect, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import {
  ArrowUp,
  ChevronDown,
  Code2,
  FileText,
  Globe2,
  GraduationCap,
  MessageSquare,
  MoreHorizontal,
  Menu,
  Paperclip,
  Plus,
  Search,
  LogOut,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { LiveActivity } from "@/components/live-activity";
import { ClarificationFormCard } from "@/components/clarification-form-card";
import { MarkdownContent } from "@/components/markdown-content";
import { CodeResult } from "@/components/code-result";
import type { ActivityEvent } from "@/types/activity";
import type { ChatMessage, ChatStreamEvent, ClarificationForm } from "@/types/chat";

const starterIdeas = ["Explique um assunto de forma simples", "Ajude-me com um código", "Crie ideias para um projeto", "Resuma um texto"];

function createMessage(role: ChatMessage["role"], content: string, sourcePrompt?: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: Date.now(),
    ...(sourcePrompt ? { sourcePrompt } : {}),
  };
}

export default function Home() {
  const { data: session, status: sessionStatus } = useSession();
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<"chat" | "code">("chat");
  useEffect(() => { setMode(new URLSearchParams(window.location.search).get("mode") === "code" ? "code" : "chat"); }, []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [pendingForm, setPendingForm] = useState<ClarificationForm | null>(null);
  const [showTools, setShowTools] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [controller, setController] = useState<AbortController | null>(null);

  function updateActivity(event: ActivityEvent) {
    setEvents((current) => {
      const existing = current.findIndex((item) => item.id === event.id);
      if (existing === -1) return [...current, event];
      return current.map((item) => item.id === event.id ? event : item);
    });
  }

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    const text = prompt.trim();
    if (!text || running) return;
    await sendMessageText(text);
  }

  async function sendMessageText(text: string) {
    if (!text.trim() || running) return;
    setPendingForm(null);

    const userMessage = createMessage("user", text);
    const assistantMessage = createMessage("assistant", "");
    const nextMessages = [...messages, userMessage];

    setMessages([...nextMessages, assistantMessage]);
    setPrompt("");
    setEvents([]);
    setError("");
    setRunning(true);

    const abortController = new AbortController();
    setController(abortController);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages,
          mode,
          trainingExamples: (() => {
            try {
              const parsed = JSON.parse(localStorage.getItem("faruvo:training-dataset:v1") || "[]");
              if (!Array.isArray(parsed)) return [];
              const words = new Set(text.toLocaleLowerCase("pt-BR").match(/[a-z0-9_]{4,}/g) || []);
              return parsed
                .filter((item) => item && typeof item.prompt === "string" && (item.expectedAnswer === undefined || typeof item.expectedAnswer === "string"))
                .map((item) => {
                  const itemWords = new Set((item.prompt + " " + (item.category || "")).toLocaleLowerCase("pt-BR").match(/[a-z0-9_]{4,}/g) || []);
                  let score = 0;
                  for (const word of itemWords) if (words.has(word)) score++;
                  return { item, score };
                })
                .filter((entry) => entry.score > 0)
                .sort((a, b) => b.score - a.score)
                .slice(0, 12)
                .map(({ item }) => ({ prompt: item.prompt, expectedAnswer: item.expectedAnswer || "", category: item.category || "Geral" }));
            } catch { return []; }
          })(),
        }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error || "Não foi possível iniciar a conversa.");
      }
      if (!response.body) throw new Error("O servidor não retornou um fluxo de resposta.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const processFrame = (frame: string) => {
        const dataLine = frame.split("\n").find((line) => line.startsWith("data:"));
        if (!dataLine) return;

        let payload: ChatStreamEvent;
        try {
          payload = JSON.parse(dataLine.slice(5).trim()) as ChatStreamEvent;
        } catch {
          return;
        }

        if (payload.type === "form" && payload.form) {
          setPendingForm(payload.form);
        } else if (payload.type === "activity" && payload.event) {
          updateActivity(payload.event);
        } else if (payload.type === "token" && payload.token) {
          setMessages((current) => current.map((message) =>
            message.id === assistantMessage.id
              ? { ...message, content: message.content + payload.token }
              : message
          ));
        } else if (payload.type === "error") {
          throw new Error(payload.message || "Ocorreu um erro ao gerar a resposta.");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) processFrame(frame);
      }
      if (buffer.trim()) processFrame(buffer);

      setMessages((current) => current.filter((message) =>
        message.id !== assistantMessage.id || message.content.length > 0
      ));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Não foi possível concluir a solicitação.";
      setMessages((current) => current.filter((item) =>
        item.id !== assistantMessage.id || item.content.length > 0
      ));
      if (!abortController.signal.aborted) {
        setError(message);
      }
    } finally {
      setRunning(false);
      setController(null);
    }
  }

  function stopGeneration() {
    controller?.abort();
    setRunning(false);
    setController(null);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  return (
    <main className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? " sidebar-mobile-open" : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
        <div className="brand-row">
          <span>Faruvo</span>
          <button className="icon-button sidebar-close" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)}><X size={19} /></button>
        </div>

        <button className="new-chat" onClick={() => { setMessages([]); setEvents([]); setError(""); }}>
          <Plus size={17} /> Nova conversa
        </button>

        <nav className="main-nav" aria-label="Navegação principal">
          <button className={"nav-link" + (mode === "chat" ? " active" : "")} type="button" onClick={() => { setMode("chat"); setMessages([]); setEvents([]); setError(""); setSidebarOpen(false); }}><MessageSquare size={17} /> Chat</button>
          <a className="nav-link" href="#"><Search size={17} /> Pesquisa</a>
          <button className={"nav-link" + (mode === "code" ? " active" : "")} type="button" onClick={() => { setMode("code"); setMessages([]); setEvents([]); setError(""); setSidebarOpen(false); }}><Code2 size={17} /> Code</button>
          <a className="nav-link" href="#"><FileText size={17} /> Arquivos</a>
          <a className="nav-link" href="/training"><GraduationCap size={17} /> AI Training</a>
        </nav>

        <div className="recent-section">
          <span className="section-label">Recentes</span>
          {messages.length > 0 ? (
            <button className="recent-chat" title={messages.find((message) => message.role === "user")?.content}>
              {messages.find((message) => message.role === "user")?.content}
            </button>
          ) : (
            <p className="empty-recent">Suas conversas aparecerão aqui.</p>
          )}
        </div>

        <div className="sidebar-bottom">
          <button
            className="profile-button"
            type="button"
            onClick={() => { if (!session) void signIn("google", { callbackUrl: "/" }); }}
            disabled={sessionStatus === "loading"}
          >
            <div className="avatar">{session?.user?.name?.slice(0, 1).toUpperCase() || "?"}</div>
            <span className="profile-copy">
              <strong>{session?.user?.name || (sessionStatus === "loading" ? "Carregando..." : "Entrar com Google")}</strong>
              <small>{session?.user?.email || "Acesse sua conta Faruvo"}</small>
            </span>
          </button>
          {session && (
            <button className="profile-signout" type="button" onClick={() => void signOut({ callbackUrl: "/" })}>
              <LogOut size={15} /> Sair da conta
            </button>
          )}
        </div>
      </aside>

      <section className="chat-area">
        <header className="topbar">
          <button className="icon-button menu-toggle" aria-label="Abrir menu" onClick={() => { if (window.matchMedia("(max-width: 700px)").matches) setSidebarOpen(true); else setSidebarCollapsed((value) => !value); }}><Menu size={20} /></button>
          <button className="model-button">{mode === "code" ? "Faruvo Code" : "Faruvo"} <ChevronDown size={15} /></button>
          <button className="icon-button" aria-label="Mais opções"><MoreHorizontal size={20} /></button>
        </header>

        <div className="conversation">
          {messages.length === 0 ? (
            <div className="welcome-block">
              <h1>{mode === "code" ? "O que vamos construir?" : "Em que posso ajudar?"}</h1>
              <p>{mode === "code" ? "Programação, arquitetura, interfaces e protótipos interativos." : "Escolha uma ideia para começar ou escreva sua própria mensagem."}</p>
              <div className="starter-ideas">
                {starterIdeas.map((idea) => (
                  <button key={idea} type="button" onClick={() => setPrompt(idea)}>{idea}</button>
                ))}
              </div>
            </div>
          ) : (
            <div className="message-list">
              {messages.map((message) => (
                <article className={`chat-message ${message.role}`} key={message.id}>
                  {message.role === "assistant" && <div className="message-brand">f</div>}
                  <div className="message-body">
                    {message.content ? (
                      {mode === "code" && message.role === "assistant" ? <CodeResult content={message.content} /> : <MarkdownContent content={message.content} />}
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}

          {pendingForm && (
            <ClarificationFormCard
              form={pendingForm}
              disabled={running}
              onSubmit={(answers) => {
                const answerLines = Object.entries(answers)
                  .filter(([, value]) => value.trim())
                  .map(([question, value]) => `- ${question}: ${value}`);
                const consolidatedPrompt = [
                  "Continue a solicitação abaixo usando as respostas que forneci.",
                  "Use as preferências abaixo como requisitos do pedido e execute a solicitação. Não repita as perguntas.",
                  "",
                  "SOLICITAÇÃO ORIGINAL:",
                  pendingForm.originalRequest,
                  "",
                  "MINHAS RESPOSTAS:",
                  ...answerLines,
                  "",
                  "Entregue o resultado solicitado com base nessas preferências.",
                ].join("\n");
                setPendingForm(null);
                void sendMessageText(consolidatedPrompt);
              }}
            />
          )}

          {events.length > 0 && (
            <div className="activity-wrap">
              <LiveActivity events={events} />
            </div>
          )}

          {error && (
            <div className="chat-error" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="Fechar erro"><X size={15} /></button>
            </div>
          )}

          <div className="composer-wrap">
            <form className="composer" onSubmit={sendMessage}>
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={mode === "code" ? "Descreva o que deseja programar ou projetar..." : "Envie uma mensagem ao Faruvo..."}
                rows={2}
                disabled={running}
              />
              <div className="composer-toolbar">
                <div className="composer-actions">
                  <button className="composer-icon" type="button" aria-label="Adicionar arquivo" title="Anexos serão conectados na próxima etapa">
                    <Paperclip size={18} />
                  </button>
                  <div className="tool-menu-wrap">
                    <button className="tool-button" type="button" onClick={() => setShowTools((value) => !value)}>
                      <Globe2 size={15} /> Ferramentas <ChevronDown size={14} />
                    </button>
                    {showTools && (
                      <div className="tool-popover">
                        <button type="button"><Search size={15} /> Pesquisar</button>
                        <button type="button"><Globe2 size={15} /> Pesquisa profunda</button>
                        <button type="button"><Sparkles size={15} /> Pensar mais</button>
                      </div>
                    )}
                  </div>
                </div>
                {running ? (
                  <button className="send-button stop-button" type="button" onClick={stopGeneration} aria-label="Parar geração">
                    <Square size={14} />
                  </button>
                ) : (
                  <button className="send-button" type="submit" disabled={!prompt.trim()} aria-label="Enviar mensagem">
                    <ArrowUp size={18} />
                  </button>
                )}
              </div>
            </form>
            <div className="composer-footnote">O Faruvo pode cometer erros. Verifique informações importantes.</div>
          </div>
        </div>
      </section>
    </main>
  );
}
