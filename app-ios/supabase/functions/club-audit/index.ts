// MATSAFE — club-audit : audit d'une salle par lien e-mail, hors de l'app.
//   POST { action:"send", t, email, name }       t = jeton de validation de la salle → lien d'audit envoyé à l'auditeur
//   POST { action:"get", t }                     t = jeton d'audit → salle, référentiel, réponses (photos en liens temporaires)
//   POST { action:"photo", t, item, data }       photo JPEG (base64) d'une exigence → stockage privé « audits »
//   POST { action:"save", t, answers, auditor }  brouillon, enregistré au fil de l'eau
//   POST { action:"submit", t, answers, verdict, auditor } → rapport figé, e-mail à MATSAFE avec le lien de décision
//   POST { action:"report", d }                  d = jeton de décision → rapport complet
//   POST { action:"decide", d, a, confirm }      a = label | corrections | refus → statut de la salle, e-mail au gérant
//   POST { action:"reaudit", d }                 nouvel audit de la même salle, envoyé au même auditeur
//   POST { action:"pdf", d }                     compte rendu PDF (A4, DA MATSAFE) refait et renvoyé en lien temporaire
//   Partout où « d » est accepté, « r » (empreinte du jeton, lue par le CRM) l'est aussi.
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { Buffer } from "node:buffer";
import { buildAuditPdf, frDate, hm, conclusion } from "./pdf.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const later = (p: Promise<unknown>) => { const q = p.catch((e) => console.error("mail", String(e))); try { EdgeRuntime?.waitUntil(q); } catch (_) { /* local */ } };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const env = (n: string) => { const v = Deno.env.get(n); if (!v) throw new Error("missing " + n); return v; };
const svc = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const ADMIN_TO = Deno.env.get("MATSAFE_ADMIN_EMAIL") || "contact@matsafe.fr";
const PAGES = "https://nnphdzg9pv-bit.github.io/matsafe-/docs";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX64 = /^[a-f0-9]{64}$/;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const clean = (s: unknown, max = 160) => String(s ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const cap = (s: string) => { const x = s.toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); };
const REF: Record<string, [string, string, string]> = {"10": ["o", "ASSAINIR LE MATÉRIEL DE PRÊT DU CLUB", "Gants et protections nettoyés et mis à sécher après chaque usage. Sacs de frappe nettoyés régulièrement."], "11": ["o", "PRÉSERVER L'INTÉGRITÉ DU TATAMI", "Toute zone déchirée ou fissurée est réparée, recouverte ou mise hors d'usage."], "12": ["o", "AÉRER LA SALLE DE COMBAT", "L'air est renouvelé pendant et après les séances, et le tatami sèche après le nettoyage : la chaleur et l'humidité favorisent la prolifération des bactéries et des champignons."], "13": ["o", "DÉSIGNER UN RÉFÉRENT HYGIÈNE", "Une personne identifiée du club est responsable de l'application du protocole d'hygiène, du suivi des nettoyages et de la réponse aux signalements."], "14": ["o", "VALIDER LES NETTOYAGES DU TATAMI", "Enregistrer les nettoyages du tatami dans MATSAFE Club, pour que les pratiquants les voient."], "15": ["o", "AFFICHER LES RÈGLES D'HYGIÈNE DES PRATIQUANTS", "Douche à l'eau et au savon avant et après chaque séance, serviette individuelle, textiles lavés à 60 °C, tenue propre et sèche, ongles courts, cheveux attachés, claquettes hors du tatami, effets personnels non partagés, signalement des lésions."], "16": ["o", "RÉPONDRE AUX SIGNALEMENTS", "Chaque signalement d'un pratiquant reçoit une réponse et, si nécessaire, une correction."], "17": ["g", "MAINTENIR LA PROPRETÉ DE L'ACCUEIL ET DES ESPACES COMMUNS", "Entrée et circulations propres, rangées et dégagées, poubelles vidées selon l'usage."], "01": ["r", "GARANTIR L'HYGIÈNE DES MAINS", "Points d'eau équipés de savon et d'un moyen de séchage, et gel hydroalcoolique disponible en permanence à plusieurs endroits du club. Les points de contact (poignées, interrupteurs, robinets) sont nettoyés fréquemment."], "02": ["r", "DÉSINFECTER LE TATAMI APRÈS CHAQUE SÉANCE", "La surface de combat est nettoyée puis désinfectée après chaque séance, et sans délai en cas de souillure."], "03": ["r", "TRAITER SANS DÉLAI TOUTE EXPOSITION AU SANG", "Arrêt du combat, isolement de la zone, retrait du sang, nettoyage puis désinfection : toujours les deux étapes, toujours dans cet ordre. Le pratiquant qui saigne arrête l'entraînement et ne reprend pas la séance."], "04": ["r", "UTILISER UN DÉSINFECTANT ADAPTÉ", "Un produit bactéricide, fongicide et virucide, utilisé à la bonne dilution et en respectant son temps de pause."], "05": ["r", "DÉDIER UN MATÉRIEL D'ENTRETIEN AU TATAMI", "Serpillière, raclette et seau réservés au tatami, identifiés et jamais utilisés ailleurs."], "06": ["r", "ÉCARTER TOUT PRATIQUANT À RISQUE INFECTIEUX", "En cas de plaie non cicatrisée, de lésion cutanée suspecte d'être de nature infectieuse, de fièvre ou de fatigue inhabituelle, le pratiquant ne s'entraîne pas et est orienté vers une consultation médicale. Reprise à la résolution des symptômes ou après avis médical. Le club ne pose aucun diagnostic."], "07": ["r", "FORMER LES COACHS À LA GESTION DU RISQUE INFECTIEUX", "Chaque coach sait réagir face au sang, à une lésion suspecte ou à une surface souillée."], "08": ["o", "ENTRETENIR LES DOUCHES ET SANITAIRES", "Nettoyage régulier, détartrage si nécessaire et séchage des zones humides."], "09": ["o", "MAINTENIR L'HYGIÈNE DES VESTIAIRES", "Sols, bancs et casiers nettoyés selon la fréquentation."]};
const KEYS = Object.keys(REF).sort(); // "01" … "17" (les clés "10"–"17" passeraient sinon devant)
const STATES: Record<string, string> = { ok: "Conforme", fix: "À corriger", ko: "Non conforme", na: "Non applicable" };
const S_OK = ["ok", "fix", "ko", "na"];
const VERDICTS: Record<string, string> = { ok: "Label recommandé", fix: "Corrections avant le label", ko: "Label déconseillé" };
const COL: Record<string, string> = { r: "#D03828", o: "#E08818", g: "#2F7D4F" };

async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randToken() { const a = new Uint8Array(32); crypto.getRandomValues(a); return Array.from(a).map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function sendMail(to: string, subject: string, html: string, attachments?: { filename: string; content: Uint8Array; type?: string }[]) {
  const user = Deno.env.get("SMTP_USER") || "contact@matsafe.fr";
  const tr = nodemailer.createTransport({ host: Deno.env.get("SMTP_HOST") || "smtp.zoho.eu", port: Number(Deno.env.get("SMTP_PORT") || 465), secure: true, auth: { user, pass: env("SMTP_PASS") } });
  await tr.sendMail({ from: `MATSAFE <${user}>`, to, subject, html,
    attachments: (attachments || []).map((a) => ({ filename: a.filename, content: Buffer.from(a.content), contentType: a.type || "application/pdf" })) });
}

// ---- Compte rendu PDF : polices de l'app (Archivo, IBM Plex Sans) et logo, servis par les pages MATSAFE ----
let assetsP: Promise<any> | null = null;
function pdfAssets() {
  if (!assetsP) {
    const get = (p: string) => fetch(`${PAGES}/${p}`).then((r) => { if (!r.ok) throw new Error("asset " + p); return r.arrayBuffer(); }).then((b) => new Uint8Array(b));
    // Poppins : la police des documents MATSAFE validés (convention, grille tarifaire, présentation).
    assetsP = Promise.all([get("fonts/pdf/Poppins-Regular.ttf"), get("fonts/pdf/Poppins-Medium.ttf"), get("fonts/pdf/Poppins-SemiBold.ttf"),
      get("fonts/pdf/Poppins-Bold.ttf"), get("logo-matsafe.png")])
      .then(([regular, medium, semibold, bold, logo]) => ({ fonts: { regular, medium, semibold, bold }, logo }))
      .catch((e) => { assetsP = null; throw e; });
  }
  return assetsP;
}
const pdfPath = (id: string) => `${id}/compte-rendu.pdf`;
function pdfName(c: any, at?: string | null) {
  const n = String(c?.name || "Salle").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  return `Compte rendu d’audit MATSAFE - ${n} - ${String(at || new Date().toISOString()).slice(0, 10)}.pdf`; // apostrophe typographique : l'apostrophe droite disparaît dans certains logiciels de mail
}
async function loadPhotos(db: any, answers: any) {
  const photos: Record<string, Uint8Array> = {};
  const all: string[] = []; for (const k of KEYS) for (const p of (answers?.[k]?.photos || [])) all.push(p);
  for (const f of ["_s", "_sa"]) if (answers?.[f]?.path) all.push(answers[f].path);
  for (const p of all) {
    try { const { data } = await db.storage.from("audits").download(p); if (data) photos[p] = new Uint8Array(await data.arrayBuffer()); } catch (_) { /* photo ignorée */ }
  }
  return photos;
}
async function makePdf(db: any, au: any, c: any, preloaded?: Record<string, Uint8Array>) {
  const base = await pdfAssets();
  const photos = preloaded || await loadPhotos(db, au.answers);
  const bytes = await buildAuditPdf({
    id: au.id,
    club: { name: c.name, address: nice(c.address), postal: c.postal_code, city: nice(c.city) }, auditor: au.auditor, submitted_at: au.submitted_at,
    verdict: au.verdict, decision: au.decision, decided_at: au.decided_at, answers: au.answers || {}, ref: REF,
  }, { ...base, photos });
  await db.storage.from("audits").upload(pdfPath(au.id), bytes, { contentType: "application/pdf", upsert: true });
  return bytes;
}

// ---- E-mails dans la DA MATSAFE : fond écru, logo centré, carte blanche, bouton noir arrondi ----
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
// Adresses du registre (tout en majuscules) remises en forme : « 21 BOULEVARD RICHARD LENOIR » → « 21 boulevard Richard Lenoir ».
const LOWER = new Set(["de", "du", "des", "la", "le", "les", "et", "à", "a", "au", "aux", "sur", "sous", "en", "bis", "ter", "quater",
  "rue", "boulevard", "bd", "avenue", "av", "place", "impasse", "allée", "allee", "chemin", "quai", "cours", "passage", "square", "route",
  "villa", "cité", "cite", "sentier", "voie", "parvis", "promenade", "esplanade", "hameau", "zone", "za", "zi", "zac", "rond-point"]);
function nice(s: unknown) {
  const t = String(s ?? "").trim();
  if (!/[A-ZÀ-Ý]/.test(t) || t !== t.toUpperCase()) return t;
  return t.toLowerCase().split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w) || /^\d/.test(w)) return w;
    if (i > 0 && LOWER.has(w)) return w;
    return w.replace(/(^|[-'’])([a-zà-ÿ])/g, (_m, a, b) => a + b.toUpperCase()).replace(/^(D|L)'/, (m) => m.toLowerCase());
  }).join("");
}
const addr = (c: any) => `${esc(nice(c.address))}, ${esc(c.postal_code)} ${esc(nice(c.city))}`;
const br = (s: string) => esc(s).replace(/\n/g, "<br>");

// Réponses nettoyées : 17 exigences (état, remarque, photos de cet audit uniquement) + commentaire général « _c ».
function cleanAnswers(a: any, auditId: string) {
  const out: Record<string, any> = {};
  for (const k of KEYS) {
    const x = a && a[k]; if (!x) continue;
    const s = S_OK.includes(x.s) ? x.s : null; if (!s) continue;
    const photos = Array.isArray(x.photos) ? x.photos.filter((v: any) => typeof v === "string" && v.startsWith(auditId + "/") && /^[0-9a-f-]{36}\/\d{2}-[0-9a-f]{10}(-\d{14})?\.jpg$/.test(v)).slice(0, 6) : [];
    out[k] = { s, note: clean(x.note, 1000), photos }; // note et photos possibles sur toute exigence
  }
  const c = clean(a && a._c && a._c.note, 2000); if (c) out._c = { note: c };
  const pr = clean(a && a._p && a._p.note, 120); if (pr) out._p = { note: pr }; // personne rencontrée
  return out;
}
// Une réponse déjà enregistrée n'est jamais effacée par un envoi incomplet (bug, ancien onglet, réseau coupé) :
// les exigences absentes de l'envoi gardent leur réponse ; le commentaire général n'est remplacé que s'il est envoyé.
function mergeAnswers(stored: any, incoming: Record<string, any>, raw: any) {
  const out: Record<string, any> = { ...incoming };
  for (const k of KEYS) if (!out[k] && stored?.[k]?.s) out[k] = stored[k];
  for (const f of ["_c", "_p"]) {
    const sent = raw && typeof raw === "object" && Object.prototype.hasOwnProperty.call(raw, f);
    if (!sent && stored?.[f]) out[f] = stored[f];
  }
  if (stored?._data && !out._data) out._data = stored._data;
  for (const f of ["_s", "_sa", "_d"]) if (stored?.[f]) out[f] = stored[f];
  // Début de l'audit : première réponse (heure du téléphone si plausible), jamais modifié ensuite.
  if (stored?._t?.start) out._t = stored._t;
  else if (KEYS.some((k) => out[k])) {
    const t = Date.parse(raw?._t?.start || ""), now = Date.now();
    out._t = { start: new Date(Number.isFinite(t) && t > now - 2 * 864e5 && t < now + 5 * 60e3 ? t : now).toISOString() };
  }
  return out;
}
async function withUrls(db: any, answers: any) {
  const a = JSON.parse(JSON.stringify(answers || {}));
  const all: string[] = []; KEYS.forEach((k) => (a[k]?.photos || []).forEach((v: string) => all.push(v)));
  const map: Record<string, string> = {};
  if (all.length) {
    const { data } = await db.storage.from("audits").createSignedUrls(all, 3600);
    (data || []).forEach((r: any) => { if (r.path && r.signedUrl) map[r.path] = r.signedUrl; });
  }
  KEYS.forEach((k) => { if (a[k]) a[k].urls = (a[k].photos || []).map((v: string) => map[v] || null); });
  for (const f of ["_s", "_sa"]) if (a[f]?.path) { const { data: s } = await db.storage.from("audits").createSignedUrl(a[f].path, 3600); a[f].url = s?.signedUrl || null; }
  return a;
}
function counts(answers: any) {
  const n: Record<string, number> = { ok: 0, fix: 0, ko: 0, na: 0 };
  KEYS.forEach((k) => { const s = answers?.[k]?.s; if (s && n[s] !== undefined) n[s]++; });
  return n;
}
// Chiffres de l'app MATSAFE pour les exigences 14 (nettoyages validés) et 16 (signalements) : 30 derniers jours.
async function clubData(db: any, clubId: string) {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [cl, last, sig, res] = await Promise.all([
    db.from("cleaning_validations").select("id", { count: "exact", head: true }).eq("club_id", clubId).neq("state", "voided").gte("validated_at", since),
    db.from("cleaning_validations").select("validated_at").eq("club_id", clubId).neq("state", "voided").order("validated_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("member_returns").select("id", { count: "exact", head: true }).eq("club_id", clubId).eq("kind", "signalement").gte("created_at", since),
    db.from("member_returns").select("id", { count: "exact", head: true }).eq("club_id", clubId).eq("kind", "signalement").gte("created_at", since).eq("status", "resolu"),
  ]);
  return { cleanings30: cl.count || 0, lastCleaning: (last.data as any)?.validated_at || null, sig30: sig.count || 0, sigResolved: res.count || 0, at: new Date().toISOString() };
}
async function audByToken(db: any, t: string) {
  if (!HEX64.test(t)) return null;
  const { data } = await db.from("club_audits").select("*").eq("token_hash", await sha256(t)).maybeSingle();
  return data;
}
function parisTime(d = new Date()) {
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(d).replace(":", " h "); }
  catch (_) { return d.toISOString().slice(11, 16).replace(":", " h "); }
}
async function newAudit(db: any, c: any, email: string, name: string) {
  const tok = randToken();
  const { error } = await db.from("club_audits").insert({ club_id: c.id, token_hash: await sha256(tok), auditor: name || null, auditor_email: email });
  if (error) throw new Error("insert_failed");
  return mailAudit(c, tok, email, name);
}
// E-mail du lien d'audit (audit déjà créé, token en clair connu de l'appelant seulement).
function mailAudit(c: any, tok: string, email: string, name: string) {
  const url = `${PAGES}/audit.html?t=${tok}`;
  // Date et heure dans l'objet : chaque lien arrive dans son propre e-mail, jamais regroupé ni masqué avec un audit précédent.
  const when = `${frDate(new Date().toISOString())} à ${parisTime()}`;
  later(sendMail(email, `Audit MATSAFE · ${c.name} · ${when}`, mail(
    eb("Audit MATSAFE") + h1(esc(c.name)) + p(addr(c) + `<br><span style="color:#9A9D97">Lien d'audit du ${esc(when)}</span>`)
    + p(`${name ? "Bonjour " + esc(name) + ",<br>" : ""}Ouvrez ce lien sur votre téléphone le jour de l'audit. Les 17 exigences du référentiel s'y trouvent ; vos réponses et vos photos sont enregistrées au fur et à mesure.<br><br>Ouvrez ce lien une première fois avant la visite, avec du réseau, de préférence dans Safari : l'audit pourra ensuite se faire même sans connexion dans la salle.`)
    + button(url, "Ouvrir l'audit"))));
  return url;
}

// E-mail du rapport à MATSAFE : résumé, compte rendu PDF et toutes les photos en pièces jointes.
function sendReport(db: any, au: any, c: any, link: string, opts: { dupTo?: string; hi?: string } = {}) {
  const answers = au.answers || {}, auditor = au.auditor, verdict = au.verdict, now = au.submitted_at;
  const n = counts(answers);
  const rank: Record<string, number> = { ko: 0, fix: 1, na: 2, ok: 3 };
  const rows = KEYS.filter((k) => answers[k] && (answers[k].s !== "ok" || answers[k].note)).sort((x, y) => rank[answers[x].s] - rank[answers[y].s]).map((k) =>
      `<tr><td style="padding:9px 10px 9px 0;border-top:1px solid #ECECE8;vertical-align:top;white-space:nowrap"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${COL[REF[k][0]]}"></span>&nbsp;<span style="font-size:12px;font-weight:700;color:#9A9D97">${k}</span></td>
       <td style="padding:9px 0;border-top:1px solid #ECECE8;font-size:14px;line-height:1.45;color:#161718"><b>${esc(cap(REF[k][1]))}</b><br><span style="color:#5C5F5B">${STATES[answers[k].s]}${answers[k].note ? " · " + br(answers[k].note) : ""}</span></td></tr>`).join("");
  const nPh = KEYS.reduce((t, k) => t + ((answers[k]?.photos || []).length), 0);
  const html = mail(
      eb("Rapport d'audit") + h1(esc(c.name)) + p(`${addr(c)}${answers._t?.start && hm(answers._t.start) !== hm(now) ? "<br>Audit de " + hm(answers._t.start) + " à " + hm(now) : ""}${auditor ? "<br>Auditeur : " + esc(auditor) : ""}${answers._p ? "<br>Personne rencontrée : " + esc(answers._p.note) : ""}${answers._s ? "<br>Signé par " + esc(answers._s.name || "le gérant") + (answers._sa ? " et par " + esc(answers._sa.name || "l'auditeur") : "") : "<br>Sans signature du gérant"}${opts.dupTo ? "<br>Duplicata envoyé au gérant : " + esc(opts.dupTo) : ""}`)
      + p(`<b style="color:#161718">${n.ok} conforme${n.ok > 1 ? "s" : ""} · ${n.fix} à corriger · ${n.ko} non conforme${n.ko > 1 ? "s" : ""}${n.na ? " · " + n.na + " non applicable" + (n.na > 1 ? "s" : "") : ""}</b><br>Avis de l'auditeur : <b style="color:#161718">${VERDICTS[verdict]}</b>`)
      + (answers._c ? p(br(answers._c.note)) : "")
      + (rows ? `<table style="width:100%;border-collapse:collapse;margin:4px 0 6px">${rows}</table>` : "")
      + p(nPh ? `Le compte rendu complet est joint en PDF, avec les ${nPh} photo${nPh > 1 ? "s" : ""} de l'audit.` : "Le compte rendu complet est joint en PDF. Aucune photo n'a été prise pendant l'audit.")
      + button(link, "Voir le rapport et décider"));
  later((async () => {
      let pdf: Uint8Array | null = null, photos: Record<string, Uint8Array> = {};
      try { photos = await loadPhotos(db, answers); } catch (e) { console.error("photos", String(e)); }
      try { pdf = await makePdf(db, au, c, photos); } catch (e) { console.error("pdf", String(e)); }
      // Pièces jointes : le PDF, puis chaque photo nommée par exigence (« Exigence 03 - photo 1.jpg »), dans la limite de 18 Mo.
      const att: { filename: string; content: Uint8Array; type?: string }[] = pdf ? [{ filename: pdfName(c, now), content: pdf }] : [];
      let size = pdf ? pdf.length : 0;
      for (const k of KEYS) (answers[k]?.photos || []).forEach((ph: string, i: number) => {
        const b = photos[ph]; if (!b || size + b.length > 18e6) return;
        size += b.length; att.push({ filename: `Exigence ${k} - photo ${i + 1}.jpg`, content: b, type: "image/jpeg" });
      });
      await sendMail(ADMIN_TO, `Rapport d'audit · ${c.name} · ${VERDICTS[verdict] || ""}`, html, att.length ? att : undefined);
      // Duplicata au gérant de la salle auditée : le compte rendu signé, avant la décision de MATSAFE.
      if (opts.dupTo) {
        const dup = mail(eb("Audit MATSAFE") + h1(esc(c.name))
          + p(`${opts.hi || "Bonjour,"}<br>Votre établissement a été audité le ${frDate(now)}${auditor ? " par " + esc(auditor) : ""}. Vous trouverez ci-joint le compte rendu de l'audit, signé sur place par la personne rencontrée et par l'auditeur.`)
          + p("MATSAFE vous communiquera sa décision sur la labellisation après examen du rapport.")
          + p("L'équipe MATSAFE"));
        await sendMail(opts.dupTo, `Compte rendu d'audit MATSAFE · ${c.name}`, dup, pdf ? [{ filename: pdfName(c, now), content: pdf }] : undefined);
      }
  })());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const db = svc();
  let b: any; try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  // ---- Envoi du lien d'audit, depuis la page de validation de la salle ----
  if (b.action === "send") {
    const t = String(b.t || ""); const email = clean(b.email).toLowerCase(); const name = clean(b.name, 80);
    if (!HEX64.test(t)) return json({ error: "bad_link" }, 400);
    if (!EMAIL_RE.test(email)) return json({ error: "bad_email" }, 400);
    const { data: sg } = await db.from("club_signups").select("club_id, validated_at").eq("token_hash", await sha256(t)).maybeSingle();
    if (!sg || !(sg as any).validated_at) return json({ error: "not_validated" }, 403);
    const { data: club } = await db.from("clubs").select("id, name, address, postal_code, city").eq("id", (sg as any).club_id).maybeSingle();
    if (!club) return json({ error: "bad_link" }, 404);
    try { const url = await newAudit(db, club, email, name); return json({ ok: true, club: (club as any).name, url }); }
    catch { return json({ error: "server" }, 500); }
  }

  // ---- Audit créé depuis le CRM (insertion SQL faite par MATSAFE) : envoi de l'e-mail à l'auditrice ----
  // Ne fonctionne que dans les 10 minutes qui suivent la création et tant que le rapport n'est pas envoyé.
  if (b.action === "mail") {
    const au: any = await audByToken(db, String(b.t || ""));
    if (!au) return json({ error: "bad_link" }, 404);
    if (au.submitted_at || Date.now() - Date.parse(au.created_at) > 10 * 60e3) return json({ error: "expired" }, 409);
    const email = clean(au.auditor_email).toLowerCase();
    if (!EMAIL_RE.test(email)) return json({ error: "bad_email" }, 400);
    const { data: club } = await db.from("clubs").select("id, name, address, postal_code, city").eq("id", au.club_id).maybeSingle();
    if (!club) return json({ error: "bad_link" }, 404);
    mailAudit(club, String(b.t), email, au.auditor || "");
    return json({ ok: true, club: (club as any).name, email });
  }

  // ---- Formulaire d'audit ----
  if (["get", "photo", "save", "submit"].includes(b.action)) {
    const au: any = await audByToken(db, String(b.t || ""));
    if (!au) return json({ error: "bad_link" }, 404);
    const { data: club0 } = await db.from("clubs").select("id, name, address, postal_code, city, status, contact_email").eq("id", au.club_id).maybeSingle();
    const c: any = club0 || {};
    if (b.action === "get") {
      let data = null; try { data = au.submitted_at ? au.answers?._data || null : await clubData(db, au.club_id); } catch (_) { /* chiffres facultatifs */ }
      return json({ ok: true, club: { name: c.name, address: nice(c.address), postal: c.postal_code, city: nice(c.city) }, auditor: au.auditor,
        answers: await withUrls(db, au.answers), verdict: au.verdict, created_at: au.created_at, submitted_at: au.submitted_at, ref: REF, data });
    }
    if (au.submitted_at) return json({ error: "already_submitted" }, 409);
    if (b.action === "photo") {
      const item = String(b.item || ""); if (!REF[item]) return json({ error: "bad_item" }, 400);
      const raw = String(b.data || "").replace(/^data:image\/\w+;base64,/, "");
      let bytes: Uint8Array; try { bytes = Uint8Array.from(atob(raw), (ch) => ch.charCodeAt(0)); } catch { return json({ error: "bad_photo" }, 400); }
      if (bytes.length < 100 || bytes.length > 4_000_000 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return json({ error: "bad_photo" }, 400);
      // Heure de prise (téléphone de l'auditrice, si plausible) inscrite dans le nom du fichier.
      const now0 = Date.now(), at0 = Number(b.at);
      const at = Number.isFinite(at0) && at0 > now0 - 3 * 864e5 && at0 < now0 + 5 * 60e3 ? at0 : now0;
      const stamp = new Date(at).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      // Identifiant choisi par le téléphone : une photo renvoyée après une coupure (ou après un plantage
      // du téléphone) retombe sur le même fichier au lieu d'apparaître deux fois dans le rapport.
      const cid = /^[a-f0-9]{10}$/.test(String(b.cid || "")) ? String(b.cid) : randToken().slice(0, 10);
      const path = `${au.id}/${item}-${cid}-${stamp}.jpg`;
      const { error } = await db.storage.from("audits").upload(path, bytes, { contentType: "image/jpeg" });
      const { data: s } = await db.storage.from("audits").createSignedUrl(path, 3600);
      if (error && !s?.signedUrl) return json({ error: "upload_failed" }, 500);
      return json({ ok: true, path, url: s?.signedUrl || null });
    }
    const answers = mergeAnswers(au.answers, cleanAnswers(b.answers, au.id), b.answers); const auditor = clean(b.auditor, 80) || au.auditor;
    if (b.action === "save") {
      const verdict0 = ["ok", "fix", "ko"].includes(b.verdict) ? b.verdict : au.verdict;
      const { error } = await db.from("club_audits").update({ answers, auditor, verdict: verdict0 }).eq("id", au.id).is("submitted_at", null);
      if (error) return json({ error: "server" }, 500);
      return json({ ok: true, at: new Date().toISOString() });
    }
    // Les 17 exigences doivent être renseignées (photos fortement recommandées, pas obligatoires).
    const missing = KEYS.filter((k) => !answers[k]);
    if (missing.length) return json({ error: "incomplete", missing }, 400);
    const verdict = ["ok", "fix", "ko"].includes(b.verdict) ? b.verdict : null;
    if (!verdict) return json({ error: "no_verdict" }, 400);
    try { answers._data = await clubData(db, au.club_id); } catch (_) { /* chiffres facultatifs */ }
    // Deux signatures obligatoires, dessinées au doigt sur le téléphone de l'auditrice :
    // le gérant (ou la personne rencontrée) atteste l'audit, l'auditeur signe la prestation.
    const png = (o: any) => {
      if (!o || typeof o.data !== "string") return null;
      try {
        const bytes = Uint8Array.from(atob(o.data.replace(/^data:image\/png;base64,/, "")), (ch) => ch.charCodeAt(0));
        return bytes.length > 200 && bytes.length < 400_000 && bytes[0] === 0x89 && bytes[1] === 0x50 ? bytes : null;
      } catch (_) { return null; }
    };
    const sigG = png(b.sign), sigA = png(b.signA);
    if (!sigG || !sigA) return json({ error: "unsigned", missing: [sigG ? null : "gerant", sigA ? null : "auditeur"].filter(Boolean) }, 400);
    const sAt = new Date().toISOString();
    for (const [bytes, file] of [[sigG, "signature.png"], [sigA, "signature-auditeur.png"]] as [Uint8Array, string][]) {
      const { error: se } = await db.storage.from("audits").upload(`${au.id}/${file}`, bytes, { contentType: "image/png", upsert: true });
      if (se) return json({ error: "server" }, 500);
    }
    answers._s = { name: clean(b.sign?.name, 80) || answers._p?.note || "", path: `${au.id}/signature.png`, at: sAt };
    answers._sa = { name: auditor || "", path: `${au.id}/signature-auditeur.png`, at: sAt };
    const dtok = randToken(); const now = new Date().toISOString();
    const { data: upd, error } = await db.from("club_audits").update({ answers, auditor, verdict, submitted_at: now, decision_hash: await sha256(dtok) })
      .eq("id", au.id).is("submitted_at", null).select("id");
    if (error || !upd || !upd.length) return json({ error: "already_submitted" }, 409);
    // Salle en attente de décision (une salle déjà labellisée garde son label).
    await db.from("clubs").update({ status: "audited" }).eq("id", au.club_id).in("status", ["candidate", "preparation", "corrective_action"]);
    const { data: sgD } = await db.from("club_signups").select("email, first_name").eq("club_id", au.club_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const dupTo = clean((sgD as any)?.email || (c as any).contact_email || "").toLowerCase();
    sendReport(db, { ...au, answers, auditor, verdict, submitted_at: now }, c, `${PAGES}/rapport.html?d=${dtok}`,
      { dupTo: EMAIL_RE.test(dupTo) ? dupTo : undefined, hi: (sgD as any)?.first_name ? `Bonjour ${esc((sgD as any).first_name)},` : "Bonjour," });
    return json({ ok: true, submitted_at: now });
  }

  // ---- Rapport et décision MATSAFE ----
  if (["report", "decide", "reaudit", "pdf", "resend"].includes(b.action)) {
    const d = String(b.d || ""), r = String(b.r || "");
    const key = HEX64.test(d) ? await sha256(d) : HEX64.test(r) ? r : null;
    if (!key) return json({ error: "bad_link" }, 400);
    const { data: au0 } = await db.from("club_audits").select("*").eq("decision_hash", key).maybeSingle();
    const au: any = au0; if (!au) return json({ error: "bad_link" }, 404);
    const { data: club } = await db.from("clubs").select("id, name, address, postal_code, city, status, contact_email").eq("id", au.club_id).maybeSingle();
    const c: any = club || {};
    if (b.action === "report") {
      return json({ ok: true, club: { name: c.name, address: nice(c.address), postal: c.postal_code, city: nice(c.city), status: c.status }, auditor: au.auditor,
        submitted_at: au.submitted_at, verdict: au.verdict, answers: await withUrls(db, au.answers), ref: REF, decision: au.decision, decided_at: au.decided_at });
    }
    if (b.action === "resend") {
      if (!au.submitted_at) return json({ error: "not_submitted" }, 409);
      sendReport(db, au, c, `${PAGES}/rapport.html?r=${au.decision_hash}`);
      return json({ ok: true, to: ADMIN_TO });
    }
    if (b.action === "pdf") {
      try { await makePdf(db, au, c); } catch (e) { console.error("pdf", String(e)); return json({ error: "pdf_failed" }, 500); }
      const { data: s } = await db.storage.from("audits").createSignedUrl(pdfPath(au.id), 600, b.download ? { download: pdfName(c, au.submitted_at) } : undefined);
      return s?.signedUrl ? json({ ok: true, url: s.signedUrl, name: pdfName(c, au.submitted_at) }) : json({ error: "pdf_failed" }, 500);
    }
    if (b.action === "reaudit") {
      if (!au.auditor_email) return json({ error: "no_auditor" }, 400);
      try { const url = await newAudit(db, c, au.auditor_email, au.auditor || ""); return json({ ok: true, email: au.auditor_email, url }); }
      catch { return json({ error: "server" }, 500); }
    }
    const a = String(b.a || ""); if (!["label", "corrections", "refus"].includes(a)) return json({ error: "bad_action" }, 400);
    if (au.decision) return json({ ok: true, state: au.decision, decided_at: au.decided_at, club: c.name });
    if (!b.confirm) return json({ ok: true, state: "pending", club: c.name });
    const now = new Date().toISOString(), today = now.slice(0, 10);
    // Message de MATSAFE au gérant et délai de corrections (15, 30 ou 60 jours).
    const msg = clean(b.msg, 2000), delay = a === "corrections" && [15, 30, 60].includes(Number(b.delay)) ? Number(b.delay) : 0;
    const dd: any = {}; if (msg) dd.msg = msg; if (delay) { dd.delay = delay; dd.due = new Date(Date.now() + delay * 864e5).toISOString().slice(0, 10); }
    const answers2 = { ...(au.answers || {}), ...(Object.keys(dd).length ? { _d: dd } : {}) };
    const { data: done } = await db.from("club_audits").update({ decision: a, decided_at: now, answers: answers2 }).eq("id", au.id).is("decision", null).select("id");
    if (!done || !done.length) return json({ ok: true, state: "already" });
    const status = a === "label" ? "labelled" : a === "corrections" ? "corrective_action" : "suspended";
    const upd: any = { status, last_control_on: today }; if (a === "label" && c.status !== "labelled") upd.joined_at = now;
    await db.from("clubs").update(upd).eq("id", au.club_id);
    const { data: sg } = await db.from("club_signups").select("email, first_name").eq("club_id", au.club_id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const to = (sg as any)?.email || c.contact_email; const hi = (sg as any)?.first_name ? `Bonjour ${esc((sg as any).first_name)},` : "Bonjour,";
    const fixes = KEYS.filter((k) => ["fix", "ko"].includes(au.answers?.[k]?.s))
      .map((k) => `<li style="margin:0 0 8px">${esc(cap(REF[k][1]))}${au.answers[k].note ? `<br><span style="color:#5C5F5B">${br(au.answers[k].note)}</span>` : ""}</li>`).join("");
    const msgBox = msg ? `<div style="background:#F2F0EC;border-radius:14px;padding:14px 16px;margin:0 0 14px"><p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9A9D97">Message de MATSAFE</p><p style="margin:0;font-size:15px;line-height:1.55;color:#161718">${br(msg)}</p></div>` : "";
    // Conclusion explicite, positive ou négative, reprise à l'identique dans le compte rendu PDF.
    const concl = (t: string) => `<div style="border-left:3px solid ${a === "label" ? "#2F7D4F" : "#C83E31"};padding:2px 0 2px 12px;margin:0 0 16px"><p style="margin:0;font-size:15px;line-height:1.5;font-weight:700;color:#161718">${t}</p></div>`;
    const conclTxt = conclusion(a, dd.due, "Votre établissement");
    const body = a === "label"
      ? eb("Label MATSAFE") + h1(`${esc(c.name)} est labellisée`) + p(`${hi}<br>L'audit est validé : le label MATSAFE est attribué à votre salle. Elle apparaît maintenant dans l'app MATSAFE, et le suivi des nettoyages par QR code est actif.`) + concl(esc(conclTxt)) + msgBox + "__CR__" + p("L'équipe MATSAFE")
      : a === "corrections"
      ? eb("Audit MATSAFE") + h1(esc(c.name)) + p(`${hi}<br>L'audit demande des corrections avant l'attribution du label${fixes ? " :" : "."}`) + (fixes ? `<ul style="margin:0 0 14px;padding-left:18px;font-size:14px;line-height:1.5;color:#161718">${fixes}</ul>` : "")
        + concl(esc(conclTxt)) + msgBox + "__CR__" + p("Nous vous recontactons pour un nouveau contrôle.<br>L'équipe MATSAFE")
      : eb("Audit MATSAFE") + h1(esc(c.name)) + p(`${hi}<br>À la suite de l'audit, le label MATSAFE n'est pas attribué à votre salle. Nous restons disponibles pour en parler.`) + concl(esc(conclTxt)) + msgBox + "__CR__" + p("L'équipe MATSAFE");
    const bodyPdf = body.replace("__CR__", p("Le compte rendu d'audit est joint en PDF."));
    // Compte rendu final (avec la décision et le message) refait, puis joint à l'e-mail du gérant.
    later((async () => {
      let pdf: Uint8Array | null = null;
      try { pdf = await makePdf(db, { ...au, answers: answers2, decision: a, decided_at: now }, c); } catch (e) { console.error("pdf", String(e)); }
      if (to) await sendMail(to, a === "label" ? `${c.name} est labellisée MATSAFE` : `Audit MATSAFE · ${c.name}`, mail(pdf ? bodyPdf : body.replace("__CR__", "")),
        pdf ? [{ filename: pdfName(c, au.submitted_at), content: pdf }] : undefined);
    })());
    return json({ ok: true, state: a, decided_at: now, club: c.name, to: to || null });
  }
  return json({ error: "bad_action" }, 400);
});
