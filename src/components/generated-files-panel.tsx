"use client";

import { useMemo, useState } from "react";
import { Code2, Copy, Download, FileText, Share2, X } from "lucide-react";
import { collectGeneratedFiles } from "@/components/code-result";

export function GeneratedFilesPanel({ messages, onClose }: { messages: Array<{ id: string; content: string }>; onClose: () => void }) {
  const files = useMemo(() => collectGeneratedFiles(messages), [messages]);
  const [activeId, setActiveId] = useState("");
  const current = files.find((file) => file.id === activeId) || files[0];

  async function copyFile() {
    if (current) await navigator.clipboard.writeText(current.source);
  }
  function downloadFile() {
    if (!current) return;
    const blob = new Blob([current.source], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = current.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }
  async function shareFile() {
    if (!current) return;
    const text = current.filename + "\\n\\n" + current.source;
    if (navigator.share) {
      try { await navigator.share({ title: current.filename, text }); return; }
      catch (error) { if (error instanceof Error && error.name === "AbortError") return; }
    }
    await navigator.clipboard.writeText(text);
  }

  return (
    <div className="generated-files-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="generated-files-panel" role="dialog" aria-modal="true" aria-label="Arquivos gerados">
        <header className="generated-files-header">
          <div><FileText size={18} /><span><strong>Arquivos</strong><small>{files.length} arquivo(s) nesta conversa</small></span></div>
          <button type="button" onClick={onClose} aria-label="Fechar arquivos"><X size={18} /></button>
        </header>
        {files.length === 0 ? <p className="generated-files-empty">Nenhum arquivo foi gerado nesta conversa ainda.</p> : (
          <div className="generated-files-body">
            <nav className="generated-files-list" aria-label="Lista de arquivos">
              {files.map((file) => <button type="button" key={file.id} className={current?.id === file.id ? "active" : ""} onClick={() => setActiveId(file.id)}><Code2 size={15} /><span><strong>{file.filename}</strong><small>{file.language.toUpperCase()}</small></span></button>)}
            </nav>
            {current && <div className="generated-files-editor">
              <div className="generated-files-toolbar"><span>{current.filename} <small>· {current.language}</small></span><div>
                <button type="button" onClick={() => void copyFile()} title="Copiar"><Copy size={14} /> Copiar</button>
                <button type="button" onClick={() => void shareFile()} title="Compartilhar"><Share2 size={14} /> Compartilhar</button>
                <button type="button" onClick={downloadFile} title="Baixar"><Download size={14} /> Baixar</button>
              </div></div>
              <pre><code>{current.source}</code></pre>
            </div>}
          </div>
        )}
      </section>
    </div>
  );
}
