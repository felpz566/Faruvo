"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Code2, Download, ExternalLink, File, FilePlus2, Folder, FolderPlus, Hammer, LoaderCircle, Play, Save, Terminal, Trash2, Pencil, X } from "lucide-react";

type Project = {
  id: string; name: string; kind: "web" | "python" | "android" | "windows" | "library" | "other";
  updatedAt: number; status: "draft" | "building" | "ready" | "failed";
  files: string[]; previewUrl?: string;
  builds: Array<{ id: string; status: "success" | "failed"; createdAt: number; log: string; artifactPath?: string }>;
};
type Props = { onClose: () => void };
const labels: Record<Project["kind"], string> = { web: "Web", python: "Python", android: "Android", windows: "Windows", library: "Biblioteca", other: "Outro" };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Falha na operação.");
  return data;
}

export function StudioWorkspace({ onClose }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<Project | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [filePath, setFilePath] = useState("");
  const [content, setContent] = useState("");
  const [logs, setLogs] = useState("A saída dos comandos aparecerá aqui.");
  const [preview, setPreview] = useState("");
  const [tab, setTab] = useState<"editor" | "console" | "preview">("editor");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Project["kind"]>("web");
  const [agentPrompt, setAgentPrompt] = useState("");

  async function refreshProjects() {
    const data = await request<{ projects: Project[] }>("/api/studio?action=projects");
    setProjects(data.projects);
    if (selected) {
      const fresh = data.projects.find((item) => item.id === selected.id);
      if (fresh) setSelected(fresh);
    }
  }
  async function refreshFiles(project: Project) {
    const data = await request<{ files: string[] }>("/api/studio?action=files&projectId=" + encodeURIComponent(project.id));
    setFiles(data.files);
  }

  useEffect(() => {
    let active = true;
    request<{ projects: Project[] }>("/api/studio?action=projects").then((data) => {
      if (active) { setProjects(data.projects); if (data.projects[0]) setSelected(data.projects[0]); }
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Falha ao carregar."); });
    return () => { active = false; };
  }, []);

  const selectedId = selected?.id;

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    request<{ files: string[] }>("/api/studio?action=files&projectId=" + encodeURIComponent(selectedId))
      .then((data) => { if (active) setFiles(data.files); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Falha ao listar arquivos."); });
    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || !filePath) return;
    let active = true;
    request<{ content: string }>("/api/studio?action=file&projectId=" + encodeURIComponent(selectedId) + "&path=" + encodeURIComponent(filePath))
      .then((data) => { if (active) setContent(data.content); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Falha ao abrir arquivo."); });
    return () => { active = false; };
  }, [selectedId, filePath]);

  async function buildWithAgent() {
    if (!agentPrompt.trim()) return;
    setBusy("agent"); setError(""); setTab("console"); setLogs("O Faruvo está planejando e construindo o projeto...");
    try {
      const data = await request<{ answer: string; project: Project | null; previewUrl: string | null; artifact: { name: string; path: string; size: number } | null; buildStatus: string | null }>("/api/studio/agent", { method: "POST", body: JSON.stringify({ prompt: agentPrompt, ...(selected ? { projectId: selected.id } : {}) }) });
      setLogs(data.answer + (data.previewUrl ? "\n\nPreview: " + data.previewUrl : "") + (data.artifact ? "\n\nArtefato: " + data.artifact.name + " · " + (data.artifact.size / 1024).toFixed(1) + " KB" : ""));
      if (data.project) { setSelected(data.project); setProjects((old) => [data.project!, ...old.filter((p) => p.id !== data.project!.id)]); }
      if (data.previewUrl) { setPreview(data.previewUrl); }
      setAgentPrompt("");
      await refreshProjects();
      if (data.project) await refreshFiles(data.project);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao executar o agente."); setLogs(reason instanceof Error ? reason.message : "Falha ao executar o agente."); }
    finally { setBusy(""); }
  }

  async function createProject() {
    if (!name.trim()) return;
    setBusy("create"); setError("");
    try {
      const data = await request<{ project: Project }>("/api/studio", { method: "POST", body: JSON.stringify({ action: "create", name, kind }) });
      setProjects((old) => [data.project, ...old]); setSelected(data.project); setFilePath(""); setContent("");
      setName(""); setCreating(false); setLogs("Projeto criado. Adicione arquivos ou solicite uma implementação pelo chat.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao criar projeto."); }
    finally { setBusy(""); }
  }

  async function saveFile() {
    if (!selected || !filePath) return;
    setBusy("save"); setError("");
    try {
      await request("/api/studio", { method: "POST", body: JSON.stringify({ action: "writeFiles", projectId: selected.id, files: [{ path: filePath, content }] }) });
      await refreshFiles(selected); setLogs("Arquivo salvo: " + filePath);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao salvar."); }
    finally { setBusy(""); }
  }

  async function deleteFile() {
    if (!selected || !filePath || !window.confirm("Excluir " + filePath + "?")) return;
    setBusy("delete"); setError("");
    try {
      await request("/api/studio", { method: "POST", body: JSON.stringify({ action: "deleteFile", projectId: selected.id, path: filePath }) });
      setFilePath(""); setContent(""); await refreshFiles(selected);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao excluir arquivo."); }
    finally { setBusy(""); }
  }

  async function renameFile() {
    if (!selected || !filePath) return;
    const nextPath = window.prompt("Novo caminho do arquivo", filePath);
    if (!nextPath || nextPath === filePath) return;
    setBusy("rename"); setError("");
    try {
      await request("/api/studio", { method: "POST", body: JSON.stringify({ action: "renameFile", projectId: selected.id, path: filePath, newPath: nextPath }) });
      setFilePath(nextPath); await refreshFiles(selected);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao renomear arquivo."); }
    finally { setBusy(""); }
  }

  async function addFile() {
    if (!selected) return;
    const path = window.prompt("Caminho do arquivo (ex.: src/app.tsx)");
    if (!path) return;
    setBusy("file"); setError("");
    try {
      await request("/api/studio", { method: "POST", body: JSON.stringify({ action: "writeFiles", projectId: selected.id, files: [{ path, content: "" }] }) });
      await refreshFiles(selected); setFilePath(path); setContent("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao criar arquivo."); }
    finally { setBusy(""); }
  }

  async function run(action: "install" | "test" | "build" | "python-check" | "python-install" | "python-test" | "preview") {
    if (!selected) return;
    setBusy(action); setError(""); setTab(action === "preview" ? "preview" : "console");
    setLogs(action === "build" ? "Compilando..." : action === "install" ? "Instalando dependências..." : "Executando...");
    try {
      if (action === "preview") {
        const data = await request<{ previewUrl: string }>("/api/studio", { method: "POST", body: JSON.stringify({ action, projectId: selected.id }) });
        setPreview(data.previewUrl); setSelected({ ...selected, previewUrl: data.previewUrl }); setLogs("Preview iniciado: " + data.previewUrl);
      } else if (action === "build") {
        const data = await request<{ project: Project; build: { status: string; log: string }; artifact: { name: string; size: number } | null }>("/api/studio", { method: "POST", body: JSON.stringify({ action, projectId: selected.id }) });
        setSelected(data.project); setProjects((old) => old.map((p) => p.id === data.project.id ? data.project : p));
        setLogs(data.build.log || "Build concluído sem saída.");
        if (data.artifact) setLogs((old) => old + "\n\nArtefato " + data.artifact?.name + " · " + (data.artifact!.size / 1024).toFixed(1) + " KB");
      } else {
        const data = await request<{ exitCode: number; log: string }>("/api/studio", { method: "POST", body: JSON.stringify({ action: "command", command: action, projectId: selected.id }) });
        setLogs(data.log || (data.exitCode === 0 ? "Concluído." : "O comando falhou."));
      }
      await refreshProjects(); await refreshFiles(selected);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha na execução."); setLogs(reason instanceof Error ? reason.message : "Falha na execução."); }
    finally { setBusy(""); }
  }

  const latest = selected?.builds?.[0];
  return (
    <div className="studio-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="studio-shell" role="dialog" aria-modal="true" aria-label="Faruvo Studio">
        <header className="studio-header">
          <div className="studio-brand"><Code2 size={18} /><span><strong>Faruvo Studio</strong><small>Ambiente de desenvolvimento</small></span></div>
          <div className="studio-header-actions">{selected && <span className={"studio-status " + selected.status}>{selected.status === "ready" ? "Pronto" : selected.status === "failed" ? "Falha no build" : selected.status === "building" ? "Compilando" : "Rascunho"}</span>}<button type="button" className="studio-icon-button" onClick={onClose} aria-label="Fechar Studio"><X size={18} /></button></div>
        </header>
        <form className="studio-agent-bar" onSubmit={(event) => { event.preventDefault(); void buildWithAgent(); }}><textarea value={agentPrompt} onChange={(event) => setAgentPrompt(event.target.value)} rows={2} placeholder={selected ? "Peça ao Faruvo para continuar trabalhando neste projeto..." : "Descreva o que deseja criar. O Faruvo vai escrever os arquivos, instalar dependências e executar os testes disponíveis..."} /><button type="submit" disabled={!agentPrompt.trim() || !!busy}>{busy === "agent" ? <LoaderCircle size={15} /> : <Play size={15} />} <span>{busy === "agent" ? "Construindo..." : "Construir"}</span></button></form>
        <div className="studio-layout">
          <aside className="studio-projects">
            <div className="studio-side-heading"><span>PROJETOS</span><button type="button" onClick={() => setCreating((v) => !v)} aria-label="Novo projeto"><FolderPlus size={16} /></button></div>
            {creating && <div className="studio-new-project"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do projeto" maxLength={70} /><select value={kind} onChange={(e) => setKind(e.target.value as Project["kind"])}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><button type="button" disabled={!name.trim() || !!busy} onClick={() => void createProject()}>{busy === "create" ? "Criando..." : "Criar projeto"}</button></div>}
            <div className="studio-project-list">{projects.length === 0 && <p className="studio-empty">Seus projetos aparecerão aqui.</p>}{projects.map((p) => <button key={p.id} type="button" className={"studio-project-item" + (selected?.id === p.id ? " active" : "")} onClick={() => { setSelected(p); setFilePath(""); setContent(""); setPreview(p.previewUrl || ""); }}><Folder size={15} /><span><strong>{p.name}</strong><small>{labels[p.kind]}</small></span><ChevronRight size={14} /></button>)}</div>
            <div className="studio-side-footer">Projetos isolados · execuções podem consumir recursos Vercel</div>
          </aside>
          <main className="studio-main">
            {!selected ? <div className="studio-empty-state"><FolderPlus size={26} /><strong>Comece um projeto</strong><p>Crie um workspace para editar, testar e visualizar seu código.</p><button type="button" onClick={() => setCreating(true)}>Novo projeto</button></div> : <>
              <div className="studio-project-toolbar"><div><strong>{selected.name}</strong><small>{labels[selected.kind]} · {new Date(selected.updatedAt).toLocaleString("pt-BR")}</small></div><div className="studio-run-actions"><button type="button" onClick={() => void run(selected.kind === "python" ? "python-install" : "install")} disabled={!!busy}>Instalar</button><button type="button" onClick={() => void run(selected.kind === "python" ? "python-test" : "test")} disabled={!!busy}><Play size={13} /> Testar</button><button type="button" onClick={() => void run("build")} disabled={!!busy}><Hammer size={13} /> Build</button><button className="primary" type="button" onClick={() => void run("preview")} disabled={!!busy}><ExternalLink size={13} /> Preview</button></div></div>
              <div className="studio-tabs"><button type="button" className={tab === "editor" ? "active" : ""} onClick={() => setTab("editor")}><Code2 size={14} /> Editor</button><button type="button" className={tab === "console" ? "active" : ""} onClick={() => setTab("console")}><Terminal size={14} /> Console</button><button type="button" className={tab === "preview" ? "active" : ""} onClick={() => setTab("preview")}><ArrowUpRight size={14} /> Preview</button></div>
              {tab === "editor" && <div className="studio-editor-layout"><aside className="studio-files"><div className="studio-side-heading"><span>ARQUIVOS</span><button type="button" onClick={() => void addFile()} aria-label="Novo arquivo"><FilePlus2 size={15} /></button></div><div className="studio-file-list">{files.map((f) => <button key={f} type="button" className={filePath === f ? "active" : ""} onClick={() => setFilePath(f)}><File size={13} /><span>{f}</span></button>)}</div></aside><div className="studio-editor">{filePath ? <><div className="studio-editor-toolbar"><span>{filePath}</span><div className="studio-file-toolbar-actions"><button type="button" onClick={() => void renameFile()} disabled={!!busy} aria-label="Renomear arquivo"><Pencil size={13} /></button><button type="button" onClick={() => void deleteFile()} disabled={!!busy} aria-label="Excluir arquivo"><Trash2 size={13} /></button><button type="button" onClick={() => void saveFile()} disabled={busy === "save"}><Save size={13} /> {busy === "save" ? "Salvando..." : "Salvar"}</button></div></div><textarea spellCheck={false} value={content} onChange={(e) => setContent(e.target.value)} aria-label={"Conteúdo de " + filePath} /></> : <div className="studio-editor-placeholder"><FilePlus2 size={23} /><span>Selecione um arquivo ou crie um novo.</span></div>}</div></div>}
              {tab === "console" && <div className="studio-console"><div className="studio-console-toolbar"><span><Terminal size={14} /> Saída do processo</span><button type="button" onClick={() => setLogs("")}>Limpar</button></div><pre>{logs}</pre></div>}
              {tab === "preview" && <div className="studio-preview">{preview ? <><div className="studio-preview-toolbar"><span>{preview}</span><a href={preview} target="_blank" rel="noreferrer"><ArrowUpRight size={14} /> Abrir em nova aba</a></div><iframe src={preview} title={"Preview de " + selected.name} sandbox="allow-scripts allow-forms allow-same-origin allow-popups" /></> : <div className="studio-editor-placeholder"><ExternalLink size={23} /><span>Inicie o preview de um projeto web.</span></div>}</div>}
              <footer className="studio-footer"><span>{files.length} arquivos</span>{latest && <span className={latest.status === "success" ? "ok" : "bad"}>{latest.status === "success" ? <Check size={12} /> : <X size={12} />} Build {latest.status === "success" ? (selected.kind === "python" ? "verificação concluída" : "concluído") : "falhou"}</span>}{latest?.artifactPath && <a href={"/api/studio?action=download&projectId=" + selected.id + "&path=" + encodeURIComponent(latest.artifactPath)}><Download size={13} /> Baixar ZIP</a>}</footer>
            </>}
          </main>
        </div>
        {error && <div className="studio-error" role="alert">{error}<button type="button" onClick={() => setError("")}><X size={14} /></button></div>}
        {busy && <div className="studio-busy"><LoaderCircle size={14} /> {busy === "agent" ? "O agente está trabalhando..." : busy === "build" ? "Compilando projeto..." : busy === "preview" ? "Iniciando preview..." : (busy === "install" || busy === "python-install") ? "Instalando dependências..." : "Processando..."}</div>}
      </section>
    </div>
  );
}
