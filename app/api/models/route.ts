import { auth } from "@/auth";
import { getApinexModels } from "@/lib/ai/apinex";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta para consultar os modelos." }, { status: 401 });
  if (!process.env.APINEX_API_KEY) return Response.json({ error: "APINEX_API_KEY ainda não foi configurada na Vercel." }, { status: 503 });
  try {
    const models = await getApinexModels();
    return Response.json({ models, provider: "APInex" }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Não foi possível consultar o catálogo APInex." }, { status: 502 });
  }
}
