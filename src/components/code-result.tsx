"use client";

import { useMemo, useState } from "react";
import { Code2, Copy, Download, Eye, EyeOff, Maximize2, Share2 } from "lucide-react";
import { MarkdownContent } from "@/components/markdown-content";

type CodeFile = { language: string; source: string; filename: string };
export type GeneratedCodeFile = CodeFile & { id: string; messageId: string };

export function collectGeneratedFiles(messages: Array<{ id: string; content: string }>): GeneratedCodeFile[] {
  const files: GeneratedCodeFile[] = [];
  for (const message of messages) {
    const pattern = /\`\`\`([^\n\`]*)\n([\s\S]*?)\`\`\`/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(message.content)) !== null) {
      const info = match[1].trim();
      const language = (info.split(/\s+/)[0] || "text").toLowerCase();
      const explicitName = info.match(/(?:filename|file|path)=([\w./@-]+)/i)?.[1] || info.split(/\s+/).slice(1).find((part) => /[./]/.test(part));
      const source = match[2].replace(/^\n+|\n+$/g, "");
      if (!source.trim()) continue;
      const filename = explicitName || filenameFor(language, files.length);
      files.push({ id: message.id + "-" + files.length, messageId: message.id, language, source, filename });
    }
  }
  return files;
}

function extensionFor(language: string) {
  const key = language.toLowerCase().trim();
  const extensions: Record<string, string> = {
    html: "html", htm: "html", css: "css", scss: "scss", less: "less",
    js: "js", javascript: "js", jsx: "jsx", ts: "ts", typescript: "ts", tsx: "tsx",
    py: "py", python: "py", lua: "lua", luau: "luau", md: "md", markdown: "md",
    json: "json", jsonc: "jsonc", yaml: "yml", yml: "yml", xml: "xml",
    sql: "sql", sh: "sh", bash: "sh", shell: "sh", java: "java", kotlin: "kt",
    kt: "kt", c: "c", cpp: "cpp", csharp: "cs", cs: "cs", go: "go", rust: "rs",
    rs: "rs", ruby: "rb", php: "php", swift: "swift", dart: "dart", toml: "toml",
    ini: "ini", text: "txt", txt: "txt", plaintext: "txt", powershell: "ps1",
    ps1: "ps1", dockerfile: "dockerfile", graphql: "graphql", diff: "diff",
    vue: "vue", svelte: "svelte",
  };
  return extensions[key] || (key.match(/^[a-z0-9_-]+$/) ? key : "txt");
}

function filenameFor(language: string, index: number) {
  const extension = extensionFor(language);
  const base = extension === "html" ? "index" : extension === "md" ? "README" : `arquivo-${index + 1}`;
  return `${base}.${extension}`;
}

export function CodeResult({ content }: { content: string }) {
  const [showCode, setShowCode] = useState(false);
  const [activeFile, setActiveFile] = useState(0);
  const [previewVisible, setPreviewVisible] = useState(true);
  const { html, files, explanation } = useMemo(() => {
    const blocks: CodeFile[] = [];
    const pattern = /```([^\n`]*)\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      const info = (match[1] || "text").trim();
      const language = (info.split(/\s+/)[0] || "text").toLowerCase();
      const explicitName = info.match(/(?:filename|file|path)=([\w./@-]+)/i)?.[1] || info.split(/\s+/).slice(1).find((part) => /[./]/.test(part));
      const source = match[2].replace(/^\n+|\n+$/g, "");
      blocks.push({ language, source, filename: explicitName || filenameFor(language, blocks.length) });
    }
    const preview = blocks.find((block) => block.language === "html" || block.language === "htm");
    const narrative = content.replace(pattern, "").replace(/\n{3,}/g, "\n\n").trim();
    return { html: preview?.source || "", files: blocks, explanation: narrative };
  }, [content]);
  const currentFile = files[Math.min(activeFile, Math.max(0, files.length - 1))];

  async function copyCurrent() {
    if (!currentFile) return;
    await navigator.clipboard.writeText(currentFile.source);
  }

  function downloadCurrent() {
    if (!currentFile) return;
    const blob = new Blob([currentFile.source], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = currentFile.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function shareCurrent() {
    if (!currentFile) return;
    const shareText = `${currentFile.filename}\n\n${currentFile.source}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: currentFile.filename, text: shareText });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(shareText);
  }

  return (
    <div className="code-result">
      {explanation && <MarkdownContent content={explanation} />}
      {html && (
        <section className="code-preview-card">
          <header className="code-preview-header">
            <div><Eye size={16} /><strong>Prévia do projeto</strong><span>Resultado interativo</span></div>
            <div className="code-preview-actions">
              <button type="button" onClick={() => setPreviewVisible((value) => !value)} aria-label={previewVisible ? "Ocultar prévia" : "Mostrar prévia"}>{previewVisible ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              <button type="button" onClick={() => {
                const frame = document.getElementById("faruvo-code-preview");
                if (frame && "requestFullscreen" in frame) void frame.requestFullscreen();
              }} aria-label="Expandir prévia"><Maximize2 size={15} /></button>
            </div>
          </header>
          {previewVisible && <iframe id="faruvo-code-preview" className="code-preview-frame" title="Prévia interativa do projeto" sandbox="allow-scripts allow-forms" srcDoc={html} />}
        </section>
      )}
      {files.length > 0 && (
        <div className="code-disclosure">
          <button className="code-disclosure-toggle" type="button" onClick={() => setShowCode((value) => !value)}>
            <Code2 size={16} /> {showCode ? "Recolher código" : "Ver código"} <span>{files.length} arquivo(s)</span>
          </button>
          {showCode && currentFile && (
            <section className="code-files-panel">
              <div className="code-files-tabs">
                {files.map((file, index) => <button type="button" key={index} className={activeFile === index ? "active" : ""} onClick={() => setActiveFile(index)}>{file.filename}</button>)}
              </div>
              <div className="code-files-toolbar">
                <span>{currentFile.language} · {currentFile.filename}</span>
                <div className="code-file-actions">
                  <button type="button" onClick={() => void shareCurrent()}><Share2 size={13} /> Compartilhar</button>
                  <button type="button" onClick={downloadCurrent}><Download size={13} /> Baixar</button>
                  <button type="button" onClick={() => void copyCurrent()}><Copy size={13} /> Copiar</button>
                </div>
              </div>
              <pre className="code-files-source"><code>{currentFile.source}</code></pre>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
