import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: "Entre na sua conta." }, { status: 401 });
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return Response.json({ error: "Supabase não configurado." }, { status: 503 });
  const response = await fetch(`${url}/rest/v1/faruvo_models?select=*&status=neq.archived&order=created_at.asc`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store",
  });
  if (!response.ok) return Response.json({ error: "Não foi possível carregar os modelos." }, { status: 503 });
  return Response.json({ models: await response.json() });
}
