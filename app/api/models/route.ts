import { getApinexModels } from "@/lib/ai/apinex";
import { getOpenRouterModels } from "@/lib/ai/openrouter-models";
import { MODEL_CATALOG } from "@/lib/ai/model-catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Model IDs are public catalogue metadata; provider credentials never leave this route.
export async function GET() {
  const [apinexResult, openrouterResult] = await Promise.allSettled([
    getApinexModels(),
    getOpenRouterModels(),
  ]);
  const apinexModels = apinexResult.status === "fulfilled" ? apinexResult.value : [];
  const openrouterModels = openrouterResult.status === "fulfilled" ? openrouterResult.value : [];
  const available = apinexModels.length > 0 || openrouterModels.length > 0;
  return Response.json(
    {
      apinexModels,
      openrouterModels,
      catalog: MODEL_CATALOG,
      availability: {
        apinex: apinexResult.status === "fulfilled" ? "online" : "unavailable",
        openrouter: openrouterResult.status === "fulfilled" ? "online" : "unavailable",
      },
      ...(available ? {} : { error: "Os catálogos dos provedores estão temporariamente indisponíveis." }),
    },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}
