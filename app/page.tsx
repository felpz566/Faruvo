"use client";

import { useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  FileText,
  Globe2,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { LiveActivity } from "@/components/live-activity";
import type { ActivityEvent } from "@/types/activity";

const initialChats = [
  "Ideias para meu aplicativo",
  "Comparação de tecnologias",
  "Planejamento do projeto",
];

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [showTools, setShowTools] = useState(false);

  async function runPreview() {
    if (running) return;
    setRunning(true);
    setEvents([]);

    const steps: Omit<ActivityEvent, "id" | "timestamp">[] = [
      { type: "searching", message: "Pesquisando na web", detail: "Consultando fontes relevantes e documentação oficial.", status: "running" },
      { type: "reading", message: "Analisando informações", detail: "Lendo e comparando os materiais encontrados.", status: "running" },
      { type: "generating", message: "Preparando a resposta", detail: "Organizando os resultados para apresentar uma resposta clara.", status: "running" },
      { type: "completed", message: "Pesquisa concluída", detail: "Todas as etapas da demonstração foram finalizadas.", status: "completed" },
    ];

    for (let index = 0; index < steps.length; index++) {
      await new Promise((resolve) => setTimeout(resolve, 1150));
      const step = steps[index];
      setEvents((current) => [
        ...current.map((event) => event.status === "running" ? { ...event, status: "completed" as const } : event),
        { ...step, id: `preview-${index}`, timestamp: Date.now() },
      ]);
    }

    setRunning(false);
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-mark">f</div>
          <span>Faruvo</span>
          <button className="icon-button sidebar-toggle" aria-label="Recolher menu"><MoreHorizontal size={19} /></button>
        </div>

        <button className="new-chat"><Plus size={17} /> Nova conversa</button>

        <nav className="main-nav" aria-label="Navegação principal">
          <a className="nav-link active" href="#"><MessageSquare size={17} /> Chat</a>
          <a className="nav-link" href="#"><Search size={17} /> Pesquisa</a>
          <a className="nav-link" href="#"><Code2 size={17} /> Code</a>
          <a className="nav-link" href="#"><FileText size={17} /> Arquivos</a>
        </nav>

        <div className="recent-section">
          <span className="section-label">Recentes</span>
          {initialChats.map((chat) => (
            <button className="recent-chat" key={chat} title={chat}>{chat}</button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <button className="profile-button">
            <div className="avatar">F</div>
            <span className="profile-copy"><strong>Meu perfil</strong><small>Plano gratuito</small></span>
            <Settings size={18} />
          </button>
        </div>
      </aside>

      <section className="chat-area">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark">f</span> Faruvo</div>
          <button className="model-button">Faruvo <ChevronDown size={15} /></button>
          <button className="icon-button" aria-label="Mais opções"><MoreHorizontal size={20} /></button>
        </header>

        <div className="conversation">
          <div className="welcome-block">
            <div className="welcome-symbol"><Sparkles size={22} /></div>
            <h1>Em que posso ajudar?</h1>
            <p>Pesquise, desenvolva ideias e transforme arquivos em novos projetos.</p>
          </div>

          {events.length > 0 && (
            <div className="activity-wrap">
              <LiveActivity events={events} />
              <p className="demo-note">Demonstração visual de atividades. A execução real será conectada ao agente e às ferramentas do Faruvo.</p>
            </div>
          )}

          <div className="composer-wrap">
            <div className="composer">
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Envie uma mensagem ao Faruvo..."
                rows={2}
              />
              <div className="composer-toolbar">
                <div className="composer-actions">
                  <button className="composer-icon" aria-label="Adicionar arquivo"><Paperclip size={18} /></button>
                  <div className="tool-menu-wrap">
                    <button className="tool-button" onClick={() => setShowTools((value) => !value)}>
                      <Globe2 size={15} /> Ferramentas <ChevronDown size={14} />
                    </button>
                    {showTools && (
                      <div className="tool-popover">
                        <button><Search size={15} /> Pesquisar</button>
                        <button><Globe2 size={15} /> Pesquisa profunda</button>
                        <button><Sparkles size={15} /> Pensar mais</button>
                      </div>
                    )}
                  </div>
                </div>
                <button className="send-button" disabled={!prompt.trim() || running} title="O envio real será conectado ao backend do Faruvo" aria-label="Enviar mensagem">
                  {running ? <span className="send-loader" /> : <ArrowUp size={18} />}
                </button>
              </div>
            </div>
            <div className="composer-footnote">O Faruvo pode cometer erros. Verifique informações importantes.</div>
            <button className="preview-trigger" onClick={runPreview} disabled={running}>
              <Check size={14} /> {running ? "Demonstração em andamento..." : "Visualizar demonstração de atividades"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
