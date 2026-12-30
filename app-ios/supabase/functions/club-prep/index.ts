// MATSAFE — club-prep : dossier de prise de contact envoyé au gérant d'une salle, depuis le CRM.
//   POST { action:"mail", t }                    t = jeton du dossier (créé par le CRM il y a moins de 10 min) → e-mail au gérant
//   POST { action:"get", t }                     → salle, dates proposées, date choisie, documents déjà reçus
//   POST { action:"choose", t, slot }            → date d'audit choisie parmi les dates proposées (prévient contact@)
//   POST { action:"upload", t, kind, name, type, data } → document déposé (base64) dans le stockage privé « dossiers »,
//                                                  envoyé aussi en pièce jointe à contact@
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const later = (p: Promise<unknown>) => { const q = p.catch((e) => console.error("mail", String(e))); try { EdgeRuntime?.waitUntil(q); } catch (_) { /* local */ } };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const env = (n: string) => { const v = Deno.env.get(n); if (!v) throw new Error("missing " + n); return v; };
const svc = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const ADMIN_TO = Deno.env.get("MATSAFE_ADMIN_EMAIL") || "contact@matsafe.fr";
const PAGES = "https://nnphdzg9pv-bit.github.io/matsafe-/docs";
const PDF_URL = `${PAGES}/documents/comment-se-passe-l-audit-matsafe.pdf`;
const PDF_NAME = "Comment se passe l’audit MATSAFE.pdf";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX64 = /^[a-f0-9]{64}$/;
const VALID_DAYS = 90;
const KINDS: Record<string, string> = { kbis: "Kbis", assurance: "Attestation d'assurance", produits: "Fiches des produits", planning: "Planning des cours", photos: "Photos de la salle", convention: "Convention signée" };
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic" };
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function rand(n = 5) { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function sendMail(to: string, subject: string, html: string, attachments?: { filename: string; content: Uint8Array; type?: string }[]) {
  const user = Deno.env.get("SMTP_USER") || "contact@matsafe.fr";
  const tr = nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") || "smtp.zoho.eu", port: Number(Deno.env.get("SMTP_PORT") || 465), secure: true, auth: { user, pass: env("SMTP_PASS") } });
  const msg = { from: `MATSAFE <${user}>`, to, subject, html,
    attachments: (attachments || []).map((a) => ({ filename: a.filename, content: Buffer.from(a.content), contentType: a.type || "application/pdf" })) };
  // La première connexion au serveur d'envoi se coupe parfois (fin de fichier inattendue) : une seconde tentative suffit.
  try { await tr.sendMail(msg); }
  catch (e) { console.error("smtp retry", String(e)); await new Promise((r) => setTimeout(r, 1500)); await tr.sendMail(msg); }
}
const FONT = "'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif";
function mail(inner: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F2F0EC;font-family:${FONT};color:#161718">
<div style="max-width:520px;margin:0 auto;padding:32px 18px 28px">
<div style="text-align:center;margin:0 0 22px"><img src="${PAGES}/logo-matsafe.png" alt="MATSAFE" width="110" style="width:110px;height:auto;border:0"></div>
<div style="background:#FFFFFF;border-radius:20px;padding:24px 22px">${inner}</div>
<p style="text-align:center;color:#9A9D97;font-size:12px;margin:18px 0 0">MATSAFE · contact@matsafe.fr</p>
</div></body></html>`;
}
const h1 = (s: string) => `<p style="margin:0 0 6px;font-size:22px;font-weight:800;letter-spacing:-.02em;line-height:1.2;color:#161718">${s}</p>`;
const eb = (s: string) => `<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9A9D97">${s}</p>`;
const p = (s: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#5C5F5B">${s}</p>`;
const button = (href: string, label: string) => `<p style="margin:20px 0 4px"><a href="${href}" style="display:inline-block;background:#161718;color:#FFFFFF;text-decoration:none;padding:14px 22px;border-radius:999px;font-weight:700;font-size:15px">${label}</a></p>`;
const link = (href: string, label: string) => `<a href="${href}" style="color:#161718;font-weight:700">${label}</a>`;
function slotTxt(iso: string) {
  const d = new Date(iso); if (isNaN(d.getTime())) return "";
  const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" }).format(d);
  const [h, m] = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(d).split(":");
  return `${day} à ${Number(h)} h${m !== "00" ? " " + m : ""}`;
}
let pdfP: Promise<Uint8Array> | null = null;
const prepPdf = () => (pdfP ||= fetch(PDF_URL).then((r) => { if (!r.ok) throw new Error("pdf"); return r.arrayBuffer(); }).then((b) => new Uint8Array(b)).catch((e) => { pdfP = null; throw e; }));
async function byToken(db: any, t: string) {
  if (!HEX64.test(t)) return null;
  const { data } = await db.from("club_prep").select("*").eq("token_hash", await sha256(t)).maybeSingle();
  if (!data || Date.now() - Date.parse(data.created_at) > VALID_DAYS * 864e5) return null;
  return data;
}
const slotsOf = (pr: any) => (Array.isArray(pr.slots) ? pr.slots : []).filter((s: unknown) => typeof s === "string" && !isNaN(Date.parse(s as string))) as string[];
const publicDocs = (pr: any) => (Array.isArray(pr.docs) ? pr.docs : []).map((d: any) => ({ kind: d.kind, name: d.name, at: d.at }));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const db = svc();
  const pr: any = await byToken(db, String(b.t || ""));
  if (!pr) return json({ error: "bad_link" }, 404);
  const url = `${PAGES}/dossier.html?t=${String(b.t)}`;

  // ---- E-mail de prise de contact (envoyé une fois, juste après sa création par le CRM) ----
  if (b.action === "mail") {
    if (pr.mailed_at || Date.now() - Date.parse(pr.created_at) > 10 * 60e3) return json({ error: "expired" }, 409);
    if (!EMAIL_RE.test(pr.email)) return json({ error: "bad_email" }, 400);
    const slots = slotsOf(pr);
    let pdf: Uint8Array | null = null; try { pdf = await prepPdf(); } catch (_) { /* e-mail sans pièce jointe */ }
    const html = mail(eb("Audit MATSAFE") + h1(esc(pr.club_name))
      + p(`${pr.contact_name ? "Bonjour " + esc(pr.contact_name) + "," : "Bonjour,"}<br><br>Pour préparer l'audit MATSAFE de votre salle, voici les trois étapes à suivre.`)
      + p(`<b style="color:#161718">1. Choisissez la date de l'audit</b>${slots.length ? "<br>" + slots.map((s) => "· " + esc(slotTxt(s))).join("<br>") : ""}`)
      + p(`<b style="color:#161718">2. Déposez vos documents</b><br>Kbis, attestation d'assurance, fiches des produits, planning des cours, photos de la salle.`)
      + p(`<b style="color:#161718">3. Signez la convention</b><br>${pr.convention_url ? link(esc(pr.convention_url), "Signer la convention en ligne") : "Le lien de signature vous sera envoyé séparément."}`)
      + button(url, "Choisir la date et déposer les documents")
      + p(`<span style="font-size:13px">Le déroulé de l'audit est joint en PDF.</span>`));
    try { await sendMail(pr.email, `Préparer votre audit MATSAFE · ${pr.club_name}`, html, pdf ? [{ filename: PDF_NAME, content: pdf }] : []); }
    catch (e) { console.error("mail", String(e)); return json({ error: "mail_failed" }, 502); }
    await db.from("club_prep").update({ mailed_at: new Date().toISOString() }).eq("id", pr.id);
    return json({ ok: true, email: pr.email });
  }

  if (b.action === "get") {
    return json({ ok: true, club: pr.club_name, contact: pr.contact_name, slots: slotsOf(pr), chosen: pr.chosen_slot, convention: pr.convention_url || null, docs: publicDocs(pr), kinds: KINDS });
  }

  if (b.action === "choose") {
    const slot = String(b.slot || ""); const slots = slotsOf(pr);
    const hit = slots.find((s) => Date.parse(s) === Date.parse(slot));
    if (!hit) return json({ error: "bad_slot" }, 400);
    const { error } = await db.from("club_prep").update({ chosen_slot: hit, chosen_at: new Date().toISOString() }).eq("id", pr.id);
    if (error) return json({ error: "server" }, 500);
    if (Date.parse(pr.chosen_slot || "") !== Date.parse(hit)) {
      later(sendMail(ADMIN_TO, `Date d'audit choisie · ${pr.club_name} · ${slotTxt(hit)}`, mail(eb("Date d'audit choisie") + h1(esc(pr.club_name))
        + p(`${esc(pr.contact_name || "Le gérant")} a choisi le <b style="color:#161718">${esc(slotTxt(hit))}</b> pour l'audit.<br>La date est reportée dans le CRM.`))));
    }
    return json({ ok: true, chosen: hit });
  }

  if (b.action === "upload") {
    const kind = String(b.kind || ""); if (!KINDS[kind]) return json({ error: "bad_kind" }, 400);
    const type = String(b.type || ""); const ext = TYPES[type]; if (!ext) return json({ error: "bad_type" }, 400);
    const raw = String(b.data || "").replace(/^data:[^;]+;base64,/, "");
    let bytes: Uint8Array; try { bytes = Uint8Array.from(atob(raw), (ch) => ch.charCodeAt(0)); } catch { return json({ error: "bad_file" }, 400); }
    if (bytes.length < 100 || bytes.length > 10_485_760) return json({ error: "too_big" }, 400);
    const docs = Array.isArray(pr.docs) ? pr.docs : [];
    if (docs.length >= 40) return json({ error: "too_many" }, 400);
    const name = String(b.name || KINDS[kind]).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 120) || KINDS[kind];
    const path = `${pr.id}/${kind}-${rand()}.${ext}`;
    const { error } = await db.storage.from("dossiers").upload(path, bytes, { contentType: type });
    if (error) return json({ error: "upload_failed" }, 500);
    const at = new Date().toISOString();
    // Relecture juste avant l'écriture : deux envois rapprochés ne s'effacent pas.
    const { data: cur } = await db.from("club_prep").select("docs").eq("id", pr.id).maybeSingle();
    const next = [...(Array.isArray(cur?.docs) ? cur.docs : []), { kind, name, path, type, at }];
    const { error: e2 } = await db.from("club_prep").update({ docs: next }).eq("id", pr.id);
    if (e2) return json({ error: "server" }, 500);
    later(sendMail(ADMIN_TO, `Document reçu · ${pr.club_name} · ${KINDS[kind]}`, mail(eb("Document reçu") + h1(esc(pr.club_name))
      + p(`${esc(pr.contact_name || "Le gérant")} a déposé : <b style="color:#161718">${esc(KINDS[kind])}</b> (${esc(name)}).<br>Le document est joint à cet e-mail et marqué reçu dans le CRM.`)),
      [{ filename: name.toLowerCase().endsWith("." + ext) ? name : `${name}.${ext}`, content: bytes, type }]));
    return json({ ok: true, docs: publicDocs({ docs: next }) });
  }

  return json({ error: "action" }, 400);
});
