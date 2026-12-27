"use client";

import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { ArrowLeft, ArrowUp, Check, Download, FileText, GraduationCap, ImagePlus, Plus, Search, Trash2, Upload, X, Square } from "lucide-react";
import { MarkdownContent } from "@/components/markdown-content";
import { EvaluationCard } from "@/components/evaluation-card";
import { TrainingPreview } from "@/components/training-preview";
import { FAV_LUNAR_MODEL_ID } from "@/lib/ai/fav-lunar";
import { isFaruvoAdmin } from "@/lib/auth/admin";

type DatasetEntry = {
  id: string;
  prompt: string;
  answer: string;
  expectedAnswer: string;
  category: string;
  notes: string;
  createdAt: number;
};

type TrainingMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sourcePrompt?: string;
  approved?: boolean;
  attachments?: Array<{ id: string; name: string; mimeType: string; size: number; dataUrl: string }>;
};


function isSupportedFile(file: File) {
  const name = file.name.toLowerCase();
  const extensions = [".md", ".json", ".csv", ".xml", ".yaml", ".yml", ".js", ".jsx", ".ts", ".tsx", ".py", ".lua", ".html", ".css", ".sql", ".log", ".txt", ".toml", ".ini", ".sh", ".java", ".kt", ".c", ".cpp", ".h", ".hpp", ".go", ".rs", ".rb", ".php", ".svg"];
  return file.type.startsWith("text/") || file.type.startsWith("image/") || file.type === "application/pdf" ||
    file.type.startsWith("video/") || extensions.some((extension) => name.endsWith(extension));
}

const MAX_FILES = 16;
const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

function formatTimestamp(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
}

async function extractVideoFrames(file: File): Promise<File[]> {
  if (file.size > MAX_VIDEO_BYTES) throw new Error(file.name + " excede o limite de 100 MB por vídeo.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Não foi possível abrir o vídeo " + file.name + "."));
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("Duração inválida no vídeo " + file.name + ".");
    const duration = video.duration;
    const frameCount = Math.min(12, Math.max(1, Math.ceil(duration / 5)));
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível processar os frames do vídeo.");
    const frames: File[] = [];
    const timestamps: string[] = [];
    for (let index = 0; index < frameCount; index++) {
      const timestamp = frameCount === 1 ? 0 : (duration * index) / (frameCount - 1);
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.onerror = () => reject(new Error("Falha ao extrair um frame de " + file.name + "."));
        video.currentTime = Math.min(timestamp, Math.max(0, duration - 0.05));
      });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.68));
      if (!blob) throw new Error("Não foi possível converter um frame de " + file.name + ".");
      const stamp = formatTimestamp(timestamp);
      timestamps.push(stamp);
      frames.push(new File([blob], file.name.replace(/\.[^.]+$/, "") + "_" + stamp.replace(":", "-") + ".jpg", { type: "image/jpeg" }));
    }
    const metadata = [
      "Vídeo original: " + file.name,
      "Duração detectada pelo navegador: " + duration.toFixed(2) + " segundos (" + formatTimestamp(duration) + ").",
      "Frames extraídos em: " + timestamps.join(", ") + ".",
      "Os frames são amostras do vídeo, não uma reprodução contínua. Use os timestamps para localizar cenas e informe quando uma estimativa for aproximada."
    ].join("\n");
    frames.push(new File([metadata], file.name + ".video-info.txt", { type: "text/plain" }));
    return frames;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Falha ao ler arquivo."));
    reader.onerror = () => reject(new Error("Não foi possível ler " + file.name + "."));
    reader.readAsDataURL(file);
  });
}

export default function TrainingPage() {
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin = isFaruvoAdmin(session?.user?.email);
  const datasetKey = isAdmin && session?.user?.email ? `faruvo:training-dataset:v1:${encodeURIComponent(session.user.email.toLowerCase())}` : "";
  const [entries, setEntries] = useState<DatasetEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadedDatasetKey, setLoadedDatasetKey] = useState("");
  const [search, setSearch] = useState("");
  const [messages, setMessages] = useState<TrainingMessage[]>([]);
  const [input, setInput] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [activePrompt, setActivePrompt] = useState("");
  const [controller, setController] = useState<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sessionStatus !== "authenticated" || !isAdmin || !datasetKey) return;
    try {
      const parsed = JSON.parse(localStorage.getItem(datasetKey) || "[]");
      if (Array.isArray(parsed)) setEntries(parsed.map((item) => ({
        ...item,
        expectedAnswer: typeof item.expectedAnswer === "string" ? item.expectedAnswer : "",
        answer: typeof item.answer === "string" ? item.answer : "",
      })));
    } catch {
      setFeedback("Não foi possível ler o Dataset salvo neste navegador.");
    } finally {
      setLoaded(true);
      setLoadedDatasetKey(datasetKey);
    }
  }, [datasetKey, sessionStatus, isAdmin]);

  useEffect(() => {
    if (sessionStatus === "authenticated" && isAdmin && datasetKey && loaded && loadedDatasetKey === datasetKey) {
      try {
        localStorage.setItem(datasetKey, JSON.stringify(entries));
      } catch {
        setFeedback("Não foi possível salvar o Dataset. Verifique o espaço disponível neste navegador.");
      }
    }
  }, [entries, loaded, loadedDatasetKey, datasetKey, sessionStatus, isAdmin]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    if (!query) return entries;
    return entries.filter((entry) =>
      [entry.prompt, entry.answer, entry.expectedAnswer, entry.category, entry.notes]
        .join(" ").toLocaleLowerCase("pt-BR").includes(query)
    );
  }, [entries, search]);

  function newTrainingChat() {
    if (running) return;
    setMessages([]);
    setActivePrompt("");
    setInput("");
    setSelectedFiles([]);
    setError("");
    setFeedback("");
  }

  async function sendMessage(event?: FormEvent, overrideText?: string, correctionOriginal?: string) {
    event?.preventDefault();
    if (sessionStatus !== "authenticated" || !isAdmin || !session?.user?.email) return;
    const text = (overrideText ?? input).trim();
    if ((!text && selectedFiles.length === 0) || running) return;

    const isFirst = !activePrompt;
    const originalPrompt = correctionOriginal || activePrompt || text || "Analise os arquivos anexados.";
    if (isFirst) setActivePrompt(text);

    const attachments = await Promise.all(selectedFiles.map(async (file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      dataUrl: await readFileAsDataUrl(file),
    })));
    const userMessage: TrainingMessage = { id: crypto.randomUUID(), role: "user", content: text, attachments };
    const assistantMessage: TrainingMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      sourcePrompt: originalPrompt,
    };
    const next = [...messages, userMessage];
    setMessages([...next, assistantMessage]);
    setInput("");
    setSelectedFiles([]);
    setError("");
    setFeedback("");
    setRunning(true);

    const abort = new AbortController();
    setController(abort);

    try {
      const trainingExamples = entries
        .filter((item) => item.prompt.trim() && item.expectedAnswer.trim())
        .slice(0, 40)
        .map((item) => ({ prompt: item.prompt, expectedAnswer: item.expectedAnswer, category: item.category || "Geral" }));

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "training",
          messages: next.map((item) => ({ id: item.id, role: item.role, content: item.content, attachments: item.attachments, createdAt: Date.now() })),
          trainingExamples,
          selectedModel: FAV_LUNAR_MODEL_ID,
        }),
        signal: abort.signal,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error || "Não foi possível iniciar a conversa.");
      }
      if (!response.body) throw new Error("O servidor não retornou a resposta.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const processFrame = (frame: string) => {
        const line = frame.split("\n").find((part) => part.startsWith("data:"));
        if (!line) return;
        let payload: { type?: string; token?: string; message?: string };
        try { payload = JSON.parse(line.slice(5).trim()); } catch { return; }
        if (payload.type === "token" && payload.token) {
          setMessages((current) => current.map((item) => item.id === assistantMessage.id
            ? { ...item, content: item.content + payload.token }
            : item));
        } else if (payload.type === "error") {
          throw new Error(payload.message || "Ocorreu um erro ao gerar a resposta.");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";
        frames.forEach(processFrame);
      }
      if (buffer.trim()) processFrame(buffer);
      setMessages((current) => current.filter((item) => item.id !== assistantMessage.id || item.content.length > 0));
    } catch (caught) {
      setMessages((current) => current.filter((item) => item.id !== assistantMessage.id || item.content.length > 0));
      if (!abort.signal.aborted) setError(caught instanceof Error ? caught.message : "Falha ao conversar com o Faruvo.");
    } finally {
      setRunning(false);
      setController(null);
    }
  }

  function approveAnswer(message: TrainingMessage) {
    if (!message.content.trim() || !message.sourcePrompt) return;
    const alreadySaved = entries.some((entry) => entry.prompt === message.sourcePrompt && entry.expectedAnswer === message.content);
    if (alreadySaved) {
      setFeedback("Esta resposta já está aprovada no Dataset.");
      return;
    }
    setEntries((current) => [{
      id: crypto.randomUUID(),
      prompt: message.sourcePrompt!,
      answer: "",
      expectedAnswer: message.content,
      category: "Geral",
      notes: "Resposta aprovada a partir do AI Training.",
      createdAt: Date.now(),
    }, ...current]);
    setMessages((current) => current.map((item) => item.id === message.id ? { ...item, approved: true } : item));
    setFeedback("Resposta aprovada e adicionada ao Dataset. Ela poderá orientar conversas futuras.");
  }

  function removeEntry(id: string) {
    setEntries((current) => current.filter((entry) => entry.id !== id));
  }

  function exportDataset() {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "faruvo-dataset.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function importDataset(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("O arquivo precisa conter uma lista de exemplos.");
      const valid = parsed.filter((item) => item && typeof item.prompt === "string" && typeof item.id === "string");
      setEntries((current) => [...valid.map((item) => ({
        id: item.id,
        prompt: item.prompt,
        answer: typeof item.answer === "string" ? item.answer : "",
        expectedAnswer: typeof item.expectedAnswer === "string" ? item.expectedAnswer : "",
        category: typeof item.category === "string" ? item.category : "Geral",
        notes: typeof item.notes === "string" ? item.notes : "",
        createdAt: typeof item.createdAt === "number" ? item.createdAt : Date.now(),
      })), ...current]);
      setFeedback(valid.length ? valid.length + " exemplo(s) importado(s)." : "Nenhum exemplo válido encontrado.");
    } catch (caught) {
      setFeedback(caught instanceof Error ? caught.message : "Arquivo de Dataset inválido.");
    } finally {
      event.target.value = "";
    }
  }

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(event.target.files || []);
    event.target.value = "";
    if (!incoming.length) return;
    setError("");
    const processed: File[] = [];
    try {
      for (const file of incoming) {
        if (!isSupportedFile(file)) {
          throw new Error("Formato não suportado: " + file.name + ".");
        }
        if (file.type.startsWith("video/")) {
          const frames = await extractVideoFrames(file);
          processed.push(...frames);
        } else {
          if (file.size > 3 * 1024 * 1024) throw new Error(file.name + " excede 3 MB.");
          processed.push(file);
        }
      }
      setSelectedFiles((current) => {
        const combined = [...current, ...processed];
        if (combined.length > MAX_FILES) {
          setError("Você pode enviar até " + MAX_FILES + " anexos processados por mensagem.");
          return current;
        }
        if (combined.reduce((total, file) => total + file.size, 0) > MAX_TOTAL_BYTES) {
          setError("Os anexos processados ultrapassam 3 MB. Remova alguns arquivos ou reduza a quantidade de frames.");
          return current;
        }
        return combined;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível processar os arquivos.");
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  if (sessionStatus === "loading") return <main className="training-page"><section className="training-panel" style={{ maxWidth: 520, margin: "12vh auto", textAlign: "center" }}><p>Verificando sua sessão…</p></section></main>;
  if (sessionStatus !== "authenticated" || !session?.user?.email) return <main className="training-page"><section className="training-panel" style={{ maxWidth: 520, margin: "12vh auto", textAlign: "center", padding: 32 }}><GraduationCap size={28} /><h1 style={{ marginTop: 16 }}>AI Training — acesso restrito</h1><p style={{ marginTop: 10 }}>Esta área é exclusiva para administradores do Faruvo. Entre com uma das contas autorizadas para continuar.</p><button type="button" className="dataset-new-chat" style={{ margin: "22px auto 0" }} onClick={() => void signIn("google")}>Entrar com Google</button><Link href="/" style={{ display: "inline-block", marginTop: 16 }}>Voltar ao Faruvo</Link></section></main>;
  if (!isAdmin) return <main className="training-page"><section className="training-panel" style={{ maxWidth: 520, margin: "12vh auto", textAlign: "center", padding: 32 }}><GraduationCap size={28} /><h1 style={{ marginTop: 16 }}>Acesso exclusivo para administradores</h1><p style={{ marginTop: 10 }}>A conta conectada não possui permissão para acessar o AI Training. Use uma das contas administrativas autorizadas do Faruvo.</p><Link href="/" className="dataset-new-chat" style={{ display: "inline-flex", margin: "22px auto 0", textDecoration: "none" }}>Voltar ao Faruvo</Link></section></main>;


  return (
    <main className="training-page">
      <header className="training-topbar">
        <Link href="/" className="training-back"><ArrowLeft size={17} /> Voltar ao chat</Link>
        <span>Faruvo / AI Training</span>
      </header>
      <div className="training-content">
        <div className="training-title-row">
          <div>
            <div className="training-eyebrow"><GraduationCap size={15} /> FARUVO AI</div>
            <h1>AI Training</h1>
            <p>Treine o perfil Fav Lunar-4.0 com conversas, correções e exemplos aprovados.</p>
          </div>
          <div className="dataset-count"><strong>Fav Lunar-4.0</strong><span>modelo em treinamento</span></div><div className="dataset-count"><strong>{entries.length}</strong><span>exemplos no Dataset</span></div>
        </div>

        <div className="training-notice">
          <strong>Como o treinamento funciona</strong>
          <p>O Fav Lunar-4.0 usa os exemplos aprovados deste Dataset como aprendizado por contexto. Corrija uma resposta, peça uma nova versão e aprove o resultado para ensinar o perfil. Os dados ficam salvos neste navegador e orientam as respostas quando forem relevantes. Isso ainda não altera os pesos internos de um LLM.</p>
        </div>

        <section className="training-panel training-chat-panel">
          <div className="training-panel-heading">
            <div><h2>Conversa de treinamento</h2><p>Teste o Faruvo e ensine com correções reais.</p></div>
            <button type="button" className="dataset-new-chat" onClick={newTrainingChat} disabled={running}><Plus size={14} /> Nova conversa</button>
          </div>

          {messages.length === 0 ? (
            <div className="dataset-empty"><GraduationCap size={24} /><strong>Comece uma conversa</strong><span>Teste programação, design e qualidade das respostas; avalie e corrija os resultados aqui.</span></div>
          ) : (
            <div className="training-chat-messages">
              {messages.map((message) => (
                <article className={"training-chat-message " + message.role} key={message.id}>
                  <div className="training-chat-role">{message.role === "user" ? "Você" : "Faruvo"}</div>
                  <div className="training-chat-content">
                    {message.attachments?.map((file) => <div className="training-message-file" key={file.id}><FileText size={15} /><span>{file.name}</span></div>)}
                    {message.content && <MarkdownContent content={message.content} />}
                    {message.content && message.role === "assistant" && <TrainingPreview content={message.content} />}
                    {message.content && message.role === "assistant" && message.sourcePrompt && (
                      <EvaluationCard prompt={message.sourcePrompt} answer={message.content} disabled={running}
                        onCorrect={(correctionPrompt, originalPrompt) => void sendMessage(undefined, correctionPrompt, originalPrompt)} />
                    )}
                    {!message.content && message.role === "assistant" && <span className="training-generating">Gerando resposta...</span>}
                  </div>
                  {message.role === "assistant" && message.content && (
                    <button type="button" className="training-approve" onClick={() => approveAnswer(message)} disabled={message.approved}>
                      {message.approved ? <Check size={14} /> : <GraduationCap size={14} />}
                      {message.approved ? "Aprovada no Dataset" : "Aprovar como resposta ideal"}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}

          {error && <p className="training-feedback" role="alert">{error}</p>}
          {feedback && <p className="training-feedback training-success" role="status">{feedback}</p>}
          <form className="training-chat-composer" onSubmit={sendMessage}>
            <input ref={fileInputRef} type="file" multiple hidden accept="image/*,video/*,application/pdf,text/*,.md,.json,.csv,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.lua,.html,.css,.sql,.log,.txt,.toml,.ini,.sh,.java,.kt,.c,.cpp,.h,.hpp,.go,.rs,.rb,.php" onChange={addFiles} />
            <div className="training-composer-main">
              <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={handleKeyDown} rows={2} placeholder="Envie uma mensagem ao Faruvo. Para corrigir, explique o que ficou errado..." disabled={running} />
              <button type="button" className="training-attach" onClick={() => fileInputRef.current?.click()} disabled={running} aria-label="Anexar arquivos"><ImagePlus size={17} /></button>
              {running ? (
                <button type="button" className="training-send" onClick={() => controller?.abort()} aria-label="Parar geração"><Square size={15} /></button>
              ) : (
                <button type="submit" className="training-send" disabled={!input.trim() && selectedFiles.length === 0} aria-label="Enviar mensagem"><ArrowUp size={18} /></button>
              )}
            </div>
            {selectedFiles.length > 0 && <div className="training-selected-files">{selectedFiles.map((file, index) => <span key={file.name + index}>{file.name}<button type="button" onClick={() => setSelectedFiles((current) => current.filter((_, i) => i !== index))} aria-label={"Remover " + file.name}><X size={12} /></button></span>)}</div>}
          </form>
          <p className="training-chat-hint">Até 12 anexos por mensagem e 3 MB após processamento. Imagens são analisadas visualmente; vídeos de até 100 MB são convertidos em até 12 frames com timestamps. · Enter envia · Shift + Enter quebra linha.</p>
        </section>

        <section className="training-panel dataset-panel">
          <div className="training-panel-heading">
            <div><h2>Dataset aprovado</h2><p>Exemplos que o Faruvo poderá consultar em conversas futuras.</p></div>
            <div className="dataset-tools">
              <button type="button" onClick={exportDataset} disabled={!entries.length} title="Exportar Dataset"><Download size={15} /></button>
              <label title="Importar Dataset"><Upload size={15} /><input type="file" accept="application/json,.json" onChange={importDataset} /></label>
            </div>
          </div>
          <div className="dataset-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar exemplos..." /></div>
          {filtered.length === 0 ? (
            <div className="dataset-empty"><GraduationCap size={24} /><strong>Nenhum exemplo encontrado</strong><span>Converse com o Faruvo e aprove uma resposta para começar.</span></div>
          ) : (
            <div className="dataset-list">
              {filtered.map((entry) => (
                <article className="dataset-entry" key={entry.id}>
                  <div className="dataset-entry-top"><span>{entry.category || "Geral"}</span><button type="button" onClick={() => removeEntry(entry.id)} aria-label="Excluir exemplo"><Trash2 size={14} /></button></div>
                  <strong className="dataset-question">{entry.prompt}</strong>
                  {entry.answer && <p className="dataset-original"><b>Resposta original:</b> {entry.answer.slice(0, 280)}{entry.answer.length > 280 ? "…" : ""}</p>}
                  <div className="dataset-approved-answer"><b>Resposta aprovada</b><MarkdownContent content={entry.expectedAnswer || "Sem resposta de referência."} /></div>
                  <small>{new Date(entry.createdAt).toLocaleString("pt-BR")}</small>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <div ref={bottomRef} />
    </main>
  );
}
