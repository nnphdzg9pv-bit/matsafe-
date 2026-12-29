// MatSafe — club-signup : un gérant crée le compte de sa salle depuis l'app.
//   POST { action:"prepare", email }                      → crée l'accès e-mail s'il n'existe pas (le code est ensuite envoyé par l'app)
//   POST { action:"create", emailToken, gerant:{...}, salle:{...} }  (en-tête Authorization = session de l'appareil)
//        → salle « candidate » (invisible des adhérents), gérant rattaché, appareil relié, e-mail à MatSafe
//   GET  ?t=<jeton>&a=valider|refuser                     → lien reçu par MatSafe dans l'e-mail
import { createClient } from "jsr:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const env = (n: string) => { const v = Deno.env.get(n); if (!v) throw new Error("missing " + n); return v; };
const svc = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const ADMIN_TO = Deno.env.get("MATSAFE_ADMIN_EMAIL") || "contact@matsafe.fr";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const clean = (s: unknown, max = 160) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randToken() { const a = new Uint8Array(32); crypto.getRandomValues(a); return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join(""); }
function slugify(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "salle";
}
async function sendMail(to: string, subject: string, html: string) {
  const user = Deno.env.get("SMTP_USER") || "contact@matsafe.fr";
  const client = new SMTPClient({ connection: { hostname: Deno.env.get("SMTP_HOST") || "smtp.zoho.eu", port: Number(Deno.env.get("SMTP_PORT") || 465), tls: true,
    auth: { username: user, password: env("SMTP_PASS") } } });
  try { await client.send({ from: `MatSafe <${user}>`, to, subject, html }); } finally { await client.close(); }
}
const page = (title: string, msg: string) => new Response(
  `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
  <body style="font-family:-apple-system,Helvetica,Arial,sans-serif;background:#f1efeb;margin:0;padding:40px 20px;color:#111">
  <div style="max-width:440px;margin:auto;background:#fff;border-radius:18px;padding:28px"><p style="color:#c8102e;font-weight:800;letter-spacing:.04em;margin:0 0 18px">MATSAFE</p>
  <h1 style="font-size:22px;margin:0 0 10px">${esc(title)}</h1><p style="line-height:1.5;margin:0;color:#444">${msg}</p></div></body></html>`,
  { headers: { "Content-Type": "text/html; charset=utf-8" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = svc();

  // ---- Lien de validation (e-mail reçu par MatSafe) ----
  if (req.method === "GET") {
    const u = new URL(req.url); const t = u.searchParams.get("t") || ""; const a = u.searchParams.get("a") || "";
    if (!/^[a-f0-9]{64}$/.test(t) || !["valider", "refuser"].includes(a)) return page("Lien invalide", "Ce lien n'est pas valable.");
    const { data: s } = await db.from("club_signups").select("id, club_id, email, first_name, validated_at, refused_at").eq("token_hash", await sha256(t)).maybeSingle();
    if (!s) return page("Lien invalide", "Ce lien n'est pas valable.");
    const { data: club } = await db.from("clubs").select("id, name").eq("id", (s as any).club_id).maybeSingle();
    const nm = esc((club as any)?.name || "la salle");
    if ((s as any).validated_at) return page("Déjà validée", `${nm} a déjà été validée.`);
    if ((s as any).refused_at) return page("Déjà refusée", `La demande de ${nm} a déjà été refusée.`);
    if (u.searchParams.get("ok") !== "1") {
      const label = a === "valider" ? "Valider la salle" : "Refuser la demande";
      return page(a === "valider" ? `Valider ${(club as any)?.name || "la salle"} ?` : `Refuser ${(club as any)?.name || "la salle"} ?`,
        `<a href="?t=${t}&a=${a}&ok=1" style="display:inline-block;margin-top:8px;background:#111;color:#fff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:600">${label}</a>`);
    }
    const now = new Date().toISOString();
    if (a === "valider") {
      await db.from("clubs").update({ status: "preparation", validated_at: now }).eq("id", (s as any).club_id).eq("status", "candidate");
      await db.from("club_signups").update({ validated_at: now }).eq("id", (s as any).id);
      try { await sendMail((s as any).email, `${(club as any)?.name || "Votre salle"} est validée`,
        `<p>Bonjour ${esc((s as any).first_name)},</p><p>Le compte de <b>${nm}</b> est validé par MatSafe.</p><p>Prochaine étape : nous vous contactons pour organiser l'audit de la salle. La salle sera visible des adhérents dans l'app une fois labellisée.</p><p>L'équipe MatSafe</p>`); } catch (_) { /* best effort */ }
      return page("Salle validée", `${nm} est validée. Le gérant a été prévenu par e-mail. La salle restera invisible des adhérents jusqu'au label.`);
    }
    await db.from("clubs").update({ active: false }).eq("id", (s as any).club_id).eq("status", "candidate");
    await db.from("club_signups").update({ refused_at: now }).eq("id", (s as any).id);
    await db.from("device_bindings").update({ active: false, revoked_at: now }).eq("club_id", (s as any).club_id).eq("active", true);
    return page("Demande refusée", `La demande de ${nm} est refusée. Le compte est désactivé.`);
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  // ---- Étape 1 : préparer l'accès e-mail ----
  if (b.action === "prepare") {
    const email = clean(b.email).toLowerCase();
    if (!EMAIL_RE.test(email)) return json({ error: "bad_email" }, 400);
    const { error } = await db.auth.admin.createUser({ email, email_confirm: false });
    if (error) {
      const m = String((error as any).code || error.message || "").toLowerCase();
      if (!(m.includes("exists") || m.includes("already") || m.includes("registered"))) return json({ error: "prepare_failed" }, 500);
    }
    return json({ ok: true });
  }

  // ---- Étape 2 : créer la salle ----
  if (b.action !== "create") return json({ error: "bad_action" }, 400);
  const devTok = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: dev } = await db.auth.getUser(devTok);
  if (!dev?.user) return json({ error: "unauthenticated" }, 401);
  const { data: em } = await db.auth.getUser(String(b.emailToken || ""));
  const who = em?.user;
  if (!who || !who.email || !(who.email_confirmed_at || (who as any).confirmed_at)) return json({ error: "email_not_verified" }, 401);
  const email = who.email.toLowerCase();

  const g = b.gerant || {}, s = b.salle || {};
  const first = clean(g.first, 60), last = clean(g.last, 60), phone = clean(g.phone, 30);
  const name = clean(s.name, 80), address = clean(s.address, 160), postal = clean(s.postal, 10), city = clean(s.city, 80);
  const legal = clean(s.legal, 120), siret = String(s.siret || "").replace(/\D/g, ""), cmail = clean(s.email).toLowerCase(), cphone = clean(s.phone, 30);
  const missing = [];
  if (!first) missing.push("first"); if (!last) missing.push("last"); if (!name) missing.push("name"); if (!address) missing.push("address");
  if (!/^\d{5}$/.test(postal)) missing.push("postal"); if (!city) missing.push("city"); if (!legal) missing.push("legal");
  if (!/^\d{14}$/.test(siret)) missing.push("siret"); if (!EMAIL_RE.test(cmail)) missing.push("email"); if (!cphone) missing.push("phone");
  if (missing.length) return json({ error: "missing_fields", fields: missing }, 400);

  // Anti-doublon : une demande en cours par adresse e-mail, une salle par SIRET.
  const { data: dupSiret } = await db.from("clubs").select("id").eq("siret", siret).eq("active", true).limit(1);
  if (dupSiret && dupSiret.length) return json({ error: "siret_exists" }, 409);
  const { data: dupMail } = await db.from("club_signups").select("id").ilike("email", email).is("validated_at", null).is("refused_at", null).limit(1);
  if (dupMail && dupMail.length) return json({ error: "pending_exists" }, 409);

  // Identifiants uniques de la salle.
  const base = slugify(name); let slug = base;
  for (let i = 2; i < 50; i++) { const { data: x } = await db.from("clubs").select("id").ilike("public_slug", slug).limit(1); if (!x || !x.length) break; slug = `${base}-${i}`; }
  const code = slug.toUpperCase();

  const { data: club, error: cErr } = await db.from("clubs").insert({ matsafe_code: code, name, address, postal_code: postal, city, status: "candidate", active: true,
    public_slug: slug, legal_name: legal, siret, contact_email: cmail, contact_phone: cphone }).select("id, name, public_slug").single();
  if (cErr || !club) return json({ error: "club_failed" }, 500);
  const clubId = (club as any).id;
  const { data: member, error: mErr } = await db.from("club_members").insert({ club_id: clubId, role_in_club: "club_direction", display_name: first, role_label: "Direction", active: true }).select("id").single();
  if (mErr || !member) { await db.from("clubs").delete().eq("id", clubId); return json({ error: "member_failed" }, 500); }
  const now = new Date().toISOString();
  await db.from("device_bindings").update({ active: false, revoked_at: now }).eq("auth_user_id", dev.user.id).eq("active", true);
  await db.from("device_bindings").insert({ club_id: clubId, member_id: (member as any).id, auth_user_id: dev.user.id, user_agent: req.headers.get("User-Agent") ?? null, last_seen_at: now });

  const token = randToken();
  await db.from("club_signups").insert({ club_id: clubId, user_id: who.id, email, first_name: first, last_name: last, phone: phone || null, token_hash: await sha256(token) });

  const link = `${env("SUPABASE_URL")}/functions/v1/club-signup?t=${token}`;
  const btn = (a: string, l: string, bg: string) => `<a href="${link}&a=${a}" style="display:inline-block;background:${bg};color:#fff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:600;margin-right:8px">${l}</a>`;
  try {
    await sendMail(ADMIN_TO, `Nouvelle salle à valider : ${name}`,
      `<p><b>${esc(name)}</b><br>${esc(address)}, ${esc(postal)} ${esc(city)}</p>
       <p><b>Structure</b><br>${esc(legal)}<br>SIRET ${esc(siret)}<br>${esc(cmail)} · ${esc(cphone)}</p>
       <p><b>Gérant</b><br>${esc(first)} ${esc(last)}<br>${esc(email)}${phone ? " · " + esc(phone) : ""}</p>
       <p>${btn("valider", "Valider la salle", "#111")}${btn("refuser", "Refuser", "#888")}</p>`);
  } catch (_) { /* la demande est enregistrée même si l'e-mail échoue */ }

  return json({ ok: true, club: { id: clubId, name: (club as any).name, slug: (club as any).public_slug }, member: { id: (member as any).id, name: first } });
});
