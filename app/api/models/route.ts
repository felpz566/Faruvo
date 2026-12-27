import { auth } from "@/auth";
import { getApinexModels } from "@/lib/ai/apinex";
import { getOpenRouterModels } from "@/lib/ai/openrouter-models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta para consultar os modelos." }, { status: 401 });

  const [apinexResult, openrouterResult] = await Promise.allSettled([
    getApinexModels(),
    getOpenRouterModels(),
  ]);
  const apinexModels = apinexResult.status === "fulfilled" ? apinexResult.value : [];
  const openrouterModels = openrouterResult.status === "fulfilled" ? openrouterResult.value : [];

  if (!apinexModels.length && !openrouterModels.length) {
    const errors = [apinexResult, openrouterResult]
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => result.reason instanceof Error ? result.reason.message : "Falha ao consultar o provedor.");
    return Response.json({ error: errors.join(" ") || "Nenhum catálogo de modelos está disponível." }, { status: 503 });
  }

  return Response.json(
    { apinexModels, openrouterModels },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
