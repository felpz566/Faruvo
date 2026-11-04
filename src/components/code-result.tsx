"use client";

import { useMemo, useState } from "react";
import { Code2, Copy, Eye, EyeOff, Maximize2 } from "lucide-react";
import { MarkdownContent } from "@/components/markdown-content";

type CodeFile = { language: string; source: string };

export function CodeResult({ content }: { content: string }) {
  const [showCode, setShowCode] = useState(false);
  const [activeFile, setActiveFile] = useState(0);
  const { html, files, explanation } = useMemo(() => {
    const blocks: CodeFile[] = [];
    const pattern = /```([^\n`]*)\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      blocks.push({ language: match[1].trim() || "text", source: match[2].trim() });
    }
    const preview = blocks.find((block) => block.language.toLowerCase() === "html");
    const narrative = content.replace(pattern, "").replace(/\n{3,}/g, "\n\n").trim();
    return { html: preview?.source || "", files: blocks.filter((block) => block !== preview), explanation: narrative };
  }, [content]);
  const [previewVisible, setPreviewVisible] = useState(true);
  const currentFile = files[Math.min(activeFile, Math.max(0, files.length - 1))];

  async function copyCode() {
    if (currentFile) await navigator.clipboard.writeText(currentFile.source);
  }

  return (
    <div className="code-result">
      {explanation && <MarkdownContent content={explanation} />}
      {html && (
        <section className="code-preview-card">
          <header className="code-preview-header">
            <div><Eye size={16} /><strong>Prévia do design</strong><span>Resultado interativo</span></div>
            <div className="code-preview-actions">
              <button type="button" onClick={() => setPreviewVisible((value) => !value)} aria-label={previewVisible ? "Ocultar prévia" : "Mostrar prévia"}>{previewVisible ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              <button type="button" onClick={() => {
                const frame = document.getElementById("faruvo-code-preview");
                if (frame && "requestFullscreen" in frame) void frame.requestFullscreen();
              }} aria-label="Expandir prévia"><Maximize2 size={15} /></button>
            </div>
          </header>
          {previewVisible && <iframe id="faruvo-code-preview" className="code-preview-frame" title="Prévia interativa do design" sandbox="allow-scripts allow-forms" srcDoc={html} />}
        </section>
      )}
      {(files.length > 0 || html) && (
        <div className="code-disclosure">
          <button className="code-disclosure-toggle" type="button" onClick={() => setShowCode((value) => !value)}>
            <Code2 size={16} /> {showCode ? "Ocultar código" : "Ver código"} <span>{files.length + (html ? 1 : 0)} arquivo(s)</span>
          </button>
          {showCode && (
            <section className="code-files-panel">
              <div className="code-files-tabs">
                {html && <button type="button" className={activeFile === 0 && files.length === 0 ? "active" : ""} onClick={() => setActiveFile(-1)}>index.html</button>}
                {files.map((file, index) => <button type="button" key={index} className={activeFile === index ? "active" : ""} onClick={() => setActiveFile(index)}>{file.language}.{file.language === "typescript" || file.language === "ts" ? "ts" : file.language === "javascript" || file.language === "js" ? "js" : file.language === "css" ? "css" : file.language === "lua" || file.language === "luau" ? "luau" : "txt"}</button>)}
              </div>
              <div className="code-files-toolbar"><span>{activeFile === -1 ? "html" : currentFile?.language || "código"}</span><button type="button" onClick={() => {
                const source = activeFile === -1 ? html : currentFile?.source;
                if (source) void navigator.clipboard.writeText(source);
              }}><Copy size={13} /> Copiar</button></div>
              <pre className="code-files-source"><code>{activeFile === -1 || !currentFile ? html : currentFile.source}</code></pre>
            </section>
          )}
        </div>
      )}
      {!html && files.length === 0 && content.trim() && <MarkdownContent content={content} />}
    </div>
  );
}
