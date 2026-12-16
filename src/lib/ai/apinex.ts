import { FAV_LUNAR_MODEL_ID } from "@/lib/ai/fav-lunar";

const APINEX_BASE_URL = "https://api.apinex.bond/v1";
// Allowlist only models confirmed as eligible for the daily free allowance and compatible with Chat Completions.
// Keep this list conservative: subscription-only free/* entries and the Decisions-only model are excluded.
const DAILY_FREE_MODELS = new Set([
  "free/glm-5.3-flashx",
  "free/hy4-flash",
  "free/gemini-4-hydrogen",
  "free/mimo-v2.6-pro",
  "free/qwen-3.8-max",
  "free/kimi-k3",
  "free/deepseek-v4.1-flash",
  "free/gemini-3.8-flash",
  "free/glm-5.3-flash",
  "free/deepseek-v4-pro-0813",
  "free/deepseek-v4-flash-0731",
  "free/muse-spark-1.3",
  "free/hy4",
  "free/glm-5.3",
  "free/minimax-m3.1-flash",
  "free/gpt-6-luna",
]);

export const DEFAULT_APINEX_FREE_MODEL = "free/deepseek-v4.1-flash";

let cachedModels: string[] = [];
let cachedAt = 0;
let inFlight: Promise<string[]> | null = null;

export async function getApinexModels(force = false): Promise<string[]> {
  const apiKey = process.env.APINEX_API_KEY;
  if (!apiKey) throw new Error("APINEX_API_KEY não está configurada no servidor.");
  if (!force && cachedModels.length && Date.now() - cachedAt < 5 * 60_000) return cachedModels;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const response = await fetch(`${APINEX_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`APInex não conseguiu listar os modelos (HTTP ${response.status}).`);
    const payload = await response.json() as { data?: Array<{ id?: unknown }> };
    const ids = Array.isArray(payload.data)
      ? [...new Set(payload.data
          .map((item) => item?.id)
          .filter((id): id is string => typeof id === "string" && DAILY_FREE_MODELS.has(id)))].sort((a, b) => a.localeCompare(b))
      : [];
    if (!ids.length) throw new Error("A APInex não retornou modelos válidos.");
    cachedModels = ids;
    cachedAt = Date.now();
    return ids;
  })();
  try { return await inFlight; } finally { inFlight = null; }
}

export async function isValidApinexModel(model: string) {
  return model === FAV_LUNAR_MODEL_ID || (DAILY_FREE_MODELS.has(model) && (await getApinexModels()).includes(model));
}
