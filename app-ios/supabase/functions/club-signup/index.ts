// MatSafe — club-signup : un gérant crée le compte de sa salle depuis l'app.
//   POST { action:"prepare", email }                      → crée l'accès e-mail s'il n'existe pas (le code est ensuite envoyé par l'app)
//   POST { action:"create", emailToken, gerant:{...}, salle:{...} }  (en-tête Authorization = session de l'appareil)
//        → salle « candidate » (invisible des adhérents), gérant rattaché, appareil relié, e-mail à MatSafe
//   POST { action:"decide", t, a, confirm }               → page docs/valider-salle.html (lien reçu par MatSafe)
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
// Envoi d'e-mail après la réponse : la connexion SMTP est lente et ne doit pas bloquer l'app.
const later = (p: Promise<unknown>) => { const q = p.catch((e) => console.error("mail", String(e))); try { EdgeRuntime?.waitUntil(q); } catch (_) { /* local */ } };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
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
  const tr = nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") || "smtp.zoho.eu", port: Number(Deno.env.get("SMTP_PORT") || 465), secure: true,
    auth: { user, pass: env("SMTP_PASS") } });
  await tr.sendMail({ from: `MatSafe <${user}>`, to, subject, html });
}
async function lookupSiret(siret: string) {
  try {
    const r = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${siret}&per_page=1`, { headers: { "Accept": "application/json" } });
    if (!r.ok) return null;
    const j: any = await r.json();
    const res = (j.results || [])[0]; if (!res) return null;
    const et = (res.matching_etablissements || []).find((e: any) => e.siret === siret) || (res.siege && res.siege.siret === siret ? res.siege : null);
    if (!et) return null;
    const cp = String(et.code_postal || ""), city = String(et.libelle_commune || "");
    let street = String(et.adresse || "");
    const tail = `${cp} ${city}`.trim();
    if (tail && street.toUpperCase().endsWith(tail.toUpperCase())) street = street.slice(0, street.length - tail.length).trim();
    const ens = (et.liste_enseignes && et.liste_enseignes[0]) || et.nom_commercial || "";
    return { legal: String(res.nom_raison_sociale || res.nom_complet || ""), sign: String(ens || ""), address: street, postal: cp, city, active: et.etat_administratif === "A" };
  } catch (_) { return null; }
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = svc();

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  // ---- Décision MatSafe (page docs/valider-salle.html, lien reçu par e-mail) ----
  if (b.action === "decide") {
    const t = String(b.t || ""), a = String(b.a || "");
    if (!/^[a-f0-9]{64}$/.test(t) || !["valider", "refuser"].includes(a)) return json({ error: "bad_link" }, 400);
    const { data: sg } = await db.from("club_signups").select("id, club_id, email, first_name, validated_at, refused_at").eq("token_hash", await sha256(t)).maybeSingle();
    if (!sg) return json({ error: "bad_link" }, 404);
    const { data: club } = await db.from("clubs").select("id, name").eq("id", (sg as any).club_id).maybeSingle();
    const cname = (club as any)?.name || "La salle";
    if ((sg as any).validated_at) return json({ ok: true, state: "validated", club: cname });
    if ((sg as any).refused_at) return json({ ok: true, state: "refused", club: cname });
    if (!b.confirm) return json({ ok: true, state: "pending", club: cname });
    const now = new Date().toISOString();
    if (a === "valider") {
      await db.from("clubs").update({ status: "preparation", validated_at: now }).eq("id", (sg as any).club_id).eq("status", "candidate");
      await db.from("club_signups").update({ validated_at: now }).eq("id", (sg as any).id);
      later(sendMail((sg as any).email, `${cname} est validée`,
        `<p>Bonjour ${esc((sg as any).first_name)},</p><p>Le compte de <b>${esc(cname)}</b> est validé par MatSafe.</p><p>Prochaine étape : nous vous contactons pour organiser l'audit de la salle. La salle sera visible des adhérents dans l'app une fois labellisée.</p><p>L'équipe MatSafe</p>`));
      return json({ ok: true, state: "validated", club: cname });
    }
    await db.from("clubs").update({ active: false }).eq("id", (sg as any).club_id).eq("status", "candidate");
    await db.from("club_signups").update({ refused_at: now }).eq("id", (sg as any).id);
    await db.from("device_bindings").update({ active: false, revoked_at: now }).eq("club_id", (sg as any).club_id).eq("active", true);
    return json({ ok: true, state: "refused", club: cname });
  }

  // ---- Recherche SIRET (registre public des entreprises) ----
  if (b.action === "siret") {
    const siret = String(b.siret || "").replace(/\D/g, "");
    if (!/^\d{14}$/.test(siret)) return json({ error: "bad_siret" }, 400);
    const r = await lookupSiret(siret);
    if (!r) return json({ ok: true, found: false });
    return json({ ok: true, found: true, ...r });
  }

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
  const legal = clean(s.legal, 120), siret = String(s.siret || "").replace(/\D/g, ""), cmail = (clean(s.email).toLowerCase() || email), cphone = clean(s.phone, 30);
  const reg = /^\d{14}$/.test(siret) ? await lookupSiret(siret) : null;
  const addr2 = address || reg?.address || "", postal2 = postal || reg?.postal || "", city2 = city || reg?.city || "";
  const legal2 = legal || reg?.legal || "";
  const missing = [];
  if (!first) missing.push("first"); if (!last) missing.push("last"); if (!name) missing.push("name"); if (!addr2) missing.push("address");
  if (!/^\d{5}$/.test(postal2)) missing.push("postal"); if (!city2) missing.push("city");
  if (!/^\d{14}$/.test(siret)) missing.push("siret");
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

  const { data: club, error: cErr } = await db.from("clubs").insert({ matsafe_code: code, name, address: addr2, postal_code: postal2, city: city2, status: "candidate", active: true,
    public_slug: slug, legal_name: legal2 || null, siret, contact_email: cmail, contact_phone: cphone || null }).select("id, name, public_slug").single();
  if (cErr || !club) return json({ error: "club_failed" }, 500);
  const clubId = (club as any).id;
  const { data: member, error: mErr } = await db.from("club_members").insert({ club_id: clubId, role_in_club: "club_direction", display_name: first, role_label: "Direction", active: true }).select("id").single();
  if (mErr || !member) { await db.from("clubs").delete().eq("id", clubId); return json({ error: "member_failed" }, 500); }
  const now = new Date().toISOString();
  await db.from("device_bindings").update({ active: false, revoked_at: now }).eq("auth_user_id", dev.user.id).eq("active", true);
  await db.from("device_bindings").insert({ club_id: clubId, member_id: (member as any).id, auth_user_id: dev.user.id, user_agent: req.headers.get("User-Agent") ?? null, last_seen_at: now });

  const token = randToken();
  await db.from("club_signups").insert({ club_id: clubId, user_id: who.id, email, first_name: first, last_name: last, phone: phone || null, token_hash: await sha256(token) });

  const link = `https://nnphdzg9pv-bit.github.io/matsafe-/docs/valider-salle.html?t=${token}`;
  const btn = (a: string, l: string, bg: string) => `<a href="${link}&a=${a}" style="display:inline-block;background:${bg};color:#fff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:600;margin-right:8px">${l}</a>`;
  later(sendMail(ADMIN_TO, `Nouvelle salle à valider : ${name}`,
      `<p><b>${esc(name)}</b><br>${esc(addr2)}, ${esc(postal2)} ${esc(city2)}</p>
       <p><b>Structure</b><br>${esc(legal2 || "—")}<br>SIRET ${esc(siret)} · ${reg ? (reg.active ? "trouvé au registre, établissement actif" : "trouvé au registre, établissement FERMÉ") : "non trouvé au registre"}</p>
       <p><b>Gérant</b><br>${esc(first)} ${esc(last)}<br>${esc(email)}${phone ? " · " + esc(phone) : ""}</p>
       <p>${btn("valider", "Valider la salle", "#111")}${btn("refuser", "Refuser", "#888")}</p>`));


  return json({ ok: true, club: { id: clubId, name: (club as any).name, slug: (club as any).public_slug }, member: { id: (member as any).id, name: first } });
});
