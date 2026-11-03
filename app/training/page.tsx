"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, GraduationCap, Plus, Search, Trash2, Upload } from "lucide-react";

type DatasetEntry = {
  id: string;
  prompt: string;
  answer: string;
  expectedAnswer: string;
  category: string;
  notes: string;
  createdAt: number;
};

const DATASET_KEY = "faruvo:training-dataset:v1";
const CATEGORIES = ["Geral", "Programação", "Luau / Roblox", "Web", "Escrita", "Raciocínio", "Outros"];

export default function TrainingPage() {
  const [entries, setEntries] = useState<DatasetEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [prompt, setPrompt] = useState("");
  const [expectedAnswer, setExpectedAnswer] = useState("");
  const [category, setCategory] = useState("Geral");
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(DATASET_KEY) || "[]");
      if (Array.isArray(parsed)) setEntries(parsed);
    } catch {
      setFeedback("Não foi possível ler o Dataset salvo neste navegador.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(DATASET_KEY, JSON.stringify(entries));
  }, [entries, loaded]);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    if (!query) return entries;
    return entries.filter((entry) =>
      [entry.prompt, entry.answer, entry.expectedAnswer, entry.category, entry.notes]
        .join(" ").toLocaleLowerCase("pt-BR").includes(query)
    );
  }, [entries, search]);

  function addEntry(event: FormEvent) {
    event.preventDefault();
    if (!prompt.trim()) {
      setFeedback("Preencha a pergunta para salvar um exemplo no Dataset.");
      return;
    }
    setEntries((current) => [{
      id: crypto.randomUUID(),
      prompt: prompt.trim(),
      answer: "",
      expectedAnswer: expectedAnswer.trim(),
      category,
      notes: notes.trim(),
      createdAt: Date.now(),
    }, ...current]);
    setPrompt("");
    setExpectedAnswer("");
    setNotes("");
    setFeedback("Exemplo salvo no Dataset deste navegador.");
  }

  function updateExpectedAnswer(id: string, value: string) {
    setEntries((current) => current.map((entry) => entry.id === id ? { ...entry, expectedAnswer: value } : entry));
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
      const valid = parsed.filter((item): item is DatasetEntry =>
        item && typeof item.prompt === "string" &&
        (item.expectedAnswer === undefined || typeof item.expectedAnswer === "string") &&
        typeof item.id === "string"
      );
      setEntries((current) => [...valid.map((item) => ({ ...item, expectedAnswer: item.expectedAnswer || "", answer: item.answer || "", category: item.category || "Geral", notes: item.notes || "", createdAt: item.createdAt || Date.now() })), ...current]);
      setFeedback(valid.length ? valid.length + " exemplo(s) importado(s)." : "Nenhum exemplo válido encontrado.");
    } catch (caught) {
      setFeedback(caught instanceof Error ? caught.message : "Arquivo de Dataset inválido.");
    } finally {
      event.target.value = "";
    }
  }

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
            <p>Ensine o Faruvo com exemplos, respostas ideais e correções revisadas por você.</p>
          </div>
          <div className="dataset-count"><strong>{entries.length}</strong><span>exemplos no Dataset</span></div>
        </div>
        <div className="training-notice">
          <strong>Como funciona nesta versão</strong>
          <p>Os exemplos ficam salvos no armazenamento local deste navegador. O Faruvo ainda não altera os pesos do modelo: esta área organiza exemplos para recuperação e avaliação em uma etapa futura. Para usar em outro dispositivo, exporte e importe o Dataset.</p>
        </div>
        <div className="training-grid">
          <section className="training-panel">
            <div className="training-panel-heading"><div><h2>Novo exemplo</h2><p>Informe o que a IA deveria responder.</p></div></div>
            <form className="training-form" onSubmit={addEntry}>
              <label>Pergunta original<textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} placeholder="Ex.: Crie um sistema de inventário em Luau..." /></label>
              <label>Resposta ideal (opcional)<textarea value={expectedAnswer} onChange={(event) => setExpectedAnswer(event.target.value)} rows={6} placeholder="Opcional: escreva uma resposta de referência. Você também pode deixar em branco..." /></label>
              <label>Categoria<select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label>Observações (opcional)<textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="Regras, erros que devem ser evitados ou detalhes..." /></label>
              {feedback && <p className="training-feedback" role="status">{feedback}</p>}
              <button className="training-primary" type="submit"><Plus size={15} /> Salvar no Dataset</button>
            </form>
          </section>
          <section className="training-panel dataset-panel">
            <div className="training-panel-heading">
              <div><h2>Dataset</h2><p>Exemplos que você está ensinando ao Faruvo.</p></div>
              <div className="dataset-tools">
                <button type="button" onClick={exportDataset} disabled={!entries.length} title="Exportar Dataset"><Download size={15} /></button>
                <label title="Importar Dataset"><Upload size={15} /><input type="file" accept="application/json,.json" onChange={importDataset} /></label>
              </div>
            </div>
            <div className="dataset-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar exemplos..." /></div>
            {filtered.length === 0 ? (
              <div className="dataset-empty"><GraduationCap size={24} /><strong>Nenhum exemplo encontrado</strong><span>Adicione um exemplo ou salve uma avaliação do chat.</span></div>
            ) : (
              <div className="dataset-list">
                {filtered.map((entry) => (
                  <article className="dataset-entry" key={entry.id}>
                    <div className="dataset-entry-top"><span>{entry.category || "Geral"}</span><button type="button" onClick={() => removeEntry(entry.id)} aria-label="Excluir exemplo"><Trash2 size={14} /></button></div>
                    <strong className="dataset-question">{entry.prompt}</strong>
                    {entry.answer && <p className="dataset-original"><b>Resposta avaliada:</b> {entry.answer.slice(0, 280)}{entry.answer.length > 280 ? "…" : ""}</p>}
                    <label>Resposta ideal (opcional)<textarea value={entry.expectedAnswer} onChange={(event) => updateExpectedAnswer(entry.id, event.target.value)} rows={4} placeholder="Sem resposta ideal. Adicione uma referência somente se quiser..." /></label>
                    {entry.notes && <details><summary>Observações e avaliação</summary><pre>{entry.notes}</pre></details>}
                    <small>{new Date(entry.createdAt).toLocaleString("pt-BR")}</small>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
