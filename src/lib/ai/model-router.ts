export type TaskKind = "writing" | "programming" | "reasoning";

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const MODEL_CACHE_TTL = 5 * 60_000;

type CatalogModel = {
  id?: string;
  architecture?: { output_modalities?: string[] };
  pricing?: {
    prompt?: string | number;
    completion?: string | number;
  };
};

type ModelListResponse = {
  data?: CatalogModel[];
};

const modelCache = new Map<TaskKind, { model: string; expiresAt: number }>();

export function classifyTask(text: string): TaskKind {
  const normalized = text.toLocaleLowerCase("pt-BR");

  const programmingSignals =
    /\\b(c[oó]digo|programa[cç][aã]o|programar|programador|desenvolver|desenvolvimento|corrigir|corrija|corrige|refatorar|implementar|implemente|implementei|altere|altera|adicionar|adicione|site|website|aplicativo|aplica[cç][aã]o|software|app|bug|debug|refator|fun[cç][aã]o|classe|typescript|javascript|python|java|kotlin|luau|lua|roblox|react|next\\.js|html|css|sql|api|backend|frontend|terminal|npm|gradle|apk|\\.tsx?|\\.jsx?|\\.py|\\.lua)\\b/.test(normalized) ||
    /\\bsistema\\s+(de|para)\\s+(login|pagamento|gest[aã]o|estoque|usu[aá]rio|autentica[cç][aã]o)\\b/.test(normalized);

  if (programmingSignals) return "programming";

  const reasoningSignals =
    /\\b(passo a passo|racioc[ií]nio|raciocinar|analise|an[aá]lise|compare|comparar|avalie|avaliar|estrat[eé]gia|planeje|planejar|provar|demonstre|deduza|l[oó]gica|matem[aá]tica|complex[oa]|por que|por quê|causa|consequ[eê]ncia|trade-?off)\\b/.test(normalized);

  if (reasoningSignals || normalized.length > 1800) return "reasoning";
  return "writing";
}

function isFreeTextModel(model: CatalogModel): boolean {
  const outputs = model.architecture?.output_modalities;
  const promptPrice = Number(model.pricing?.prompt);
  const completionPrice = Number(model.pricing?.completion);

  return Boolean(
    model.id &&
    (!outputs || outputs.includes("text")) &&
    Number.isFinite(promptPrice) &&
    Number.isFinite(completionPrice) &&
    promptPrice === 0 &&
    completionPrice === 0,
  );
}

async function getCatalogModel(token: string, task: TaskKind): Promise<string> {
  const cached = modelCache.get(task);
  if (cached && cached.expiresAt > Date.now()) return cached.model;

  const params = new URLSearchParams();
  if (task === "programming") {
    params.set("category", "programming");
    params.set("sort", "intelligence-high-to-low");
  } else if (task === "reasoning") {
    params.set("sort", "intelligence-high-to-low");
  } else {
    params.set("sort", "most-popular");
  }

  const response = await fetch(`${OPENROUTER_BASE_URL}/models?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Não foi possível consultar o catálogo gratuito do OpenRouter (HTTP ${response.status}).`);
  }

  const payload = (await response.json()) as ModelListResponse;
  const selected = payload.data?.find(isFreeTextModel)?.id;

  if (!selected) {
    throw new Error("Nenhum modelo gratuito compatível está disponível para esta tarefa no momento. Tente novamente mais tarde.");
  }

  modelCache.set(task, { model: selected, expiresAt: Date.now() + MODEL_CACHE_TTL });
  return selected;
}

export async function selectModel(token: string, task: TaskKind): Promise<string> {
  // Never fall back to openrouter/auto: its routing can select paid models.
  return getCatalogModel(token, task);
}
