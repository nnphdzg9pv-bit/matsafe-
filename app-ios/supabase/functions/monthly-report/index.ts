// MatSafe — monthly-report : fabrique le compte rendu mensuel d'un club en PDF.
// GET /functions/v1/monthly-report?club=<slug>&month=YYYY-MM  (month facultatif : par défaut le mois précédent)
// Public comme get_public_month : uniquement des chiffres du club, rien de nominatif.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildReport } from "./report.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CDN = "https://cdn.jsdelivr.net/npm/";
const SRC = {
  title: CDN + "@fontsource/archivo@5.3.1/files/archivo-latin-900-normal.woff",
  bold: CDN + "@fontsource/archivo@5.3.1/files/archivo-latin-800-normal.woff",
  semi: CDN + "@fontsource/ibm-plex-sans@5.3.1/files/ibm-plex-sans-latin-600-normal.woff",
  regular: CDN + "@fontsource/ibm-plex-sans@5.3.1/files/ibm-plex-sans-latin-400-normal.woff",
  logo: "https://nnphdzg9pv-bit.github.io/matsafe-/assets/logo-matsafe-red.png",
};
let cache: any = null;
async function assets() {
  if (cache) return cache;
  const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error("asset " + r.status + " " + u); return new Uint8Array(await r.arrayBuffer()); };
  const [title, bold, semi, regular, logo] = await Promise.all([SRC.title, SRC.bold, SRC.semi, SRC.regular, SRC.logo].map(get));
  cache = { logo, fonts: { title, bold, semi, regular } };
  return cache;
}
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const u = new URL(req.url);
    const slug = (u.searchParams.get("club") || "").trim().toLowerCase();
    const month = u.searchParams.get("month");
    if (!/^[a-z0-9-]{2,60}$/.test(slug) || (month && !/^\d{4}-\d{2}$/.test(month))) return new Response("bad", { status: 400, headers: CORS });
    const { data: club } = await db.from("clubs").select("name, joined_at, last_control_on").eq("public_slug", slug).eq("active", true).maybeSingle();
    if (!club) return new Response("notfound", { status: 404, headers: CORS });
    const { data: st, error } = await db.rpc("get_public_month", { p_slug: slug, p_month: month ? month + "-01" : null });
    if (error || !st) return new Response("nodata", { status: 500, headers: CORS });
    const pdf = await buildReport({
      clubName: club.name, month: st.month, done: st.done ?? 0, prevDone: st.prevDone ?? 0,
      zones: st.zones ?? 0, reported: st.reported ?? 0, fixed: st.fixed ?? 0,
      labelSince: club.joined_at ? new Date(club.joined_at).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }) : null,
      lastControl: club.last_control_on || null,
    }, await assets());
    const m = String(st.month).slice(0, 7);
    return new Response(pdf, { headers: { ...CORS, "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="matsafe-compte-rendu-${m}.pdf"`, "Cache-Control": "public, max-age=3600" } });
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500, headers: CORS });
  }
});

