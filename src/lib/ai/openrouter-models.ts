const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

let cachedModels: string[] = [];
let cachedAt = 0;
let inFlight: Promise<string[]> | null = null;

export async function getOpenRouterModels(force = false): Promise<string[]> {
  const apiKey = process.env.OPEN_ROUTER_TOKEN;
  if (!apiKey) throw new Error("OPEN_ROUTER_TOKEN não está configurada no servidor.");
  if (!force && cachedModels.length && Date.now() - cachedAt < 5 * 60_000) return cachedModels;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    const response = await fetch(OPENROUTER_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`OpenRouter não conseguiu listar os modelos (HTTP ${response.status}).`);
    const payload = await response.json() as { data?: Array<{ id?: unknown }> };
    const ids = Array.isArray(payload.data)
      ? [...new Set(payload.data
          .map((item) => item?.id)
          .filter((id): id is string => typeof id === "string" && id.endsWith(":free")))]
          .sort((a, b) => a.localeCompare(b))
      : [];
    if (!ids.length) throw new Error("O OpenRouter não retornou modelos gratuitos.");
    cachedModels = ids;
    cachedAt = Date.now();
    return ids;
  })();

  try { return await inFlight; } finally { inFlight = null; }
}

export async function isValidOpenRouterModel(model: string) {
  return model.endsWith(":free") && (await getOpenRouterModels()).includes(model);
}
