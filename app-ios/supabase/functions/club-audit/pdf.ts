// MATSAFE — compte rendu d'audit en PDF (A4), dans l'esthétique des documents MATSAFE validés
// (convention de labellisation, grille tarifaire, présentation) : Poppins, logo rouge centré et sa signature,
// encre #1A1A1A, gris #6B6B6B, rouge #C83E31, filets fins.
// Le titre n'apparaît qu'une fois ; les pages suivantes sont la suite du document (seul le numéro de page est répété).
import { PDFDocument, rgb, popGraphicsState, pushGraphicsState, setCharacterSpacing } from "npm:pdf-lib@1.17.1";
import type { PDFFont, PDFImage, PDFPage } from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";

export type Ref = Record<string, [string, string, string]>;
export interface AuditDoc {
  id?: string;
  club: { name?: string; address?: string; postal?: string; city?: string };
  auditor?: string | null;
  submitted_at?: string | null;
  verdict?: string | null;
  decision?: string | null;
  decided_at?: string | null;
  answers: Record<string, any>;
  ref: Ref;
}
export interface PdfAssets {
  fonts: { regular: Uint8Array; medium: Uint8Array; semibold: Uint8Array; bold: Uint8Array };
  logo: Uint8Array; // PNG
  photos: Record<string, Uint8Array>; // chemin de stockage -> JPEG
}

const hex = (h: string) => rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
const INK = hex("1a1a1a"), TXT = hex("2a2a2a"), GREY = hex("6b6b6b"), MUTED = hex("9a958e"), LINE = hex("e4e0da"), ECRU = hex("f4f1ed");
const RED = hex("c83e31"), RED_L = hex("e5574a"), PAPER = hex("f4f2ee"), SOFT = hex("d9d4cb");
const INK2 = GREY, WHITE = rgb(1, 1, 1);
const DOT: Record<string, ReturnType<typeof rgb>> = { r: rgb(0xd0 / 255, 0x38 / 255, 0x28 / 255), o: rgb(0xe0 / 255, 0x88 / 255, 0x18 / 255), g: rgb(0x2f / 255, 0x7d / 255, 0x4f / 255) };
const STATES: Record<string, string> = { ok: "Conforme", fix: "À corriger", ko: "Non conforme", na: "Non applicable" };
const VERDICTS: Record<string, string> = { ok: "Label recommandé", fix: "Corrections avant le label", ko: "Label déconseillé" };
const DECISIONS: Record<string, string> = { label: "Label attribué", corrections: "Corrections demandées", refus: "Label refusé" };
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export function frDate(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  try {
    const p = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(d);
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
    const day = g("day"), m = g("month"), y = g("year");
    if (day && m && y) return `${day === 1 ? "1er" : day} ${MONTHS[m - 1]} ${y}`;
  } catch (_) { /* repli UTC */ }
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// Heure de Paris « 10 h 06 » et date courte « 30/12 ».
export function hm(iso?: string | null) {
  if (!iso) return ""; const d = new Date(iso); if (isNaN(d.getTime())) return "";
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(d).replace(":", " h "); }
  catch (_) { return d.toISOString().slice(11, 16).replace(":", " h "); }
}
function dm(iso: string) {
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(new Date(iso)); }
  catch (_) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
}
// Heure de prise d'une photo, inscrite dans son nom de fichier : « 03-abcdef0123-20261230091205.jpg ».
export function photoAt(path: string) {
  const m = /-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.jpg$/.exec(path || "");
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
}
export const photoCaption = (path: string) => { const t = photoAt(path); return t ? `Photo du ${dm(t)} à ${hm(t)}` : ""; };

// Phrase de conclusion de la décision MATSAFE (compte rendu et e-mail du gérant).
export function conclusion(decision: string, due?: string | null, subject = "L'établissement") {
  if (decision === "label") return `${subject} est éligible à la labellisation MATSAFE. Le label lui est attribué.`;
  if (decision === "corrections") return `${subject} n'est pas éligible à la labellisation en l'état. Les corrections listées sont à réaliser ${due ? `avant le ${frDate(due + "T12:00:00Z")}` : "avant un nouveau contrôle"}.`;
  if (decision === "refus") return `${subject} n'est pas éligible à la labellisation MATSAFE.`;
  return "";
}

export async function buildAuditPdf(doc: AuditDoc, a: PdfAssets): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const name = doc.club?.name || "Salle";
  pdf.setTitle(`Compte rendu d'audit MATSAFE · ${name}`);
  pdf.setAuthor("MATSAFE"); pdf.setCreator("MATSAFE"); pdf.setProducer("MATSAFE"); pdf.setLanguage("fr-FR");
  const F = {
    reg: await pdf.embedFont(a.fonts.regular, { subset: true }),
    med: await pdf.embedFont(a.fonts.medium, { subset: true }),
    semi: await pdf.embedFont(a.fonts.semibold, { subset: true }),
    bold: await pdf.embedFont(a.fonts.bold, { subset: true }),
  };
  const charset = new Set<number>(F.reg.getCharacterSet());
  const clean = (s: unknown) => Array.from(String(s ?? "").replace(/\r/g, "").replace(/\t/g, " "))
    .map((c) => (c === "\n" || charset.has(c.codePointAt(0)!) ? c : /\s/.test(c) ? " " : "")).join("");
  // Intitulés du référentiel (en capitales) écrits en minuscules, comme dans la convention.
  const sc = (s: string) => { const t = String(s || "").toLowerCase().replace(/matsafe/g, "MATSAFE"); return t.charAt(0).toUpperCase() + t.slice(1); };

  const W = 595.28, H = 841.89, ML = 58, MR = 58, MT = 52, MB = 62, CW = W - ML - MR;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - MT;
  const width = (t: string, f: PDFFont, s: number, sp = 0) => f.widthOfTextAtSize(t, s) + Math.max(0, t.length - 1) * sp;
  function text(t: string, x: number, yy: number, f: PDFFont, s: number, color = TXT, sp = 0) {
    if (!t) return;
    if (sp) page.pushOperators(pushGraphicsState(), setCharacterSpacing(sp));
    page.drawText(t, { x, y: yy, size: s, font: f, color });
    if (sp) page.pushOperators(setCharacterSpacing(0), popGraphicsState());
  }
  function wrap(t: string, f: PDFFont, s: number, max: number): string[] {
    const out: string[] = [];
    for (const para of t.split("\n")) {
      const words = para.split(/ +/).filter((w) => w.length);
      if (!words.length) { out.push(""); continue; }
      let line = "";
      for (let w of words) {
        while (width(w, f, s) > max) { let i = w.length - 1; while (i > 1 && width(w.slice(0, i), f, s) > max) i--; if (line) { out.push(line); line = ""; } out.push(w.slice(0, i)); w = w.slice(i); }
        const tl = line ? line + " " + w : w;
        if (width(tl, f, s) <= max) line = tl; else { out.push(line); line = w; }
      }
      out.push(line);
    }
    return out;
  }
  const rule = (yy: number, x0 = ML, x1 = W - MR, c = LINE, t = 0.6) => page.drawLine({ start: { x: x0, y: yy }, end: { x: x1, y: yy }, thickness: t, color: c });
  function roundRect(x: number, yy: number, w: number, h: number, r: number, color: ReturnType<typeof rgb>) {
    const k = 0.5523 * r;
    const p = `M ${x + r} ${yy} L ${x + w - r} ${yy} C ${x + w - r + k} ${yy} ${x + w} ${yy + r - k} ${x + w} ${yy + r} L ${x + w} ${yy + h - r} C ${x + w} ${yy + h - r + k} ${x + w - r + k} ${yy + h} ${x + w - r} ${yy + h} L ${x + r} ${yy + h} C ${x + r - k} ${yy + h} ${x} ${yy + h - r + k} ${x} ${yy + h - r} L ${x} ${yy + r} C ${x} ${yy + r - k} ${x + r - k} ${yy} ${x + r} ${yy} Z`;
    page.drawSvgPath(p.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, px, py) => `${px} ${(H - Number(py)).toFixed(2)}`), { x: 0, y: H, color });
  }
  function newPage() { page = pdf.addPage([W, H]); y = H - MT; }
  function ensure(h: number) { if (y - h < MB) newPage(); }
  function para(t: string, f = F.reg, s = 9.4, color = TXT, x = ML, max = CW, lh = 14) {
    for (const l of wrap(clean(t), f, s, max)) { ensure(lh); text(l, x, y, f, s, color); y -= lh; }
  }
  const spaced = (t: string, x: number, yy: number, color = GREY, f = F.med, s = 7.6, sp = 1.9) => text(t.toUpperCase(), x, yy, f, s, color, sp);
  const centerX = (t: string, f: PDFFont, s: number, sp = 0) => (W - width(t, f, s, sp)) / 2;
  // Titres de partie : « PARTIE 1   Synthèse », comme « ARTICLE 1   Objet… » dans la convention.
  function heading(t: string, minNext = 40) {
    ensure(34 + minNext);
    text(clean(t), ML, y, F.bold, 12, INK);
    y -= 22;
  }

  const REF = doc.ref || {};
  const KEYS = Object.keys(REF).sort();
  const A = doc.answers || {};
  const n = { ok: 0, fix: 0, ko: 0, na: 0 } as Record<string, number>;
  KEYS.forEach((k) => { const s = A[k]?.s; if (s && n[s] !== undefined) n[s]++; });
  const D = A._data || null;
  const dataLine = (k: string) => {
    if (!D) return "";
    if (k === "14") return `Dans l'app MATSAFE, 30 derniers jours : ${D.cleanings30} nettoyage${D.cleanings30 > 1 ? "s" : ""} validé${D.cleanings30 > 1 ? "s" : ""}${D.lastCleaning ? `, dernier le ${frDate(D.lastCleaning)}` : ""}.`;
    if (k === "16") return `Dans l'app MATSAFE, 30 derniers jours : ${D.sig30} signalement${D.sig30 > 1 ? "s" : ""} reçu${D.sig30 > 1 ? "s" : ""}, ${D.sigResolved} traité${D.sigResolved > 1 ? "s" : ""}.`;
    return "";
  };

  // ---- En-tête (une seule fois) : logo, signature du label, titre ----
  const logo: PDFImage = await pdf.embedPng(a.logo);
  const lw = 150, lh = lw * logo.height / logo.width;
  page.drawImage(logo, { x: (W - lw) / 2, y: y - lh, width: lw, height: lh });
  y -= lh + 22;
  const tag = "LE LABEL D'HYGIÈNE DES SPORTS DE COMBAT";
  spaced(tag, centerX(tag, F.med, 7.6, 1.9), y);
  y -= 46;
  const title = "Compte rendu d'audit";
  text(title, centerX(title, F.bold, 17), y, F.bold, 17, INK);
  y -= 21;
  const sub = clean(`${name}${doc.submitted_at ? ` · ${frDate(doc.submitted_at)}` : ""}`);
  for (const l of wrap(sub, F.med, 10.5, CW)) { text(l, centerX(l, F.med, 10.5), y, F.med, 10.5, GREY); y -= 15; }
  y -= 25;

  // ---- Fiche d'identification ----
  const start = (A._t && A._t.start) || null;
  const ymd = (() => { try { return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(doc.submitted_at || Date.now())).replace(/-/g, ""); } catch (_) { return String(doc.submitted_at || "").slice(0, 10).replace(/-/g, ""); } })();
  const ref = `MS-AUD-${ymd}-${String(doc.id || "").replace(/-/g, "").slice(0, 4).toUpperCase() || "0000"}`;
  const nPh = KEYS.reduce((t, k) => t + ((A[k]?.photos || []).length), 0);
  const rows: [string, string][] = [
    ["Référence", ref],
    ["Adresse", [doc.club?.address, [doc.club?.postal, doc.club?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")],
    ["Date", doc.submitted_at ? frDate(doc.submitted_at) + (start && hm(start) && hm(start) !== hm(doc.submitted_at) ? `, de ${hm(start)} à ${hm(doc.submitted_at)}` : "") : "Audit en cours"],
    ["Auditeur", doc.auditor || "—"],
    ["Personne rencontrée", A._p?.note || "—"],
    ["Photos", nPh ? `${nPh} photo${nPh > 1 ? "s" : ""} prise${nPh > 1 ? "s" : ""} sur place par l'auditeur, avec date et heure` : "Aucune photo"],
  ];
  const LW = 130;
  let top0 = y; rule(top0);
  for (const [k, v] of rows) {
    const vl = wrap(clean(v), F.reg, 9.4, CW - LW);
    text(k, ML, top0 - 15.5, F.med, 9, GREY);
    vl.forEach((l, i) => text(l, ML + LW, top0 - 15.5 - i * 13.5, F.reg, 9.4, k === "Référence" ? INK : TXT));
    top0 -= 9.5 + vl.length * 13.5; rule(top0);
  }
  y = top0 - 34;

  // ---- Synthèse ----
  heading("Synthèse", 60);
  const avis = VERDICTS[doc.verdict || ""] || "—";
  const Dd = A._d || {};
  const kv = (label: string, value: string) => {
    ensure(15); const lw2 = width(label, F.semi, 9.4);
    text(label, ML, y, F.semi, 9.4, INK); const vl = wrap(clean(value), F.reg, 9.4, CW - lw2 - 5);
    vl.forEach((l, i) => { if (i) { y -= 14; ensure(14); } text(l, i ? ML : ML + lw2 + 5, y, F.reg, 9.4, TXT); });
    y -= 14;
  };
  if (doc.decision && DECISIONS[doc.decision]) {
    const ct = wrap(clean(conclusion(doc.decision, Dd.due)), F.bold, 10.5, CW - 14);
    ensure(ct.length * 15 + 16);
    page.drawRectangle({ x: ML, y: y - (ct.length - 1) * 15 - 5, width: 2.4, height: ct.length * 15 + 4, color: doc.decision === "label" ? DOT.g : RED });
    ct.forEach((l, i) => text(l, ML + 12, y - i * 15, F.bold, 10.5, INK));
    y -= ct.length * 15 + 12;
  }
  const resParts = [`${n.ok} conforme${n.ok > 1 ? "s" : ""}`, `${n.fix} à corriger`, `${n.ko} non conforme${n.ko > 1 ? "s" : ""}`].concat(n.na ? [`${n.na} non applicable${n.na > 1 ? "s" : ""}`] : []);
  kv("Résultat :", `${resParts.join(", ")} sur ${KEYS.length} exigences.`);
  y -= 4;
  kv("Avis de l'auditeur :", avis);
  if (A._c?.note) { para(A._c.note, F.reg, 9.4, GREY); }
  if (doc.decision && DECISIONS[doc.decision]) {
    y -= 4;
    kv("Décision MATSAFE :", `${DECISIONS[doc.decision]}${doc.decided_at ? ` le ${frDate(doc.decided_at)}` : ""}${Dd.due && doc.decision === "corrections" ? `, à réaliser avant le ${frDate(Dd.due + "T12:00:00Z")}` : ""}.`);
    if (Dd.msg) { para(Dd.msg, F.reg, 9.4, GREY); }
  }
  y -= 24;

  // ---- Résultats par exigence ----
  heading("Résultats par exigence", 60);
  const cN = ML, cT = ML + 38, cR = W - MR - 86;
  text("N°", cN, y, F.bold, 7, INK, 0.6); text("EXIGENCE", cT, y, F.bold, 7, INK, 0.6); text("RÉSULTAT", cR, y, F.bold, 7, INK, 0.6);
  y -= 8; rule(y, ML, W - MR, INK, 0.8); y -= 16;
  for (const k of KEYS) {
    const r = REF[k], s = A[k]?.s;
    const tl = wrap(clean(sc(r[1])), F.med, 9.2, cR - cT - 14);
    const h = tl.length * 12.5 + 10;
    if (y - h < MB) { newPage(); text("N°", cN, y, F.bold, 7, INK, 0.6); text("EXIGENCE", cT, y, F.bold, 7, INK, 0.6); text("RÉSULTAT", cR, y, F.bold, 7, INK, 0.6); y -= 8; rule(y, ML, W - MR, INK, 0.8); y -= 16; }
    const top = y;
    text(k, cN, top, F.semi, 9.2, INK);
    tl.forEach((l, i) => text(l, cT, top - i * 12.5, F.med, 9.2, INK));
    const res = s ? STATES[s] : "Non renseignée";
    text(res, cR, top, s === "ko" || s === "fix" ? F.bold : F.reg, 9.2, s === "ko" ? RED : s === "fix" ? INK : s ? GREY : MUTED);
    y = top - (tl.length - 1) * 12.5 - 10;
    rule(y + 1); y -= 15;
  }
  y -= 16;

  // Photos : rangées de hauteur fixe, légende (heure de prise) sous chaque photo.
  const imgCache: Record<string, PDFImage | null> = {};
  async function img(path: string) {
    if (path in imgCache) return imgCache[path];
    const b = a.photos[path];
    try { imgCache[path] = b ? await pdf.embedJpg(b) : null; } catch (_) { imgCache[path] = null; }
    return imgCache[path];
  }
  async function photos(paths: string[], x: number, maxW: number, PH: number) {
    const G = 10, rowsP: { im: PDFImage; w: number; cap: string }[][] = []; let row: { im: PDFImage; w: number; cap: string }[] = [], rw = 0;
    for (const p of paths) {
      const im = await img(p); if (!im) continue;
      const w = Math.min(PH * im.width / im.height, maxW);
      if (row.length && rw + G + w > maxW) { rowsP.push(row); row = []; rw = 0; }
      row.push({ im, w, cap: clean(photoCaption(p)) }); rw += (row.length > 1 ? G : 0) + w;
    }
    if (row.length) rowsP.push(row);
    for (const r of rowsP) {
      const cap = r.some((it) => it.cap) ? 12 : 0;
      ensure(PH + cap + 6);
      let px2 = x;
      for (const it of r) {
        const ih = Math.min(PH, it.w * it.im.height / it.im.width), iw = ih * it.im.width / it.im.height;
        page.drawImage(it.im, { x: px2, y: y - ih, width: iw, height: ih });
        if (it.cap) text(it.cap, px2, y - PH - 9, F.reg, 7, GREY);
        px2 += Math.max(iw, it.cap ? width(it.cap, F.reg, 7) : 0) + G;
      }
      y -= PH + cap + G;
    }
  }
  const textH = (k: string) => {
    const r = REF[k], x = A[k] || {};
    return wrap(clean(sc(r[1])), F.bold, 10.5, CW - 140).length * 14 + wrap(clean(x.note || ""), F.reg, 9.4, CW - 100).length * 14 + 40;
  };
  async function item(k: string, withTag: boolean) {
    const r = REF[k], x = A[k] || {};
    const firstPh = (x.photos || []).length ? 104 + 22 : 0;
    ensure(Math.min(textH(k) + firstPh, H - MT - MB - 40));
    text(k, ML, y, F.bold, 10.5, RED);
    const tl = wrap(clean(sc(r[1])), F.bold, 10.5, CW - 38 - (withTag ? 100 : 0));
    if (withTag) { const t = STATES[x.s] || ""; text(t, W - MR - width(t, F.bold, 9), y, F.bold, 9, x.s === "ko" ? RED : INK); }
    tl.forEach((l, i) => text(l, ML + 38, y - i * 14, F.bold, 10.5, INK));
    y -= tl.length * 14 + 1;
    y -= 4;
    if (x.note) {
      const lab = x.s === "na" ? "Motif" : withTag ? "Constat" : "Note";
      const nl = wrap(clean(x.note), F.reg, 9.4, CW - 100);
      ensure(14); text(lab, ML + 38, y, F.semi, 9.4, INK);
      nl.forEach((l, i) => { if (i) { y -= 14; ensure(14); } text(l, ML + 100, y, F.reg, 9.4, TXT); });
      y -= 16;
    }
    const dl = dataLine(k);
    if (dl) { for (const l of wrap(clean(dl), F.reg, 8.8, CW - 38)) { ensure(12); text(l, ML + 38, y, F.reg, 8.8, GREY); y -= 12; } y -= 4; }
    if ((x.photos || []).length) { y -= 2; await photos(x.photos, ML + 38, CW - 38, withTag ? 104 : 78); }
    y -= 6; rule(y + 4); y -= 20;
  }

  // ---- Écarts constatés ----
  const gaps = KEYS.filter((k) => A[k]?.s === "fix" || A[k]?.s === "ko").sort((x, z) => (A[x].s === "ko" ? 0 : 1) - (A[z].s === "ko" ? 0 : 1) || (x < z ? -1 : 1));
  if (gaps.length) { heading("Écarts constatés", Math.min(textH(gaps[0]) + 126, 300)); for (const k of gaps) await item(k, true); y -= 4; }

  // ---- Observations ----
  const obs = KEYS.filter((k) => (A[k]?.s === "ok" || A[k]?.s === "na") && ((A[k].note || "").trim() || (A[k].photos || []).length || dataLine(k)));
  if (obs.length) { heading("Observations", 80); for (const k of obs) await item(k, A[k].s === "na"); y -= 4; }

  // ---- Signatures ----
  const S = A._s, SA = A._sa;
  async function sigImg(o: any) { if (!o?.path || !a.photos[o.path]) return null; try { return await pdf.embedPng(a.photos[o.path]); } catch (_) { return null; } }
  const sig = await sigImg(S), sigA = await sigImg(SA);
  heading("Signatures", sig || sigA ? 110 : 60);
  const colW = (CW - 30) / 2, top = y;
  const col = (x: number, label: string, nameT: string, lines: string[], im?: PDFImage | null) => {
    let yy = top;
    text(label, x, yy, F.med, 8.6, GREY); yy -= 15;
    for (const l of wrap(clean(nameT), F.semi, 9.6, colW)) { text(l, x, yy, F.semi, 9.6, INK); yy -= 13.5; }
    for (const l0 of lines) for (const l of wrap(clean(l0), F.reg, 8.8, colW)) { text(l, x, yy, F.reg, 8.8, GREY); yy -= 12.5; }
    if (im) { const sh = 46, sw = Math.min(sh * im.width / im.height, colW), h2 = Math.min(sw * im.height / im.width, sh); page.drawImage(im, { x: x - 4, y: yy - h2 - 2, width: sw, height: h2 }); yy -= h2 + 6; }
    return yy;
  };
  const y1 = col(ML, "Auditeur", doc.auditor || "—", [sigA && SA?.at ? `Prestation signée le ${frDate(SA.at)} à ${hm(SA.at)}` : doc.submitted_at ? `Transmis le ${frDate(doc.submitted_at)} à ${hm(doc.submitted_at)}` : ""], sigA);
  const y2 = col(ML + colW + 30, "Gérant ou personne rencontrée", sig ? (S.name || "—") : "Non signé", sig ? [S.at ? `Audit attesté le ${frDate(S.at)} à ${hm(S.at)}` : ""] : [], sig);
  y = Math.min(y1, y2) - 10;

  // ---- Numéros de page (seul élément répété) ----
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const t = `Page ${i + 1} / ${pages.length}`;
    p.drawText(t, { x: W - MR - F.reg.widthOfTextAtSize(t, 7), y: 32, size: 7, font: F.reg, color: GREY });
  });
  return await pdf.save();
}
