"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff, Maximize2 } from "lucide-react";

export function TrainingPreview({ content }: { content: string }) {
  const [open, setOpen] = useState(true);
  const html = useMemo(() => {
    const match = content.match(/```html\s*([\s\S]*?)```/i);
    return match?.[1]?.trim() || "";
  }, [content]);

  if (!html) return null;

  return (
    <section className="training-preview">
      <div className="training-preview-heading">
        <div><Eye size={15} /><strong>Pré-visualização interativa</strong><span>Ambiente simulado · não conectado ao Roblox Studio</span></div>
        <div className="training-preview-actions">
          <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Ocultar prévia" : "Mostrar prévia"}>{open ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          <button type="button" onClick={() => {
            const preview = document.getElementById("faruvo-training-preview");
            if (preview && "requestFullscreen" in preview) void preview.requestFullscreen();
          }} aria-label="Expandir prévia"><Maximize2 size={15} /></button>
        </div>
      </div>
      {open && <iframe id="faruvo-training-preview" className="training-preview-frame" title="Pré-visualização do projeto gerado" sandbox="allow-scripts allow-forms" srcDoc={html} />}
    </section>
  );
}
