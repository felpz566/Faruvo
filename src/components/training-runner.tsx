"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Cpu, Play, RefreshCw } from "lucide-react";

type TrainingExample = {
  prompt: string;
  expectedAnswer: string;
  category?: string;
};

type TrainingMetrics = {
  loss?: number;
  tokens_processed?: number;
  dataset_tokens_total?: number;
  tokens_per_second?: number;
  active_parameters?: number;
  total_parameters?: number;
  progress?: number;
  epoch?: number;
  step?: number;
  device?: string;
};

type FaruvoModel = { id: string; display_name: string; description: string; status: string; architecture: string; tokenizer: string; vocab_size: number; context_length: number; d_model: number; layers: number; heads: number; total_parameters: number; active_parameters: number; dataset_tokens: number; processed_tokens: number; latest_checkpoint_path?: string | null };

type TrainingJob = {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  model_name: string;
  config: { epochs?: number; context_length?: number; batch_size?: number };
  metrics: TrainingMetrics;
  error_message?: string | null;
  created_at: string;
  checkpoint_path?: string | null;
};

const number = (value?: number) => typeof value === "number" && Number.isFinite(value) ? value : 0;
const formatNumber = (value?: number) => number(value).toLocaleString("pt-BR");
const formatStatus: Record<TrainingJob["status"], string> = {
  queued: "Na fila",
  running: "Treinando",
  completed: "Concluído",
  failed: "Falhou",
  cancelled: "Cancelado",
};

export function TrainingRunner({ examples, onModelChange }: { examples: TrainingExample[]; onModelChange?: (modelId: string) => void }) {
  const [jobs, setJobs] = useState<TrainingJob[]>([]);
  const [models, setModels] = useState<FaruvoModel[]>([]);
  const [modelId, setModelId] = useState("veyra-1.0");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [epochs, setEpochs] = useState(2);
  const [contextLength, setContextLength] = useState(128);

  const latest = jobs[0];
  const readyExamples = useMemo(
    () => examples.filter((item) => item.prompt.trim() && item.expectedAnswer.trim()),
    [examples],
  );
  const isRunning = jobs.some((job) => job.status === "queued" || job.status === "running");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/training/jobs", { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as { jobs?: TrainingJob[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível carregar as sessões.");
      setJobs(payload.jobs || []);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falha ao consultar o treinamento.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    fetch("/api/models", { cache: "no-store" }).then(r => r.json()).then(data => {
      if (Array.isArray(data.models)) {
        setModels(data.models);
        const saved = typeof window !== "undefined" ? localStorage.getItem("faruvo:selected-model:v1") : null;
        if (saved && data.models.some((model: FaruvoModel) => model.id === saved)) setModelId(saved);
      }
    }).catch(() => undefined);
  }, [refresh]);
  useEffect(() => { if (typeof window !== "undefined") localStorage.setItem("faruvo:selected-model:v1", modelId); }, [modelId]);
  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => { void refresh(); }, 4000);
    return () => window.clearInterval(interval);
  }, [isRunning, refresh]);

  async function startTraining() {
    if (!readyExamples.length || starting || isRunning) return;
    setStarting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/training/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examples: readyExamples,
          model_id: modelId,
          config: { epochs, context_length: contextLength, batch_size: 8 },
        }),
      });
      const payload = await response.json().catch(() => ({})) as {
        job?: TrainingJob;
        warning?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Não foi possível iniciar o treinamento.");
      if (payload.warning) setNotice(payload.warning);
      if (payload.job) setJobs((current) => [payload.job!, ...current.filter((job) => job.id !== payload.job!.id)]);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falha ao iniciar o treinamento.");
    } finally {
      setStarting(false);
    }
  }

  async function retryQueuedJob() {
    if (!latest || latest.status !== "queued" || starting) return;
    setStarting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/training/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: latest.id }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; warning?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível iniciar o worker.");
      setNotice("O worker aceitou a sessão. Atualizando o estado do treinamento.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falha ao iniciar o worker.");
    } finally {
      setStarting(false);
    }
  }

  const metrics = latest?.metrics || {};
  const progress = Math.max(0, Math.min(100, number(metrics.progress) * 100));

  return (
    <section className="training-panel training-runner-panel">
      <div className="training-panel-heading">
        <div>
          <h2>Treinamento real do modelo</h2>
          <p>Inicia uma sessão PyTorch do zero e salva checkpoints no Supabase Storage.</p>
        </div>
        <span className="training-runner-status"><Activity size={14} /> {latest ? formatStatus[latest.status] : "Pronto"}</span>
      </div>

      <div className="training-runner-controls">
        <label>Modelo
          <select value={modelId} onChange={(event) => { setModelId(event.target.value); onModelChange?.(event.target.value); }} disabled={starting || isRunning}>
            {models.map(model => <option key={model.id} value={model.id}>{model.display_name}</option>)}
          </select>
        </label>
        <label>
          Épocas
          <select value={epochs} onChange={(event) => setEpochs(Number(event.target.value))} disabled={starting || isRunning}>
            <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
            <option value={5}>5</option><option value={10}>10</option>
          </select>
        </label>
        <label>
          Contexto
          <select value={contextLength} onChange={(event) => setContextLength(Number(event.target.value))} disabled={starting || isRunning}>
            <option value={64}>64 tokens</option><option value={128}>128 tokens</option>
            <option value={256}>256 tokens</option><option value={512}>512 tokens</option>
          </select>
        </label>
        <button type="button" onClick={startTraining} disabled={!readyExamples.length || starting || isRunning}>
          <Play size={15} /> {starting ? "Iniciando..." : isRunning ? "Treinamento em andamento" : "Iniciar treinamento"}
        </button>
        {latest?.status === "queued" && (
          <button type="button" onClick={retryQueuedJob} disabled={starting}>
            <RefreshCw size={15} /> {starting ? "Conectando..." : "Tentar iniciar worker"}
          </button>
        )}
        <button type="button" className="training-runner-refresh" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={15} /> Atualizar
        </button>
      </div>

      <p className="training-runner-help">
        {readyExamples.length} exemplos com resposta aprovada disponíveis. O primeiro modelo é um Transformer pequeno, denso e textual, inicializado aleatoriamente; ainda não é o assistente multimodal completo.
      </p>

      {error && <p className="training-feedback" role="alert">{error}</p>}
      {notice && <p className="training-feedback" role="status">{notice}</p>}

      {models.find(model => model.id === modelId) && (() => { const model = models.find(item => item.id === modelId)!; return <div className="training-runner-parameters">
        <div><span>Modelo selecionado</span><strong>{model.display_name}</strong></div>
        <div><span>Arquitetura / Tokenizer</span><strong>{model.architecture} · {model.tokenizer}</strong></div>
        <div><span>Parâmetros configurados</span><strong>{formatNumber(model.total_parameters)}</strong></div>
        <div><span>Parâmetros ativos</span><strong>{formatNumber(model.active_parameters)}</strong></div>
        <div><span>Tokens do Dataset</span><strong>{formatNumber(model.dataset_tokens)}</strong></div>
        <div><span>Tokens processados</span><strong>{formatNumber(model.processed_tokens)}</strong></div>
        <div><span>Vocabulário / Contexto</span><strong>{formatNumber(model.vocab_size)} / {formatNumber(model.context_length)}</strong></div>
        <div><span>Camadas / Heads / Dimensão</span><strong>{model.layers} / {model.heads} / {model.d_model}</strong></div>
        <small>Os valores são os registrados para este modelo no Supabase. Parâmetros serão atualizados após uma sessão de treinamento.</small>
      </div>; })()}

      {latest && (
        <>
          <div className="training-runner-progress">
            <div><strong>{formatStatus[latest.status]}</strong><span>{progress.toFixed(1)}%</span></div>
            <div className="training-runner-track"><span style={{ width: progress + "%" }} /></div>
            <small>{latest.error_message || (latest.status === "queued" ? "Aguardando o worker de treinamento." : latest.status === "completed" ? "Checkpoint salvo no Supabase Storage." : "Acompanhando a sessão em tempo real.")}</small>
          </div>

          <div className="training-runner-metrics">
            <article><span>Loss</span><strong>{number(metrics.loss).toFixed(4)}</strong></article>
            <article><span>Época</span><strong>{formatNumber(metrics.epoch)} / {formatNumber(latest.config?.epochs)}</strong></article>
            <article><span>Tokens processados</span><strong>{formatNumber(metrics.tokens_processed)}</strong></article>
            <article><span>Tokens no dataset</span><strong>{formatNumber(metrics.dataset_tokens_total)}</strong></article>
            <article><span>Tokens por segundo</span><strong>{formatNumber(metrics.tokens_per_second)}</strong></article>
            <article><span>Dispositivo</span><strong>{metrics.device || "Detectando..."}</strong></article>
          </div>

          <div className="training-runner-parameters">
            <div><Cpu size={15} /><span>Parâmetros ativos por token</span><strong>{formatNumber(metrics.active_parameters)}</strong></div>
            <div><span>Parâmetros totais do modelo</span><strong>{formatNumber(metrics.total_parameters)}</strong></div>
            <small>Este primeiro modelo é denso: todos os parâmetros são usados em cada token, então ativos = totais. Em modelos MoE, esses números podem ser diferentes.</small>
          </div>

          {latest.checkpoint_path && <p className="training-runner-checkpoint">Checkpoint: <code>{latest.checkpoint_path}</code></p>}
        </>
      )}

      {!latest && !loading && <p className="training-runner-empty">Nenhuma sessão iniciada. Quando o Supabase e o worker estiverem configurados, o treinamento começará por aqui.</p>}
      {loading && <p className="training-runner-empty">Carregando sessões...</p>}
    </section>
  );
}
