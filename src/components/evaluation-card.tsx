"use client";

import { useState } from "react";
import { Check, ClipboardCheck, Copy, LoaderCircle, Send } from "lucide-react";

type Evaluation = {
  score: number;
  verdict: string;
  summary: string;
  strengths: string[];
  issues: string[];
  improvements: string[];
};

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

function formatEvaluation(evaluation: Evaluation) {
  return [
    "AVALIAÇÃO DO FARUVO",
    "Nota: " + evaluation.score + "/100",
    "Resultado: " + evaluation.verdict,
    "",
    "Resumo:",
    evaluation.summary,
    "",
    "Pontos positivos:",
    ...(evaluation.strengths.length ? evaluation.strengths.map((item) => "- " + item) : ["- Nenhum ponto destacado."]),
    "",
    "Problemas encontrados:",
    ...(evaluation.issues.length ? evaluation.issues.map((item) => "- " + item) : ["- Nenhum problema identificado."]),
    "",
    "Melhorias sugeridas:",
    ...(evaluation.improvements.length ? evaluation.improvements.map((item) => "- " + item) : ["- Nenhuma melhoria necessária."]),
  ].join("\n");
}

export function EvaluationCard({ prompt, answer, disabled, onCorrect }: {
  prompt: string;
  answer: string;
  disabled?: boolean;
  onCorrect: (correctionPrompt: string, originalPrompt: string) => void;
}) {
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  async function evaluate() {
    if (loading || disabled) return;
    setLoading(true);
    setError("");
    setEvaluation(null);
    try {
      const response = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, answer }),
      });
      const payload = await response.json() as { evaluation?: Evaluation; error?: string };
      if (!response.ok || !payload.evaluation) throw new Error(payload.error || "Não foi possível avaliar esta resposta.");
      setEvaluation(payload.evaluation);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falha ao avaliar a resposta.");
    } finally {
      setLoading(false);
    }
  }

  async function copyEvaluation() {
    if (!evaluation) return;
    try {
      await navigator.clipboard.writeText(formatEvaluation(evaluation));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie o texto da avaliação.");
    }
  }

  function saveToDataset() {
    if (!evaluation || saved) return;
    try {
      const existing = JSON.parse(localStorage.getItem(DATASET_KEY) || "[]") as DatasetEntry[];
      const entry: DatasetEntry = {
        id: crypto.randomUUID(),
        prompt,
        answer,
        expectedAnswer: "",
        category: "Geral",
        notes: formatEvaluation(evaluation),
        createdAt: Date.now(),
      };
      localStorage.setItem(DATASET_KEY, JSON.stringify([entry, ...existing]));
      setSaved(true);
    } catch {
      setError("Não foi possível salvar no Dataset deste navegador.");
    }
  }

  function sendCorrection() {
    if (!evaluation) return;
    const correctionPrompt = [
      "Revise e corrija sua resposta anterior usando a avaliação abaixo.",
      "Use a pergunta original como requisito principal. Corrija os problemas reais, preserve os pontos corretos e entregue uma nova resposta completa.",
      "Não responda à avaliação; execute novamente a solicitação original.",
      "",
      "PERGUNTA ORIGINAL:",
      prompt,
      "",
      "SUA RESPOSTA ORIGINAL:",
      answer,
      "",
      formatEvaluation(evaluation),
    ].join("\n");
    onCorrect(correctionPrompt, prompt);
  }

  return (
    <section className="evaluation-card" aria-label="Avaliação da resposta">
      <div className="evaluation-card-heading">
        <div>
          <strong><ClipboardCheck size={15} /> Avaliação da IA</strong>
          <p>Uma segunda análise compara a resposta com a pergunta original.</p>
        </div>
        {!evaluation && (
          <button type="button" className="evaluation-run-button" onClick={evaluate} disabled={loading || disabled}>
            {loading ? <LoaderCircle size={14} className="spin" /> : <ClipboardCheck size={14} />}
            {loading ? "Avaliando..." : "Avaliar resposta"}
          </button>
        )}
      </div>
      {error && <p className="evaluation-error" role="alert">{error}</p>}
      {evaluation && (
        <div className="evaluation-result">
          <div className="evaluation-score-row">
            <div className="evaluation-score">{evaluation.score}<small>/100</small></div>
            <div><strong>{evaluation.verdict}</strong><p>{evaluation.summary}</p></div>
          </div>
          {evaluation.strengths.length > 0 && <div className="evaluation-section"><strong>Pontos positivos</strong><ul>{evaluation.strengths.map((item, index) => <li key={"s" + index}>{item}</li>)}</ul></div>}
          {evaluation.issues.length > 0 && <div className="evaluation-section"><strong>Problemas encontrados</strong><ul>{evaluation.issues.map((item, index) => <li key={"i" + index}>{item}</li>)}</ul></div>}
          {evaluation.improvements.length > 0 && <div className="evaluation-section"><strong>Melhorias sugeridas</strong><ul>{evaluation.improvements.map((item, index) => <li key={"m" + index}>{item}</li>)}</ul></div>}
          <div className="evaluation-actions">
            <button type="button" onClick={copyEvaluation}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copiado" : "Copiar avaliação"}</button>
            <button type="button" onClick={saveToDataset} disabled={saved}>{saved ? <Check size={14} /> : <ClipboardCheck size={14} />}{saved ? "Salvo no Dataset" : "Salvar no Dataset"}</button>
            <button type="button" className="evaluation-correct-button" onClick={sendCorrection} disabled={disabled}><Send size={14} /> Enviar para corrigir</button>
          </div>
          <p className="evaluation-hint">A avaliação é automática. Confira os pontos antes de usá-los como referência de treinamento.</p>
        </div>
      )}
    </section>
  );
}
