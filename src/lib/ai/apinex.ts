const APINEX_BASE_URL = "https://api.apinex.bond/v1";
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
      ? [...new Set(payload.data.map((item) => item?.id).filter((id): id is string => typeof id === "string" && /^[a-zA-Z0-9._:/-]{1,160}$/.test(id)))].sort((a, b) => a.localeCompare(b))
      : [];
    if (!ids.length) throw new Error("A APInex não retornou modelos válidos.");
    cachedModels = ids;
    cachedAt = Date.now();
    return ids;
  })();
  try { return await inFlight; } finally { inFlight = null; }
}

export async function isValidApinexModel(model: string) {
  return (await getApinexModels()).includes(model);
}
