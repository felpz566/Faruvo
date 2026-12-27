"use client";

import { Fragment, FormEvent, KeyboardEvent, ChangeEvent, useEffect, useRef, useState } from "react";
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
  Gamepad2,
  CreditCard,
  FileText,
  GraduationCap,
  MessageSquare,
  Menu,
  Paperclip,
  Plus,
  Search,
  Pin,
  PinOff,
  LogOut,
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
import { CodeResult, collectGeneratedFiles } from "@/components/code-result";
import { GeneratedFilesPanel } from "@/components/generated-files-panel";
import dynamic from "next/dynamic";

import type { ActivityEvent } from "@/types/activity";
import type { ChatMessage, ChatStreamEvent, ClarificationForm } from "@/types/chat";
import { MODEL_CATALOG } from "@/lib/ai/model-catalog";

const StudioWorkspace = dynamic(() => import("@/components/studio-workspace").then((module) => module.StudioWorkspace), { ssr: false });

const starterIdeas = {
  chat: [
    { emoji: "💡", label: "Explique um assunto de forma simples" },
    { emoji: "🧩", label: "Ajude a planejar um projeto" },
    { emoji: "📄", label: "Resuma um texto" },
    { emoji: "🔎", label: "Pesquise e compare informações" },
  ],
  code: [
    { emoji: "🐛", label: "Revise este código e encontre possíveis bugs" },
    { emoji: "⚙️", label: "Crie uma API REST em TypeScript" },
    { emoji: "🖥️", label: "Monte uma interface React responsiva" },
    { emoji: "🎮", label: "Crie um sistema de inventário em Roblox Luau" },
  ],
};

type FaruvoPersonality = { id: string; name: string; instructions: string };
type FaruvoSettings = {
  tone: "natural" | "formal" | "casual" | "technical";
  emojiFrequency: "none" | "balanced" | "frequent";
  instructions: string;
  detail: "concise" | "balanced" | "detailed";
  displayName: string;
  personalities: FaruvoPersonality[];
  activePersonalityId: string;
};
type SavedAccount = { email: string; name: string; image?: string };
type SavedConversation = { id: string; title: string; messages: ChatMessage[]; archived: boolean; updatedAt: number; mode: "chat" | "code"; customTitle?: boolean };
const DEFAULT_SETTINGS: FaruvoSettings = { tone: "natural", emojiFrequency: "balanced", instructions: "", detail: "balanced", displayName: "", personalities: [], activePersonalityId: "" };
const accountKey = (email: string, suffix: string) => `faruvo:${suffix}:v1:${encodeURIComponent(email.toLowerCase())}`;

function createMessage(role: ChatMessage["role"], content: string, sourcePrompt?: string, attachments?: ChatMessage["attachments"]): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: Date.now(),
    ...(sourcePrompt ? { sourcePrompt } : {}),
    ...(attachments?.length ? { attachments } : {}),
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

  const [filesPanelOpen, setFilesPanelOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<NonNullable<ChatMessage["attachments"]>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchMode, setSearchMode] = useState<"auto" | "off" | "search" | "deep">("auto");
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [openRouterModels, setOpenRouterModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(MODEL_CATALOG.defaultModel);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarSearchOpen, setSidebarSearchOpen] = useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState("");
  const [pinnedChat, setPinnedChat] = useState(false);
  const [controller, setController] = useState<AbortController | null>(null);
  const [settings, setSettings] = useState<FaruvoSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState("");
  const [editingPersonalityId, setEditingPersonalityId] = useState<string | null>(null);
  const [personalityName, setPersonalityName] = useState("");
  const [personalityInstructions, setPersonalityInstructions] = useState("");
  const personalityFileRef = useRef<HTMLInputElement>(null);
  const [personalityNotice, setPersonalityNotice] = useState("");
  const [settingsTab, setSettingsTab] = useState<"personalization" | "security" | "account" | "privacy" | "archived">("personalization");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [loadedAccountEmail, setLoadedAccountEmail] = useState("");
  const accountEmail = session?.user?.email?.toLowerCase() || "";


  useEffect(() => {
    let active = true;
    setModelsLoading(true);
    fetch("/api/models", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as { apinexModels?: string[]; openrouterModels?: string[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Não foi possível carregar os modelos.");
        const apinex = Array.isArray(payload.apinexModels) ? payload.apinexModels : [];
        const openrouter = Array.isArray(payload.openrouterModels) ? payload.openrouterModels : [];
        if (apinex.length === 0 && openrouter.length === 0) throw new Error("Nenhum provedor retornou modelos disponíveis.");
        if (!active) return;
        setAvailableModels(apinex);
        setOpenRouterModels(openrouter);
        setSelectedModel((current) => apinex.includes(current) || openrouter.includes(current)
          ? current
          : (apinex.includes(MODEL_CATALOG.defaultModel) || openrouter.includes(MODEL_CATALOG.defaultModel) ? MODEL_CATALOG.defaultModel : apinex[0] || openrouter[0] || ""));
        setModelsError("");
      })
      .catch((error) => { if (active) setModelsError(error instanceof Error ? error.message : "Falha ao carregar os catálogos de modelos."); })
      .finally(() => { if (active) setModelsLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (sessionStatus !== "authenticated" || !accountEmail) return;
    try {
      const rawSettings = localStorage.getItem(accountKey(accountEmail, "settings"));
      const parsedSettings = rawSettings ? JSON.parse(rawSettings) as Partial<FaruvoSettings> : {};
      setSettings({ ...DEFAULT_SETTINGS, ...parsedSettings, instructions: typeof parsedSettings.instructions === "string" ? parsedSettings.instructions.slice(0, 200) : "", personalities: Array.isArray(parsedSettings.personalities) ? parsedSettings.personalities.filter((item): item is FaruvoPersonality => !!item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string").slice(0, 2).map((item) => ({ ...item, name: item.name.slice(0, 40), instructions: item.instructions.slice(0, 12000) })) : [], activePersonalityId: typeof parsedSettings.activePersonalityId === "string" ? parsedSettings.activePersonalityId : "" });
      setPinnedChat(localStorage.getItem(accountKey(accountEmail, "pinned-chat")) === "true");
      const rawChats = localStorage.getItem(accountKey(accountEmail, "chats"));
      const parsedChats = rawChats ? JSON.parse(rawChats) : [];
      const validChats: SavedConversation[] = Array.isArray(parsedChats)
        ? parsedChats.filter((chat) => chat && typeof chat.id === "string" && Array.isArray(chat.messages))
        : [];
      const rawMessages = localStorage.getItem(accountKey(accountEmail, "messages"));
      const parsedMessages = rawMessages ? JSON.parse(rawMessages) : [];
      const routeMatch = window.location.pathname.match(/^\/c\/([^/]+)\/?$/);
      const routeChatId = routeMatch ? decodeURIComponent(routeMatch[1]) : "";
      if (validChats.length > 0) {
        setChatHistory(validChats);
        const routeChat = routeChatId ? validChats.find((chat) => chat.id === routeChatId && !chat.archived) : undefined;
        if (routeChat) {
          setActiveChatId(routeChat.id);
          setMessages(routeChat.messages);
          setMode(routeChat.mode || "chat");
        } else {
          if (routeChatId) window.history.replaceState({}, "", "/");
          setMessages([]);
          setActiveChatId(crypto.randomUUID());
          setMode(new URLSearchParams(window.location.search).get("mode") === "code" ? "code" : "chat");
        }
      } else {
        const legacyMessages = Array.isArray(parsedMessages) ? parsedMessages : [];
        if (legacyMessages.length > 0) {
          const legacyId = crypto.randomUUID();
          const firstUser = legacyMessages.find((message: ChatMessage) => message.role === "user");
          const legacyChat: SavedConversation = { id: legacyId, title: firstUser?.content.slice(0, 64) || "Conversa anterior", messages: legacyMessages, archived: false, updatedAt: Date.now(), mode: "chat" };
          setChatHistory([legacyChat]);
          if (routeChatId) {
            setMessages([]);
            setActiveChatId(crypto.randomUUID());
            window.history.replaceState({}, "", "/");
          } else {
            setMessages([]);
            setActiveChatId(crypto.randomUUID());
          }
        } else {
          setMessages([]);
          setActiveChatId(crypto.randomUUID());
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

  useEffect(() => {
    if (!accountEmail || loadedAccountEmail !== accountEmail) return;
    const handlePopState = () => {
      const match = window.location.pathname.match(/^\/c\/([^/]+)\/?$/);
      const id = match ? decodeURIComponent(match[1]) : "";
      if (!id) {
        setMessages([]);
        setActiveChatId(crypto.randomUUID());
        setReadOnly(false);
        setEvents([]);
        return;
      }
      const chat = chatHistory.find((item) => item.id === id && !item.archived);
      if (chat) {
        setMessages(chat.messages);
        setActiveChatId(chat.id);
        setMode(chat.mode || "chat");
        setReadOnly(false);
        setEvents([]);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [accountEmail, loadedAccountEmail, chatHistory]);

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
    window.history.pushState({}, "", `/c/${encodeURIComponent(chat.id)}`);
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
    window.history.pushState({}, "", "/");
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
    if ((!text && pendingAttachments.length === 0) || running) return;
    await sendMessageText(text, pendingAttachments);
  }

  async function sendMessageText(text: string, attachments: NonNullable<ChatMessage["attachments"]> = []) {
    if ((!text.trim() && attachments.length === 0) || running || readOnly) return;
    setPendingForm(null);

    const userMessage = createMessage("user", text, undefined, attachments);
    const assistantMessage = createMessage("assistant", "");
    const nextMessages = [...messages, userMessage];

    setMessages([...nextMessages, assistantMessage]);
    setPrompt("");
    setPendingAttachments([]);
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
          searchMode,
          selectedModel,
          preferences: {
            tone: settings.tone,
            emojiFrequency: settings.emojiFrequency,
            instructions: settings.instructions.slice(0, 200),
            detail: settings.detail,
            personality: settings.personalities.find((item) => item.id === settings.activePersonalityId)?.instructions || "",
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
      let streamedText = "";
      let receivedForm = false;

      const processFrame = (frame: string) => {
        const dataLine = frame.split(/\r?\n/).find((line) => line.startsWith("data:"));
        if (!dataLine) return;

        let payload: ChatStreamEvent;
        try {
          payload = JSON.parse(dataLine.slice(5).trim()) as ChatStreamEvent;
        } catch {
          return;
        }

        if (payload.type === "form" && payload.form) {
          receivedForm = true;
          setPendingForm(payload.form);
        } else if (payload.type === "activity" && payload.event) {
          updateActivity(payload.event);
        } else if (payload.type === "token" && payload.token) {
          streamedText += payload.token;
          setMessages((current) => current.map((message) =>
            message.id === assistantMessage.id
              ? { ...message, content: streamedText }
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
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";
        for (const frame of frames) processFrame(frame);
      }
      buffer += decoder.decode();
      if (buffer.trim()) processFrame(buffer);

      if (!streamedText.trim() && !receivedForm) {
        setMessages((current) => current.filter((message) => message.id !== assistantMessage.id));
        setError("A resposta terminou sem conteúdo. Tente enviar a mensagem novamente.");
      }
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
    if (event.key !== "Enter") return;
    const isMobileKeyboard = window.matchMedia("(max-width: 700px), (pointer: coarse)").matches;
    if (isMobileKeyboard || event.shiftKey) return;
    event.preventDefault();
    void sendMessage();
  }

  async function handleAttachmentSelection(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (selected.length === 0) return;

    const maxPerMessage = 3 * 1024 * 1024;
    const currentSize = pendingAttachments.reduce((sum, file) => sum + file.size, 0);
    const allowedExtensions = /\.(md|json|csv|xml|ya?ml|js|jsx|ts|tsx|py|lua|html|css|sql|log|txt|toml|ini|sh|java|kt|c|cpp|h|hpp|go|rs|rb|php|svg)$/i;
    const accepted = selected.filter((file) =>
      file.type.startsWith("image/") || file.type === "application/pdf" ||
      file.type.startsWith("text/") || allowedExtensions.test(file.name)
    );

    if (accepted.length !== selected.length) {
      setError("Alguns arquivos não são compatíveis. Envie imagens, PDFs ou arquivos de texto e código.");
    }

    const next = [...pendingAttachments];
    let totalSize = currentSize;
    for (const file of accepted) {
      if (file.size <= 0 || file.size > maxPerMessage) {
        setError("Cada arquivo pode ter no máximo 3 MB nesta versão.");
        continue;
      }
      if (totalSize + file.size > maxPerMessage) {
        setError("O limite atual é 3 MB de anexos por mensagem nesta versão.");
        break;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Falha ao ler arquivo."));
        reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
        reader.readAsDataURL(file);
      }).catch(() => "");
      if (!dataUrl) {
        setError("Não foi possível ler " + file.name + ".");
        continue;
      }
      next.push({ id: crypto.randomUUID(), name: file.name, mimeType: file.type || "text/plain", size: file.size, dataUrl });
      totalSize += file.size;
    }
    setPendingAttachments(next);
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
          <a className="nav-link" href="/studio"><Gamepad2 size={17} /> Game Studio</a>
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
            {session && <button className="profile-settings" type="button" aria-label="Configurações" title="Configurações" onClick={() => { setSettingsTab("personalization"); setSettingsSearch(""); setSettingsOpen(true); setProfileMenuOpen(false); }}>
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
              <div className="settings-heading-copy"><span>FARUVO / PREFERÊNCIAS</span><h2 id="settings-title">Configurações</h2></div>
              <button className="icon-button" type="button" aria-label="Fechar configurações" onClick={() => setSettingsOpen(false)}><X size={19} /></button>
            </header>
            <div className="settings-layout">
              <nav className="settings-tabs" aria-label="Categorias de configurações">
                <div className="settings-nav-label">PREFERÊNCIAS</div>
                <button type="button" className={"settings-tab" + (settingsTab === "personalization" ? " active" : "")} onClick={() => setSettingsTab("personalization")}><SlidersHorizontal size={17} /><span>Personalização</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "account" ? " active" : "")} onClick={() => setSettingsTab("account")}><UserRound size={17} /><span>Conta e perfil</span></button>
                <div className="settings-nav-label">SEGURANÇA E DADOS</div>
                <button type="button" className={"settings-tab" + (settingsTab === "security" ? " active" : "")} onClick={() => setSettingsTab("security")}><LockKeyhole size={17} /><span>Segurança e login</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "privacy" ? " active" : "")} onClick={() => setSettingsTab("privacy")}><ShieldCheck size={17} /><span>Privacidade e dados</span></button>
                <button type="button" className={"settings-tab" + (settingsTab === "archived" ? " active" : "")} onClick={() => { setSettingsTab("archived"); setShowDeleteArchivedConfirm(false); setConfirmDeleteArchived(false); }}><Archive size={17} /><span>Conversas arquivadas</span></button>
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
                <div className="settings-section personality-section">
                  <div className="settings-section-title"><UserRound size={16} /><div><strong>Personalizadas</strong><small>Crie até duas formas diferentes de o Faruvo agir e responder.</small></div></div>
                  <div className="personality-list">
                    {settings.personalities.map((personality) => <div className={"personality-item" + (settings.activePersonalityId === personality.id ? " selected" : "")} key={personality.id}>
                      <label><input type="radio" name="active-personality" checked={settings.activePersonalityId === personality.id} onChange={() => setSettings((current) => ({ ...current, activePersonalityId: personality.id }))} /><span><strong>{personality.name}</strong><small>{personality.instructions.slice(0, 100) || "Sem instruções"}</small></span></label>
                      <div className="personality-actions">
                        <button type="button" className="icon-button" title="Editar personalização" onClick={() => { setEditingPersonalityId(personality.id); setPersonalityName(personality.name); setPersonalityInstructions(personality.instructions); }}><Pencil size={15}/></button>
                        <button type="button" className="icon-button" title="Exportar personalização" onClick={() => { const blob = new Blob([JSON.stringify({ format: "faruvo-personality", version: 1, name: personality.name, instructions: personality.instructions }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = personality.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".faruvo.json"; a.click(); URL.revokeObjectURL(url); }}><Download size={15}/></button>
                        <button type="button" className="icon-button" title="Excluir personalização" onClick={() => setSettings((current) => ({ ...current, personalities: current.personalities.filter((item) => item.id !== personality.id), activePersonalityId: current.activePersonalityId === personality.id ? "" : current.activePersonalityId }))}><Trash2 size={15}/></button>
                      </div>
                    </div>)}
                  </div>
                  {settings.personalities.length < 2 && <button type="button" className="personality-add" onClick={() => { setEditingPersonalityId("new"); setPersonalityName(""); setPersonalityInstructions(""); }}><Plus size={15}/> Criar personalização</button>}
                  <button type="button" className="personality-import" onClick={() => personalityFileRef.current?.click()}><Download size={15}/> Importar instruções de arquivo (.json, .txt ou .md)</button>
                  <input ref={personalityFileRef} hidden type="file" accept=".json,.txt,.md,application/json,text/plain,text/markdown" onChange={async (event) => {
                    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
                    try {
                      const text = await file.text(); let name = file.name.replace(/\.[^.]+$/, "").slice(0, 40); let instructions = text;
                      if (file.name.toLowerCase().endsWith(".json")) { const data = JSON.parse(text) as { name?: unknown; instructions?: unknown; content?: unknown; format?: unknown }; if (data.format && data.format !== "faruvo-personality") throw new Error("Esse arquivo não é uma personalidade Faruvo."); name = typeof data.name === "string" ? data.name.slice(0, 40) : name; instructions = typeof data.instructions === "string" ? data.instructions : typeof data.content === "string" ? data.content : ""; }
                      if (!instructions.trim()) throw new Error("O arquivo não contém instruções.");
                      setSettings((current) => { const existing = current.personalities.find((item) => item.name.toLowerCase() === name.toLowerCase()); if (!existing && current.personalities.length >= 2) { setPersonalityNotice("Você já atingiu o limite de duas personalidades. Exclua uma para importar."); return current; } const item = { id: existing?.id || crypto.randomUUID(), name, instructions: instructions.slice(0, 12000) }; return { ...current, personalities: existing ? current.personalities.map((p) => p.id === existing.id ? item : p) : [...current.personalities, item], activePersonalityId: item.id }; });
                      setPersonalityNotice("Personalidade importada e ativada.");
                    } catch (error) { setPersonalityNotice(error instanceof Error ? error.message : "Não foi possível importar o arquivo."); }
                  }}/>
                  {personalityNotice && <small className="settings-note">{personalityNotice}</small>}
                  {editingPersonalityId && <div className="personality-editor">
                    <label className="settings-field"><span>Nome</span><input value={personalityName} maxLength={40} onChange={(event) => setPersonalityName(event.target.value)} placeholder="Ex.: Mentor de programação"/></label>
                    <label className="settings-field"><span>Instruções personalizadas</span><textarea value={personalityInstructions} onChange={(event) => setPersonalityInstructions(event.target.value)} rows={7} maxLength={12000} placeholder="Descreva o jeito de falar, comportamento, nível de detalhe, preferências e como deve ajudar..."/></label>
                    <small className="settings-counter">{personalityInstructions.length}/12000 caracteres</small>
                    <div className="personality-editor-actions"><button type="button" onClick={() => setEditingPersonalityId(null)}>Cancelar</button><button type="button" disabled={!personalityName.trim() || !personalityInstructions.trim()} onClick={() => { const item = { id: editingPersonalityId === "new" ? crypto.randomUUID() : editingPersonalityId, name: personalityName.trim(), instructions: personalityInstructions.trim() }; setSettings((current) => ({ ...current, personalities: editingPersonalityId === "new" ? [...current.personalities, item].slice(0, 2) : current.personalities.map((p) => p.id === item.id ? item : p), activePersonalityId: item.id })); setEditingPersonalityId(null); }}>Salvar personalização</button></div>
                  </div>}
                  <p className="settings-note">Somente uma personalidade fica ativa por vez. As instruções são enviadas junto às preferências do chat e não substituem as regras de segurança.</p>
                </div>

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
            <footer className="settings-footer">
              <span>Suas alterações são salvas automaticamente neste navegador.</span>
              <button type="button" onClick={() => setSettingsOpen(false)}>Concluir</button>
            </footer>
          </section>
        </div>
      )}
      <section className="chat-area">
        <header className="topbar">
          <button className="icon-button menu-toggle" aria-label="Abrir menu" onClick={() => { if (window.matchMedia("(max-width: 700px)").matches) setSidebarOpen(true); else setSidebarCollapsed((value) => !value); }}><Menu size={20} /></button>
          <div className="model-button" aria-label={mode === "code" ? "Faruvo Code" : "Faruvo"}>{mode === "code" ? "Faruvo Code" : "Faruvo"}</div>
          {mode === "code" && <button className="files-tab-button studio-open-button" type="button" onClick={() => setStudioOpen(true)}><Code2 size={15} /> Studio</button>}
          {collectGeneratedFiles(messages).length > 0 && <button className="files-tab-button" type="button" onClick={() => setFilesPanelOpen(true)}><FileText size={15} /> Arquivos <span>{collectGeneratedFiles(messages).length}</span></button>}
        </header>

        <div className="conversation">
          {messages.length === 0 ? (
            <div className="welcome-block">
              <h1>{mode === "code" ? "O que vamos construir?" : "Em que posso ajudar?"}</h1>
              <p>{mode === "code" ? "Programação, arquitetura, interfaces e protótipos interativos." : "Escolha uma ideia para começar ou escreva sua própria mensagem."}</p>
              <div className="starter-ideas" aria-label="Sugestões para começar">
                {starterIdeas[mode].map((idea) => (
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
                        message.role === "assistant" ? <CodeResult content={message.content} /> : <MarkdownContent content={message.content} />
                      ) : null}
                    </div>
                    {message.role === "user" && message.attachments && message.attachments.length > 0 && <div className="message-attachments">{message.attachments.map((file) => <div className="message-attachment" key={file.id}><FileText size={14} /><span title={file.name}>{file.name}</span><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small></div>)}</div>}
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
              {pendingAttachments.length > 0 && <div className="pending-attachments">{pendingAttachments.map((file) => <div className="pending-attachment" key={file.id}><FileText size={14} /><span title={file.name}>{file.name}</span><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small><button type="button" onClick={() => setPendingAttachments((current) => current.filter((item) => item.id !== file.id))} aria-label={"Remover " + file.name}><X size={13} /></button></div>)}</div>}
              {!readOnly && <div className="composer-toolbar">
                <div className="composer-actions">
                  <input ref={fileInputRef} className="attachment-input" type="file" multiple accept="image/*,application/pdf,text/*,.md,.json,.csv,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.lua,.html,.css,.sql,.log,.toml,.ini,.sh,.java,.kt,.c,.cpp,.h,.hpp,.go,.rs,.rb,.php,.svg" onChange={handleAttachmentSelection} />
                  <button className="composer-icon" type="button" aria-label="Anexar arquivos ou fotos" title="Anexar arquivos ou fotos" onClick={() => fileInputRef.current?.click()}>
                    <Paperclip size={18} />
                  </button>
                </div>
                <div className="composer-model-picker">
                  {sessionStatus === "authenticated" ? (
                    <select
                      aria-label="Modelo de IA"
                      title={modelsError || "Selecionar modelo de IA"}
                      value={selectedModel}
                      onChange={(event) => setSelectedModel(event.target.value)}
                      disabled={modelsLoading || (availableModels.length === 0 && openRouterModels.length === 0) || running}
                    >
                      {availableModels.length > 0 && <optgroup label={MODEL_CATALOG.providers.apinex.label + " · Modelos ativos"}>
                        {availableModels.map((modelId) => <option key={modelId} value={modelId}>{modelId}</option>)}
                      </optgroup>}
                      {openRouterModels.length > 0 && <optgroup label={MODEL_CATALOG.providers.openrouter.label + " · Modelos ativos"}>
                        {openRouterModels.map((modelId) => <option key={modelId} value={modelId}>{modelId}</option>)}
                      </optgroup>}
                      <optgroup label="Em desenvolvimento"><option value={MODEL_CATALOG.upcoming.id} disabled>{MODEL_CATALOG.upcoming.name} · {MODEL_CATALOG.upcoming.status}</option></optgroup>
                      {availableModels.length === 0 && openRouterModels.length === 0 && <option value="">{modelsLoading ? "Carregando catálogo…" : "Catálogo temporariamente indisponível"}</option>}
                    </select>
                  ) : (
                    <div className="model-readonly" title="Catálogo ativo em modo somente leitura">
                      <select aria-label="Catálogo de modelos ativos" value={selectedModel} disabled>
                        {availableModels.length > 0 && <optgroup label="APINex · Ativos">{availableModels.map((modelId) => <option key={modelId} value={modelId}>{modelId}</option>)}</optgroup>}
                        {openRouterModels.length > 0 && <optgroup label="OpenRouter · Ativos">{openRouterModels.map((modelId) => <option key={modelId} value={modelId}>{modelId}</option>)}</optgroup>}
                        {modelsLoading && <option value={selectedModel}>Consultando catálogo…</option>}
                        {!modelsLoading && availableModels.length === 0 && openRouterModels.length === 0 && <option value={selectedModel}>Catálogo indisponível</option>}
                      </select>
                      <LockKeyhole size={12} /><span>Entre para trocar</span>
                    </div>
                  )}
                  {sessionStatus === "authenticated" && <ChevronDown size={13} aria-hidden="true" />}
                </div>
                {running ? (
                  <button className="send-button stop-button" type="button" onClick={stopGeneration} aria-label="Parar geração">
                    <Square size={14} />
                  </button>
                ) : (
                  <button className="send-button" type="submit" disabled={!prompt.trim() && pendingAttachments.length === 0} aria-label="Enviar mensagem">
                    <ArrowUp size={18} />
                  </button>
                )}
              </div>}
            </form>
            <div className="composer-footnote">O Faruvo pode cometer erros. Verifique informações importantes.</div>
          </div>
        </div>
        {filesPanelOpen && <GeneratedFilesPanel messages={messages} onClose={() => setFilesPanelOpen(false)} />}
        {studioOpen && <StudioWorkspace onClose={() => setStudioOpen(false)} />}
      </section>
    </main>
  );
}