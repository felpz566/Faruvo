import { NextRequest } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TRAINING_ADMINS = new Set([
  "felipe.anastacio1904@gmail.com",
  "felipinho.anastacio13@gmail.com",
]);
const MAX_EXAMPLES = 20_000;
const MAX_DATASET_BYTES = 8 * 1024 * 1024;

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server configuration is missing.");
  return { url, key };
}

function isAdmin(email: string) {
  return TRAINING_ADMINS.has(email.trim().toLowerCase());
}

function headers(key: string, extra?: Record<string, string>) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

export async function GET() {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return Response.json({ error: "Entre na sua conta." }, { status: 401 });
  if (!isAdmin(email)) return Response.json({ error: "Acesso restrito ao AI Training." }, { status: 403 });

  try {
    const { url, key } = getSupabaseConfig();
    const query = new URLSearchParams({
      select: "id,status,model_name,config,metrics,error_message,created_at,started_at,completed_at,checkpoint_path",
      user_id: `eq.${email}`,
      order: "created_at.desc",
      limit: "50",
    });
    const response = await fetch(`${url}/rest/v1/training_jobs?${query}`, {
      headers: headers(key),
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Não foi possível consultar as sessões de treinamento.");
    return Response.json({ jobs: await response.json() });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Falha ao consultar treinamentos." },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return Response.json({ error: "Origem não permitida." }, { status: 403 });
  }

  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return Response.json({ error: "Entre na sua conta." }, { status: 401 });
  if (!isAdmin(email)) return Response.json({ error: "Acesso restrito ao AI Training." }, { status: 403 });

  let body: { examples?: unknown; config?: unknown; job_id?: unknown; model_id?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (typeof body.job_id === "string") {
    if (!/^[0-9a-f-]{36}$/i.test(body.job_id)) {
      return Response.json({ error: "ID de sessão inválido." }, { status: 400 });
    }
    try {
      const { url, key } = getSupabaseConfig();
      const query = new URLSearchParams({
        select: "id,user_id,status",
        id: `eq.${body.job_id}`,
        user_id: `eq.${email}`,
        limit: "1",
      });
      const lookup = await fetch(`${url}/rest/v1/training_jobs?${query}`, {
        headers: headers(key),
        cache: "no-store",
      });
      if (!lookup.ok) throw new Error("Não foi possível localizar a sessão.");
      const rows = await lookup.json() as Array<{ id: string; user_id: string; status: string }>;
      const job = rows[0];
      if (!job) return Response.json({ error: "Sessão não encontrada." }, { status: 404 });
      if (job.status !== "queued") return Response.json({ error: "Somente sessões na fila podem ser reiniciadas." }, { status: 409 });

      const workerUrl = process.env.TRAINING_WORKER_URL?.replace(/\/$/, "");
      const workerToken = process.env.TRAINING_WORKER_TOKEN;
      if (!workerUrl || !workerToken) {
        return Response.json({ error: "O worker ainda não está configurado no servidor." }, { status: 503 });
      }
      const dispatch = await fetch(`${workerUrl}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${workerToken}` },
        body: JSON.stringify({ job_id: job.id }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!dispatch.ok) {
        const detail = await dispatch.text();
        throw new Error(`O worker recusou a sessão: ${detail.slice(0, 180)}`);
      }
      return Response.json({ accepted: true, job: { id: job.id, status: "running" } }, { status: 202 });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "Falha ao reiniciar o worker." }, { status: 503 });
    }
  }

  if (!Array.isArray(body.examples) || body.examples.length === 0 || body.examples.length > MAX_EXAMPLES) {
    return Response.json({ error: "Envie entre 1 e 20.000 exemplos de treinamento." }, { status: 400 });
  }

  const examples = body.examples.filter((item): item is { prompt: string; expectedAnswer?: string; category?: string } =>
    !!item && typeof item === "object" &&
    typeof (item as { prompt?: unknown }).prompt === "string" &&
    (item as { prompt: string }).prompt.trim().length > 0 &&
    (item as { prompt: string }).prompt.length <= 12_000 &&
    ((item as { expectedAnswer?: unknown }).expectedAnswer === undefined ||
      typeof (item as { expectedAnswer?: unknown }).expectedAnswer === "string") &&
    ((item as { expectedAnswer?: string }).expectedAnswer || "").length <= 24_000
  );

  if (examples.length !== body.examples.length) {
    return Response.json({ error: "Um ou mais exemplos possuem formato inválido." }, { status: 400 });
  }

  const modelId = typeof body.model_id === "string" ? body.model_id : "veyra-1.0";
  const modelLookup = await fetch(`${getSupabaseConfig().url}/rest/v1/faruvo_models?id=eq.${encodeURIComponent(modelId)}&select=id,display_name,d_model,layers,heads,context_length`, { headers: headers(getSupabaseConfig().key), cache: "no-store" });
  if (!modelLookup.ok) return Response.json({ error: "Não foi possível validar o modelo selecionado." }, { status: 503 });
  const selectedModels = await modelLookup.json() as Array<{id:string;display_name:string;d_model:number;layers:number;heads:number;context_length:number}>;
  const selectedModel = selectedModels[0];
  if (!selectedModel) return Response.json({ error: "Modelo não encontrado." }, { status: 404 });

  const configInput = body.config && typeof body.config === "object"
    ? body.config as Record<string, unknown>
    : {};
  const config = {
    epochs: Math.min(10, Math.max(1, Number(configInput.epochs) || 2)),
    context_length: Math.min(512, Math.max(64, Number(configInput.context_length) || 128)),
    batch_size: Math.min(32, Math.max(1, Number(configInput.batch_size) || 8)),
    d_model: selectedModel.d_model,
    layers: selectedModel.layers,
    heads: selectedModel.heads,
  };

  const datasetRows = examples.map((item) => ({
    model_id: modelId, user_id: email, prompt: item.prompt,
    answer: item.expectedAnswer || "", category: item.category || "Geral",
    notes: "", token_count: Buffer.byteLength(item.prompt + (item.expectedAnswer || ""), "utf8"),
  }));
  const dataset = JSON.stringify(examples);
  if (Buffer.byteLength(dataset, "utf8") > MAX_DATASET_BYTES) {
    return Response.json({ error: "O dataset ultrapassa o limite de 8 MB por sessão." }, { status: 413 });
  }

  try {
    const { url, key } = getSupabaseConfig();
    const clearDataset = await fetch(`${url}/rest/v1/faruvo_model_datasets?model_id=eq.${encodeURIComponent(modelId)}`, { method: "DELETE", headers: headers(key) });
    if (!clearDataset.ok) throw new Error("Não foi possível preparar o Dataset deste modelo.");
    if (datasetRows.length) {
      const saveDataset = await fetch(`${url}/rest/v1/faruvo_model_datasets`, { method: "POST", headers: headers(key, { Prefer: "return=minimal" }), body: JSON.stringify(datasetRows) });
      if (!saveDataset.ok) throw new Error("Não foi possível salvar o Dataset deste modelo.");
    }
    const datasetTokens = datasetRows.reduce((sum, row) => sum + row.token_count, 0);
    await fetch(`${url}/rest/v1/faruvo_models?id=eq.${encodeURIComponent(modelId)}`, { method: "PATCH", headers: headers(key, { Prefer: "return=minimal" }), body: JSON.stringify({ dataset_tokens: datasetTokens, context_length: config.context_length, status: "training", updated_at: new Date().toISOString() }) });

    const jobId = crypto.randomUUID();
    const userFolder = Buffer.from(email).toString("base64url");
    const datasetPath = `${userFolder}/${jobId}.json`;

    const upload = await fetch(
      `${url}/storage/v1/object/faruvo-training-datasets/${datasetPath}`,
      {
        method: "POST",
        headers: headers(key, { "x-upsert": "false" }),
        body: dataset,
      },
    );
    if (!upload.ok) {
      const detail = await upload.text();
      throw new Error(`Falha ao salvar dataset no Supabase Storage: ${detail.slice(0, 240)}`);
    }

    const insert = await fetch(`${url}/rest/v1/training_jobs`, {
      method: "POST",
      headers: headers(key, { Prefer: "return=representation" }),
      body: JSON.stringify({
        id: jobId,
        user_id: email,
        status: "queued",
        model_name: selectedModel.display_name,
        model_id: modelId,
        dataset_path: datasetPath,
        config,
        metrics: {},
      }),
    });
    if (!insert.ok) {
      await fetch(`${url}/storage/v1/object/faruvo-training-datasets/${datasetPath}`, {
        method: "DELETE",
        headers: headers(key),
      });
      throw new Error("Falha ao registrar a sessão de treinamento no Supabase.");
    }

    const workerUrl = process.env.TRAINING_WORKER_URL?.replace(/\/$/, "");
    const workerToken = process.env.TRAINING_WORKER_TOKEN;
    if (!workerUrl || !workerToken) {
      return Response.json({
        job: { id: jobId, status: "queued", config },
        warning: "Sessão salva. Configure TRAINING_WORKER_URL e TRAINING_WORKER_TOKEN para iniciar o worker de treinamento.",
      }, { status: 202 });
    }

    const dispatch = await fetch(`${workerUrl}/jobs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${workerToken}`,
      },
      body: JSON.stringify({ job_id: jobId }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!dispatch.ok) {
      const detail = await dispatch.text();
      return Response.json({
        job: { id: jobId, status: "queued", config },
        warning: `Sessão salva, mas o worker não confirmou o início: ${detail.slice(0, 180)}`,
      }, { status: 202 });
    }

    return Response.json({ job: { id: jobId, status: "running", config } }, { status: 202 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Não foi possível iniciar o treinamento." },
      { status: 503 },
    );
  }
}
