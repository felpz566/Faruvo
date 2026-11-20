"use client";

import { Fragment, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import {
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  UserRound,
  Bell,
  AudioLines,
  LockKeyhole,
  HardDrive,
  Megaphone,
  Code2,
  CreditCard,
  FileText,
  Globe2,
  GraduationCap,
  MessageSquare,
  Menu,
  Paperclip,
  Plus,
  Search,
  Pin,
  PinOff,
  LogOut,
  Sparkles,
  Square,
  X,
  Settings,
  UserRoundPlus,
  Check,
  SlidersHorizontal,
  ShieldCheck,
  ExternalLink,
  Download,
  Trash2,
  Database,
  Archive,
  MoreHorizontal,
  Pencil,
} from "lucide-react";
import { LiveActivity } from "@/components/live-activity";
import { ClarificationFormCard } from "@/components/clarification-form-card";
import { MarkdownContent } from "@/components/markdown-content";
import { CodeResult } from "@/components/code-result";
import type { ActivityEvent } from "@/types/activity";
import type { ChatMessage, ChatStreamEvent, ClarificationForm } from "@/types/chat";

const starterIdeas = [
  { emoji: "💡", label: "Explique um assunto de forma simples" },
  { emoji: "⌨️", label: "Ajude-me com um código" },
  { emoji: "🧩", label: "Crie ideias para um projeto" },
  { emoji: "📄", label: "Resuma um texto" },
];

type FaruvoSettings = {
  tone: "natural" | "formal" | "casual" | "technical";
  emojiFrequency: "none" | "balanced" | "frequent";
  instructions: string;
  detail: "concise" | "balanced" | "detailed";
  displayName: string;
};
type SavedAccount = { email: string; name: string; image?: string };
type SavedConversation = { id: string; title: string; messages: ChatMessage[]; archived: boolean; updatedAt: number; mode: "chat" | "code"; customTitle?: boolean };
const DEFAULT_SETTINGS: FaruvoSettings = { tone: "natural", emojiFrequency: "balanced", instructions: "", detail: "balanced", displayName: "" };
const accountKey = (email: string, suffix: string) => `faruvo:${suffix}:v1:${encodeURIComponent(email.toLowerCase())}`;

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
  const [chatHistory, setChatHistory] = useState<SavedConversation[]>([]);
  const [activeChatId, setActiveChatId] = useState("current");
  const [readOnly, setReadOnly] = useState(false);
  const [contextMenuChatId, setContextMenuChatId] = useState<string | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextChatClick = useRef(false);
  const [showDeleteArchivedConfirm, setShowDeleteArchivedConfirm] = useState(false);
  const [confirmDeleteArchived, setConfirmDeleteArchived] = useState(false);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [pendingForm, setPendingForm] = useState<ClarificationForm | null>(null);
  const [showTools, setShowTools] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarSearchOpen, setSidebarSearchOpen] = useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState("");
  const [pinnedChat, setPinnedChat] = useState(false);
  const [controller, setController] = useState<AbortController | null>(null);
  const [settings, setSettings] = useState<FaruvoSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState("");
  const [settingsTab, setSettingsTab] = useState<"home" | "personalization" | "security" | "account" | "privacy" | "archived">("home");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [loadedAccountEmail, setLoadedAccountEmail] = useState("");
  const accountEmail = session?.user?.email?.toLowerCase() || "";

  useEffect(() => {
    if (sessionStatus !== "authenticated" || !accountEmail) return;
    try {
      const rawSettings = localStorage.getItem(accountKey(accountEmail, "settings"));
      const parsedSettings = rawSettings ? JSON.parse(rawSettings) as Partial<FaruvoSettings> : {};
      setSettings({ ...DEFAULT_SETTINGS, ...parsedSettings, instructions: typeof parsedSettings.instructions === "string" ? parsedSettings.instructions.slice(0, 200) : "" });
      setPinnedChat(localStorage.getItem(accountKey(accountEmail, "pinned-chat")) === "true");
      const rawChats = localStorage.getItem(accountKey(accountEmail, "chats"));
      const parsedChats = rawChats ? JSON.parse(rawChats) : [];
      const validChats: SavedConversation[] = Array.isArray(parsedChats)
        ? parsedChats.filter((chat) => chat && typeof chat.id === "string" && Array.isArray(chat.messages))
        : [];
      const rawMessages = localStorage.getItem(accountKey(accountEmail, "messages"));
      const parsedMessages = rawMessages ? JSON.parse(rawMessages) : [];
      if (validChats.length > 0) {
        setChatHistory(validChats);
        const latestChat = [...validChats].filter((chat) => !chat.archived).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (latestChat) {
          setActiveChatId(latestChat.id);
          setMessages(latestChat.messages);
          setMode(latestChat.mode || "chat");
        } else {
          setMessages([]);
          setActiveChatId(crypto.randomUUID());
        }
      } else {
        const legacyMessages = Array.isArray(parsedMessages) ? parsedMessages : [];
        const legacyId = crypto.randomUUID();
        setMessages(legacyMessages);
        setActiveChatId(legacyId);
        if (legacyMessages.length > 0) {
          const firstUser = legacyMessages.find((message: ChatMessage) => message.role === "user");
          setChatHistory([{ id: legacyId, title: firstUser?.content.slice(0, 64) || "Conversa anterior", messages: legacyMessages, archived: false, updatedAt: Date.now(), mode: "chat" }]);
        }
      }
      const rawAccounts = localStorage.getItem("faruvo:saved-google-accounts:v1");
      const accounts = rawAccounts ? JSON.parse(rawAccounts) : [];
      const nextAccounts: SavedAccount[] = Array.isArray(accounts) ? accounts.filter((item) => item && typeof item.email === "string") : [];
      const current = { email: accountEmail, name: session?.user?.name || accountEmail, image: session?.user?.image || undefined };
      const merged = [current, ...nextAccounts.filter((item) => item.email.toLowerCase() !== accountEmail)];
      setSavedAccounts(merged);
      localStorage.setItem("faruvo:saved-google-accounts:v1", JSON.stringify(merged));
    } catch {
      setSettings(DEFAULT_SETTINGS);
      setMessages([]);
    } finally {
      setLoadedAccountEmail(accountEmail);
    }
  }, [accountEmail, sessionStatus, session?.user?.name, session?.user?.image]);

  useEffect(() => {
    if (!accountEmail || loadedAccountEmail !== accountEmail) return;
    try {
      localStorage.setItem(accountKey(accountEmail, "settings"), JSON.stringify(settings));
      localStorage.setItem(accountKey(accountEmail, "messages"), JSON.stringify(messages));
      localStorage.setItem(accountKey(accountEmail, "chats"), JSON.stringify(chatHistory));
      localStorage.setItem(accountKey(accountEmail, "pinned-chat"), String(pinnedChat));
    } catch {
      setError("Não foi possível salvar os dados neste navegador. Verifique o espaço disponível.");
    }
  }, [loadedAccountEmail, accountEmail, settings, messages, pinnedChat, chatHistory]);

  useEffect(() => {
    if (!accountEmail || loadedAccountEmail !== accountEmail || messages.length === 0) return;
    const firstUser = messages.find((message) => message.role === "user");
    setChatHistory((current) => {
      const existing = current.find((chat) => chat.id === activeChatId);
      const next: SavedConversation = {
        id: activeChatId,
        title: existing?.title || firstUser?.content.slice(0, 64) || "Nova conversa",
        messages,
        archived: existing?.archived ?? false,
        updatedAt: Date.now(),
        mode,
        customTitle: existing?.customTitle,
      };
      return existing ? current.map((chat) => chat.id === activeChatId ? next : chat) : [next, ...current];
    });
  }, [messages, activeChatId, accountEmail, loadedAccountEmail, mode]);

  function handleChatClick(chat: SavedConversation) {
    if (suppressNextChatClick.current) {
      suppressNextChatClick.current = false;
      return;
    }
    openConversation(chat);
  }

  function startChatLongPress(chatId: string) {
    suppressNextChatClick.current = false;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      suppressNextChatClick.current = true;
      setContextMenuChatId(chatId);
    }, 550);
  }

  function cancelChatLongPress() {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  }

  function openConversation(chat: SavedConversation) {
    setMessages(chat.messages);
    setActiveChatId(chat.id);
    setMode(chat.mode || "chat");
    setReadOnly(chat.archived);
    setEvents([]);
    setError("");
    setPendingForm(null);
    setSidebarOpen(false);
    setContextMenuChatId(null);
  }

  function renameConversation(chatId: string) {
    const chat = chatHistory.find((item) => item.id === chatId);
    if (!chat) return;
    const nextTitle = window.prompt("Digite o novo nome da conversa:", chat.title);
    if (!nextTitle?.trim()) return;
    setChatHistory((current) => current.map((item) => item.id === chatId ? { ...item, title: nextTitle.trim().slice(0, 80), customTitle: true } : item));
    setContextMenuChatId(null);
  }

  function archiveConversation(chatId: string) {
    setChatHistory((current) => current.map((item) => item.id === chatId ? { ...item, archived: true } : item));
    if (activeChatId === chatId) setReadOnly(true);
    setContextMenuChatId(null);
  }

  function deleteConversation(chatId: string) {
    if (!window.confirm("Excluir esta conversa permanentemente?")) return;
    setChatHistory((current) => current.filter((item) => item.id !== chatId));
    if (activeChatId === chatId) {
      setMessages([]);
      setActiveChatId(crypto.randomUUID());
      setReadOnly(false);
      setEvents([]);
    }
    setContextMenuChatId(null);
  }

  function startNewChat() {
    setMessages([]);
    setActiveChatId(crypto.randomUUID());
    setReadOnly(false);
    setPinnedChat(false);
    setEvents([]);
    setError("");
    setPendingForm(null);
    setPrompt("");
    setSidebarSearchQuery("");
    setSidebarOpen(false);
    setContextMenuChatId(null);
  }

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
    if (!text.trim() || running || readOnly) return;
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
          preferences: {
            tone: settings.tone,
            emojiFrequency: settings.emojiFrequency,
            instructions: settings.instructions.slice(0, 200),
            detail: settings.detail,
          },
          trainingExamples: (() => {
            try {
              const parsed = JSON.parse(localStorage.getItem(accountEmail ? accountKey(accountEmail, "training-dataset") : "faruvo:training-dataset:v1") || "[]");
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

  function exportPersonalData() {
    const datasetKey = accountKey(accountEmail, "training-dataset");
    let dataset: unknown[] = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(datasetKey) || "[]");
      if (Array.isArray(parsed)) dataset = parsed;
    } catch { /* Exporta os demais dados mesmo se o Dataset estiver inválido. */ }
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { email: accountEmail, name: session?.user?.name || null },
      storage: "localStorage deste navegador",
      settings,
      conversations: messages,
      trainingDataset: dataset,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "faruvo-dados-pessoais.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function deleteConversationHistory() {
    if (!window.confirm("Excluir o histórico de conversas desta conta neste navegador? Esta ação não pode ser desfeita.")) return;
    setMessages([]);
    setChatHistory([]);
    setActiveChatId(crypto.randomUUID());
    setReadOnly(false);
    setEvents([]);
    setPendingForm(null);
    setError("");
    try { localStorage.removeItem(accountKey(accountEmail, "messages")); localStorage.removeItem(accountKey(accountEmail, "chats")); }
    catch { setError("Não foi possível excluir o histórico salvo neste navegador."); }
  }

  function deleteTrainingDataset() {
    if (!window.confirm("Excluir todos os exemplos do Dataset desta conta neste navegador? Esta ação não pode ser desfeita.")) return;
    try {
      localStorage.removeItem(accountKey(accountEmail, "training-dataset"));
      setError("");
      window.alert("Dataset local excluído. Se a página AI Training estiver aberta, atualize-a para refletir a alteração.");
    } catch {
      setError("Não foi possível excluir o Dataset deste navegador.");
    }
  }

  return (
    <main className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? " sidebar-mobile-open" : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
        <div className="brand-row">
          <span className="brand-wordmark">Faruvo</span>
          <button className="icon-button sidebar-search-toggle" type="button" aria-label="Pesquisar conversas" title="Pesquisar conversas" onClick={() => setSidebarSearchOpen((value) => !value)}><Search size={19} /></button>
        </div>
        {sidebarSearchOpen && (
          <div className="sidebar-search-field">
            <Search size={15} />
            <input autoFocus value={sidebarSearchQuery} onChange={(event) => setSidebarSearchQuery(event.target.value)} placeholder="Buscar nesta conversa" aria-label="Buscar nesta conversa" />
            <button type="button" aria-label="Fechar pesquisa" onClick={() => { setSidebarSearchOpen(false); setSidebarSearchQuery(""); }}><X size={14} /></button>
          </div>
        )}

        <button className="new-chat" onClick={startNewChat}>
          <Plus size={16} /> Nova conversa
        </button>

        <nav className="main-nav" aria-label="Navegação principal">
          <button className={"nav-link" + (mode === "chat" ? " active" : "")} type="button" onClick={() => { setMode("chat"); startNewChat(); }}><MessageSquare size={17} /> Chat</button>
          <button className={"nav-link" + (mode === "code" ? " active" : "")} type="button" onClick={() => { setMode("code"); startNewChat(); }}><Code2 size={17} /> Code</button>
          <a className="nav-link" href="#"><FileText size={17} /> Arquivos</a>
          <a className="nav-link" href="/plans"><CreditCard size={17} /> Planos</a>
          <a className="nav-link" href="/training"><GraduationCap size={17} /> AI Training</a>
        </nav>

        {pinnedChat && messages.length > 0 && (
          <div className="pinned-section">
            <span className="section-label">Fixados</span>
            <div className="recent-chat-row">
              <button className="recent-chat" title={messages.find((message) => message.role === "user")?.content} onClick={() => setSidebarOpen(false)}>
                {messages.find((message) => message.role === "user")?.content || "Nova conversa"}
              </button>
              <button className="recent-pin-toggle" type="button" title="Desafixar conversa" aria-label="Desafixar conversa" onClick={() => setPinnedChat(false)}><PinOff size={14} /></button>
            </div>
          </div>
        )}

        <div className="recent-section">
          <span className="section-label">Chats</span>
          {chatHistory.filter((chat) => !chat.archived && (!sidebarSearchQuery || chat.title.toLocaleLowerCase().includes(sidebarSearchQuery.toLocaleLowerCase()))).map((chat) => (
            <div className="recent-chat-row chat-context-row" key={chat.id} onContextMenu={(event) => { event.preventDefault(); setContextMenuChatId(chat.id); }}>
              <button className={"recent-chat" + (activeChatId === chat.id ? " active" : "")} type="button" title={chat.title} onClick={() => handleChatClick(chat)} onTouchStart={() => startChatLongPress(chat.id)} onTouchEnd={cancelChatLongPress} onTouchCancel={cancelChatLongPress} onTouchMove={cancelChatLongPress}>
                {chat.title}
              </button>
              <button className="recent-pin-toggle chat-more-button" type="button" aria-label="Opções da conversa" onClick={() => setContextMenuChatId(contextMenuChatId === chat.id ? null : chat.id)}><MoreHorizontal size={16} /></button>
              {contextMenuChatId === chat.id && (
                <div className="chat-context-menu">
                  <button type="button" onClick={() => renameConversation(chat.id)}><Pencil size={14} /> Renomear</button>
                  <button type="button" onClick={() => archiveConversation(chat.id)}><Archive size={14} /> Arquivar</button>
                  <button type="button" className="danger" onClick={() => deleteConversation(chat.id)}><Trash2 size={14} /> Excluir</button>
                </div>
              )}
            </div>
          ))}
          {chatHistory.filter((chat) => !chat.archived).length === 0 && <p className="empty-recent">{sidebarSearchQuery ? "Nenhum chat encontrado." : "Suas conversas aparecerão aqui."}</p>}
        </div>

        <div className="sidebar-bottom">
          <div className="profile-main-row">
            <button
              className="profile-button"
              type="button"
              onClick={() => { if (!session) void signIn("google", { callbackUrl: "/" }); else { setProfileMenuOpen((value) => !value); setAccountMenuOpen(false); } }}
              disabled={sessionStatus === "loading"}
              aria-label="Abrir menu da conta"
            >
              {session?.user?.image ? <img className="avatar profile-avatar-image" src={session.user.image} alt="" /> : <div className="avatar">{session?.user?.name?.slice(0, 1).toUpperCase() || "?"}</div>}
              <span className="profile-copy">
                <strong>{settings.displayName || session?.user?.name || (sessionStatus === "loading" ? "Carregando..." : "Entrar com Google")}</strong>
                <small>{session?.user?.email || "Acesse sua conta Faruvo"}</small>
              </span>
            </button>
            {session && <button className="profile-settings" type="button" aria-label="Configurações" title="Configurações" onClick={() => { setSettingsTab("home"); setSettingsSearch(""); setSettingsOpen(true); setProfileMenuOpen(false); }}>
              <Settings size={17} />
            </button>}
          </div>
          {profileMenuOpen && session && (
            <div className="profile-popover">
              <button type="button" onClick={() => { setAccountMenuOpen(true); setProfileMenuOpen(false); }}>
                <UserRoundPlus size={15} /> Trocar de conta
              </button>
              <button type="button" onClick={() => void signOut({ callbackUrl: "/" })}>
                <LogOut size={15} /> Sair da conta
              </button>
            </div>
          )}
          {accountMenuOpen && session && (
            <div className="account-switcher">
              <div className="account-switcher-heading">
                <strong>Suas contas</strong>
                <button type="button" aria-label="Fechar" onClick={() => setAccountMenuOpen(false)}><X size={15} /></button>
              </div>
              {savedAccounts.map((account) => (
                <button className="account-switcher-item" type="button" key={account.email} onClick={() => {
                  if (account.email.toLowerCase() === accountEmail) { setAccountMenuOpen(false); return; }
                  void (async () => {
                    await signOut({ redirect: false });
                    await signIn("google", { callbackUrl: "/", prompt: "none", login_hint: account.email });
                  })();
                }}>
                  <span className="avatar">{account.name.slice(0, 1).toUpperCase()}</span>
                  <span><strong>{account.name}</strong><small>{account.email}</small></span>
                  {account.email.toLowerCase() === accountEmail && <Check size={15} />}
                </button>
              ))}
              <button className="account-add" type="button" onClick={() => {
                setAccountMenuOpen(false);
                void signIn("google", { callbackUrl: "/", prompt: "select_account" });
              }}>
                <UserRoundPlus size={16} /> Adicionar conta
              </button>
            </div>
          )}
        </div>
      </aside>

      {settingsOpen && session && (
        <div className="settings-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
          <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <header className="settings-header">
              <button className="settings-back-button" type="button" aria-label={settingsTab === "home" ? "Fechar configurações" : "Voltar às configurações"} onClick={() => settingsTab === "home" ? setSettingsOpen(false) : setSettingsTab("home")}>
                {settingsTab === "home" ? <X size={20} /> : <ChevronLeft size={22} />}
              </button>
              <h2 id="settings-title">{settingsTab === "home" ? "Configurações" : ({ personalization: "Personalização", security: "Segurança e login", account: "Conta e perfil", privacy: "Privacidade e dados", archived: "Histórico e dados" } as const)[settingsTab]}</h2>
              <button className="settings-info-button" type="button" aria-label="Informações sobre as configurações" title="Configurações do Faruvo"><Info size={19} /></button>
            </header>
            {settingsTab === "home" ? (
              <div className="settings-home">
                <section className="settings-home-account">
                  <div className="settings-home-account-main">
                    {session.user?.image ? <img className="avatar profile-avatar-image" src={session.user.image} alt="" /> : <div className="avatar">{(settings.displayName || session.user?.name || "F").slice(0, 1).toUpperCase()}</div>}
                    <span><strong>{settings.displayName || session.user?.name || "Sua conta"}</strong><small>{session.user?.email}</small></span>
                    <ChevronRight size={18} />
                  </div>
                  <button type="button" className="settings-home-row" onClick={() => { setSettingsOpen(false); setProfileMenuOpen(true); setAccountMenuOpen(true); }}>
                    <UserRound size={20} /><span>Trocar de conta</span><ChevronRight size={18} />
                  </button>
                  <a className="settings-home-row settings-upgrade-row" href="/plans" onClick={() => setSettingsOpen(false)}>
                    <Sparkles size={20} /><span>Conhecer os planos do Faruvo</span><ChevronRight size={18} />
                  </a>
                </section>

                <button className="settings-home-feature" type="button" onClick={() => setSettingsTab("personalization")}>
                  <SlidersHorizontal size={21} /><span><strong>Personalizar o Faruvo</strong><small>Estilo de resposta, tom e instruções</small></span><ChevronRight size={18} />
                </button>

                <section className="settings-home-group" aria-label="Configurações gerais">
                  <button className="settings-home-row" type="button" onClick={() => setSettingsTab("account")}><Settings size={21} /><span>Conta e perfil</span><ChevronRight size={18} /></button>
                  <button className="settings-home-row" type="button" onClick={() => setSettingsTab("security")}><LockKeyhole size={21} /><span>Segurança e login</span><ChevronRight size={18} /></button>
                  <button className="settings-home-row" type="button" onClick={() => setSettingsTab("privacy")}><ShieldCheck size={21} /><span>Privacidade e dados</span><ChevronRight size={18} /></button>
                  <button className="settings-home-row" type="button" onClick={() => setSettingsTab("archived")}><Archive size={21} /><span>Histórico e conversas arquivadas</span><ChevronRight size={18} /></button>
                </section>

                <label className="settings-search">
                  <Search size={19} />
                  <input value={settingsSearch} onChange={(event) => setSettingsSearch(event.target.value)} placeholder="Pesquisar configurações" aria-label="Pesquisar configurações" />
                  {settingsSearch && <button type="button" aria-label="Limpar pesquisa" onClick={() => setSettingsSearch("")}><X size={15} /></button>}
                </label>
                {settingsSearch.trim() && (
                  <div className="settings-search-results">
                    {([
                      { label: "Personalização", detail: "Tom, emojis e nível de detalhe", tab: "personalization" as const },
                      { label: "Conta e perfil", detail: "Nome de exibição e conta Google", tab: "account" as const },
                      { label: "Segurança e login", detail: "Proteção e acesso à conta", tab: "security" as const },
                      { label: "Privacidade e dados", detail: "Exportar ou apagar seus dados", tab: "privacy" as const },
                      { label: "Histórico e conversas arquivadas", detail: "Consultar e gerenciar conversas", tab: "archived" as const },
                    ]).filter((item) => (item.label + " " + item.detail).toLocaleLowerCase("pt-BR").includes(settingsSearch.toLocaleLowerCase("pt-BR"))).map((item) => (
                      <button className="settings-home-row" type="button" key={item.tab} onClick={() => { setSettingsTab(item.tab); setSettingsSearch(""); }}><Search size={18} /><span>{item.label}<small>{item.detail}</small></span><ChevronRight size={18} /></button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
            <div className="settings-layout">
              <nav className="settings-tabs" aria-label="Seções das configurações">
                <button type="button" className={"settings-tab" + (settingsTab === "personalization" ? " active" : "")} onClick={() => setSettingsTab("personalization")}><SlidersHorizontal size={16} /><span>Personalização</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "security" ? " active" : "")} onClick={() => setSettingsTab("security")}><ShieldCheck size={16} /><span>Segurança</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "account" ? " active" : "")} onClick={() => setSettingsTab("account")}><Settings size={16} /><span>Conta e perfil</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "privacy" ? " active" : "")} onClick={() => setSettingsTab("privacy")}><Database size={16} /><span>Privacidade e dados</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "archived" ? " active" : "")} onClick={() => { setSettingsTab("archived"); setShowDeleteArchivedConfirm(false); setConfirmDeleteArchived(false); }}><Archive size={16} /><span>Arquivados</span></button>
              </nav>
              <div className="settings-content">
                {settingsTab === "personalization" && <div className="settings-tab-panel"><div className="settings-section">
                <div className="settings-section-title"><SlidersHorizontal size={16} /><div><strong>Personalização</strong><small>Defina como o Faruvo conversa com você.</small></div></div>
                <label className="settings-field"><span>Tom de resposta</span>
                  <select value={settings.tone} onChange={(event) => setSettings((current) => ({ ...current, tone: event.target.value as FaruvoSettings["tone"] }))}>
                    <option value="natural">Natural</option><option value="formal">Formal</option><option value="casual">Casual</option><option value="technical">Técnico</option>
                  </select>
                </label>
                <label className="settings-field"><span>Frequência de emojis</span>
                  <select value={settings.emojiFrequency} onChange={(event) => setSettings((current) => ({ ...current, emojiFrequency: event.target.value as FaruvoSettings["emojiFrequency"] }))}>
                    <option value="none">Não usar</option>
                    <option value="balanced">Moderado (recomendado)</option>
                    <option value="frequent">Usar com frequência</option>
                  </select>
                  <small className="settings-help">No modo moderado, os emojis aparecem só quando combinam com a conversa, sem exagero.</small>
                </label>
                <label className="settings-field"><span>Nível de detalhe</span>
                  <select value={settings.detail} onChange={(event) => setSettings((current) => ({ ...current, detail: event.target.value as FaruvoSettings["detail"] }))}>
                    <option value="concise">Mais direto</option><option value="balanced">Equilibrado</option><option value="detailed">Detalhado</option>
                  </select>
                </label>
                <label className="settings-field"><span>Instruções personalizadas</span>
                  <textarea value={settings.instructions} maxLength={200} onChange={(event) => setSettings((current) => ({ ...current, instructions: event.target.value.slice(0, 200) }))} placeholder="Ex.: Prefiro respostas em português e exemplos práticos." rows={3} />
                  <small className="settings-counter">{settings.instructions.length}/200 caracteres</small>
                </label>
                <p className="settings-note">As instruções personalizam o estilo e o contexto. Elas não substituem as regras de segurança do Faruvo.</p>
</div></div>}
                {settingsTab === "security" && <div className="settings-tab-panel"><div className="settings-section">
                <div className="settings-section-title"><ShieldCheck size={16} /><div><strong>Segurança</strong><small>Gerencie a proteção e o acesso à sua conta.</small></div></div>
                <div className="settings-security-card">
                  <div><strong>Senha da conta</strong><small>O Faruvo usa login do Google. Sua senha é gerenciada diretamente pelo Google e não fica armazenada aqui.</small></div>
                  <a href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Gerenciar no Google <ExternalLink size={13} /></a>
                </div>
                <div className="settings-security-card">
                  <div><strong>Verificação em duas etapas</strong><small>Em uma próxima atualização, você poderá confirmar o acesso com um código enviado ao seu e-mail.</small></div>
                  <span className="settings-coming-soon">Em breve</span>
                </div>
                <div className="settings-security-card">
                  <div><strong>Verificação por e-mail</strong><small>O envio de códigos de confirmação ainda não está disponível nesta versão.</small></div>
                  <span className="settings-coming-soon">Em breve</span>
                </div>
</div></div>}
                {settingsTab === "account" && <div className="settings-tab-panel"><div className="settings-section">
                <div className="settings-section-title"><Settings size={16} /><div><strong>Conta e perfil</strong><small>Personalize como seu nome aparece neste dispositivo.</small></div></div>
                <label className="settings-field"><span>Nome de exibição</span>
                  <input value={settings.displayName} maxLength={40} onChange={(event) => setSettings((current) => ({ ...current, displayName: event.target.value }))} placeholder={session.user?.name || "Seu nome"} />
                </label>
                <div className="settings-account-email"><span>Conta Google</span><strong>{session.user?.email}</strong></div>
</div></div>}
                {settingsTab === "privacy" && <div className="settings-tab-panel"><div className="settings-section">
                <div className="settings-section-title"><Database size={16} /><div><strong>Privacidade e dados</strong><small>Exporte ou apague os dados guardados neste navegador.</small></div></div>
                <p className="settings-privacy-note">As conversas, preferências e o Dataset são armazenados localmente neste navegador e vinculados à conta conectada. Eles não são sincronizados entre dispositivos nesta versão. Os dados enviados ao servidor para gerar respostas seguem o processamento da solicitação.</p>
                <div className="settings-security-card">
                  <div><strong>Exportar meus dados</strong><small>Baixe um arquivo JSON com suas configurações, conversas e exemplos do Dataset desta conta.</small></div>
                  <button className="settings-data-action" type="button" onClick={exportPersonalData}><Download size={14} /> Exportar</button>
                </div>
                <div className="settings-security-card">
                  <div><strong>Excluir histórico de conversas</strong><small>Apaga as conversas salvas localmente para esta conta. Suas configurações e o Dataset serão mantidos.</small></div>
                  <button className="settings-data-action danger" type="button" onClick={deleteConversationHistory}><Trash2 size={14} /> Excluir</button>
                </div>
                <div className="settings-security-card">
                  <div><strong>Excluir Dataset de treinamento</strong><small>Remove os exemplos aprovados desta conta neste navegador. O histórico de conversas será mantido.</small></div>
                  <button className="settings-data-action danger" type="button" onClick={deleteTrainingDataset}><Trash2 size={14} /> Excluir</button>
                </div>
</div></div>}
                {settingsTab === "archived" && <div className="settings-tab-panel"><div className="settings-section">
                  <div className="settings-section-title"><Archive size={16} /><div><strong>Conversas arquivadas</strong><small>Você pode abrir e consultar estas conversas. Elas ficam somente para leitura.</small></div></div>
                  {chatHistory.filter((chat) => chat.archived).length === 0 ? <p className="settings-note">Você ainda não tem conversas arquivadas.</p> : (
                    <div className="archived-chat-list">
                      {chatHistory.filter((chat) => chat.archived).sort((a,b) => b.updatedAt-a.updatedAt).map((chat) => (
                        <button className="archived-chat-item" type="button" key={chat.id} onClick={() => openConversation(chat)}>
                          <span><strong>{chat.title}</strong><small>{chat.messages.length} mensagens · Somente leitura</small></span><ChevronDown size={15} />
                        </button>
                      ))}
                    </div>
                  )}
                  {chatHistory.some((chat) => chat.archived) && <div className="settings-security-card archived-delete-card">
                    <div><strong>Excluir todos os chats arquivados</strong><small>Esta ação é permanente e não poderá ser desfeita.</small></div>
                    <button className="settings-data-action danger" type="button" onClick={() => { setShowDeleteArchivedConfirm(true); setConfirmDeleteArchived(false); }}><Trash2 size={14} /> Excluir todos</button>
                  </div>}
                  {showDeleteArchivedConfirm && <div className="archived-confirmation" role="alertdialog" aria-label="Confirmar exclusão dos chats arquivados">
                    <strong>Tem certeza de que deseja excluir todos os chats arquivados?</strong>
                    <p>As conversas serão apagadas permanentemente deste navegador.</p>
                    <label><input type="checkbox" checked={confirmDeleteArchived} onChange={(event) => setConfirmDeleteArchived(event.target.checked)} /> Eu entendo que essa ação não pode ser desfeita.</label>
                    <div><button type="button" onClick={() => setShowDeleteArchivedConfirm(false)}>Cancelar</button><button type="button" disabled={!confirmDeleteArchived} onClick={() => { setChatHistory((current) => current.filter((chat) => !chat.archived)); setShowDeleteArchivedConfirm(false); setConfirmDeleteArchived(false); if (readOnly) { setMessages([]); setReadOnly(false); setActiveChatId(crypto.randomUUID()); } }}>Confirmar exclusão</button></div>
                  </div>}
                </div></div>}
              </div>
            </div>
            )}
            <footer className="settings-footer">
              <span>{settingsTab === "home" ? "Preferências salvas automaticamente." : "Salvo automaticamente nesta conta e neste navegador."}</span>
              <button type="button" onClick={() => settingsTab === "home" ? setSettingsOpen(false) : setSettingsTab("home")}>{settingsTab === "home" ? "Fechar" : "Voltar"}</button>
            </footer>
          </section>
        </div>
      )}
      <section className="chat-area">
        <header className="topbar">
          <button className="icon-button menu-toggle" aria-label="Abrir menu" onClick={() => { if (window.matchMedia("(max-width: 700px)").matches) setSidebarOpen(true); else setSidebarCollapsed((value) => !value); }}><Menu size={20} /></button>
          <button className="model-button">{mode === "code" ? "Faruvo Code" : "Faruvo"} <ChevronDown size={15} /></button>
        </header>

        <div className="conversation">
          {messages.length === 0 ? (
            <div className="welcome-block">
              <h1>{mode === "code" ? "O que vamos construir?" : "Em que posso ajudar?"}</h1>
              <p>{mode === "code" ? "Programação, arquitetura, interfaces e protótipos interativos." : "Escolha uma ideia para começar ou escreva sua própria mensagem."}</p>
              <div className="starter-ideas" aria-label="Sugestões para começar">
                {starterIdeas.map((idea) => (
                  <button key={idea.label} type="button" onClick={() => { setPrompt(idea.label); void sendMessageText(idea.label); }}>
                    <span className="starter-emoji" aria-hidden="true">{idea.emoji}</span>
                    <span>{idea.label}</span>
                    <span className="starter-arrow" aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="message-list">
              {messages.map((message) => (
                <Fragment key={message.id}>
                  <article className={`chat-message ${message.role}`}>
                    <div className="message-body">
                      {message.content ? (
                        mode === "code" && message.role === "assistant" ? <CodeResult content={message.content} /> : <MarkdownContent content={message.content} />
                      ) : null}
                    </div>
                  </article>
                  {message.role === "user" && message.id === [...messages].reverse().find((item) => item.role === "user")?.id && (
                    <LiveActivity events={events} />
                  )}
                </Fragment>
              ))}
            </div>
          )}

          {pendingForm && (
            <ClarificationFormCard
              form={pendingForm}
              disabled={running || readOnly}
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

          {error && (
            <div className="chat-error" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="Fechar erro"><X size={15} /></button>
            </div>
          )}

          <div className="composer-wrap">
            <form className={"composer" + (readOnly ? " composer-readonly" : "")} onSubmit={sendMessage}>
              {readOnly && <div className="readonly-banner"><Archive size={14} /> Conversa arquivada · Somente leitura</div>}
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={readOnly ? "Esta conversa está arquivada e não aceita novas mensagens." : mode === "code" ? "Descreva o que deseja programar ou projetar..." : "Envie uma mensagem ao Faruvo..."}
                rows={2}
                disabled={running || readOnly}
              />
              {!readOnly && <div className="composer-toolbar">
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
              </div>}
            </form>
            <div className="composer-footnote">O Faruvo pode cometer erros. Verifique informações importantes.</div>
          </div>
        </div>
      </section>
    </main>
  );
}