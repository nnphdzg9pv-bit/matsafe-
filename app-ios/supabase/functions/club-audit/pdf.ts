// MATSAFE — compte rendu d'audit en PDF (A4), dans la DA de l'app :
// logo MATSAFE centré en haut, Archivo pour les titres, IBM Plex Sans pour le texte, écru #F2F0EC, encre #161718.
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
  fonts: { regular: Uint8Array; semibold: Uint8Array; bold: Uint8Array; disp800: Uint8Array; disp900: Uint8Array };
  logo: Uint8Array; // PNG
  photos: Record<string, Uint8Array>; // chemin de stockage -> JPEG
}

const INK = rgb(0x16 / 255, 0x17 / 255, 0x18 / 255);
const INK2 = rgb(0x5c / 255, 0x5f / 255, 0x5b / 255);
const MUTED = rgb(0x9a / 255, 0x9d / 255, 0x97 / 255);
const LINE = rgb(0xe8 / 255, 0xe6 / 255, 0xe1 / 255);
const ECRU = rgb(0xf2 / 255, 0xf0 / 255, 0xec / 255);
const WHITE = rgb(1, 1, 1);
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

export async function buildAuditPdf(doc: AuditDoc, a: PdfAssets): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const name = doc.club?.name || "Salle";
  pdf.setTitle(`Compte rendu d'audit MATSAFE · ${name}`);
  pdf.setAuthor("MATSAFE"); pdf.setCreator("MATSAFE"); pdf.setProducer("MATSAFE"); pdf.setLanguage("fr-FR");

  const F = {
    reg: await pdf.embedFont(a.fonts.regular, { subset: true }),
    semi: await pdf.embedFont(a.fonts.semibold, { subset: true }),
    bold: await pdf.embedFont(a.fonts.bold, { subset: true }),
    d8: await pdf.embedFont(a.fonts.disp800, { subset: true }),
    d9: await pdf.embedFont(a.fonts.disp900, { subset: true }),
  };
  const charset = new Set<number>(F.reg.getCharacterSet());
  const dispSet = new Set<number>(F.d8.getCharacterSet());
  const clean = (s: unknown, set = charset) => Array.from(String(s ?? "").replace(/\r/g, "").replace(/\t/g, " "))
    .map((c) => (c === "\n" || set.has(c.codePointAt(0)!) ? c : /\s/.test(c) ? " " : "")).join("");

  // Mise en page d'un document d'audit classique : en-tête une seule fois, sections numérotées,
  // tableau des 17 exigences, écarts détaillés, signatures. Peu d'encadrés, des filets fins.
  const W = 595.28, H = 841.89, ML = 56, MR = 56, MT = 50, MB = 60, CW = W - ML - MR;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - MT;
  const width = (t: string, f: PDFFont, s: number, sp = 0) => f.widthOfTextAtSize(t, s) + Math.max(0, t.length - 1) * sp;
  function text(t: string, x: number, yy: number, f: PDFFont, s: number, color = INK, sp = 0) {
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
  function newPage() { page = pdf.addPage([W, H]); y = H - MT; }
  function ensure(h: number) { if (y - h < MB) newPage(); }
  function para(t: string, f = F.reg, s = 10, color = INK, x = ML, max = CW, lh = 14.5) {
    for (const l of wrap(clean(t), f, s, max)) { ensure(lh); text(l, x, y, f, s, color); y -= lh; }
  }
  let secN = 0;
  function heading(t: string, minNext = 40) {
    ensure(34 + minNext);
    secN++;
    text(`${secN}.`, ML, y, F.d8, 12.5, INK);
    text(clean(t, dispSet), ML + 22, y, F.d8, 12.5, INK, -0.1);
    y -= 10; rule(y, ML, W - MR, INK, 0.8); y -= 20;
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

  // ---- En-tête (une seule fois) ----
  const logo: PDFImage = await pdf.embedPng(a.logo);
  const lw = 140, lh = lw * logo.height / logo.width;
  page.drawImage(logo, { x: (W - lw) / 2, y: y - lh, width: lw, height: lh });
  y -= lh + 34;
  const center = (t: string, f: PDFFont, s: number, color = INK, sp = 0) => text(t, (W - width(t, f, s, sp)) / 2, y, f, s, color, sp);
  for (const l of wrap(clean(name, dispSet), F.d9, 26, CW)) { center(l, F.d9, 26, INK, -0.4); y -= 29; }
  y += 4;
  center(clean(`Compte rendu d'audit${doc.submitted_at ? ` du ${frDate(doc.submitted_at)}` : ""}`), F.reg, 11, INK2);
  y -= 30;

  // Fiche d'identification : libellé / valeur, filets fins.
  const start = (A._t && A._t.start) || null;
  // Référence unique du rapport : date de l'audit (Paris) + début de l'identifiant de l'audit.
  const ymd = (() => { try { return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(doc.submitted_at || Date.now())).replace(/-/g, ""); } catch (_) { return String(doc.submitted_at || "").slice(0, 10).replace(/-/g, ""); } })();
  const ref = `MS-AUD-${ymd}-${String(doc.id || "").replace(/-/g, "").slice(0, 4).toUpperCase() || "0000"}`;
  const nPh = KEYS.reduce((t, k) => t + ((A[k]?.photos || []).length), 0);
  const rows: [string, string][] = [
    ["Référence", ref],
    ["Salle", name],
    ["Adresse", [doc.club?.address, [doc.club?.postal, doc.club?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")],
    ["Date", doc.submitted_at ? frDate(doc.submitted_at) + (start && hm(start) && hm(start) !== hm(doc.submitted_at) ? `, de ${hm(start)} à ${hm(doc.submitted_at)}` : "") : "Audit en cours"],
    ["Auditeur", doc.auditor || "—"],
    ["Personne rencontrée", A._p?.note || "—"],
    ["Référentiel", `Référentiel MATSAFE, ${KEYS.length} exigences`],
    ["Photos", nPh ? `${nPh} photo${nPh > 1 ? "s" : ""} prise${nPh > 1 ? "s" : ""} sur place par l'auditeur, avec date et heure` : "Aucune photo"],
  ];
  const LW = 132;
  let top0 = y; rule(top0);
  for (const [k, v] of rows) {
    const vl = wrap(clean(v), F.reg, 10, CW - LW);
    text(k, ML, top0 - 16, F.semi, 9.6, INK2);
    vl.forEach((l, i) => text(l, ML + LW, top0 - 16 - i * 14, F.reg, 10, INK));
    top0 -= 10 + vl.length * 14; rule(top0);
  }
  y = top0 - 30;

  // ---- 1. Synthèse ----
  heading("Synthèse", 60);
  const parts = [`${n.ok} conforme${n.ok > 1 ? "s" : ""}`, `${n.fix} à corriger`, `${n.ko} non conforme${n.ko > 1 ? "s" : ""}`].concat(n.na ? [`${n.na} non applicable${n.na > 1 ? "s" : ""}`] : []);
  para(`Sur ${KEYS.length} exigences : ${parts.join(", ")}.`);
  y -= 6;
  const kv = (label: string, value: string) => {
    ensure(16); const lw2 = width(label, F.semi, 10);
    text(label, ML, y, F.semi, 10, INK); const vl = wrap(clean(value), F.reg, 10, CW - lw2 - 4);
    vl.forEach((l, i) => { if (i) { y -= 14.5; ensure(14.5); } text(l, i ? ML : ML + lw2 + 4, y, F.reg, 10, INK); });
    y -= 14.5;
  };
  kv("Avis de l'auditeur :", VERDICTS[doc.verdict || ""] || "—");
  if (A._c?.note) { y -= 2; para(A._c.note, F.reg, 10, INK2); }
  if (doc.decision && DECISIONS[doc.decision]) {
    y -= 8;
    const Dd = A._d || {};
    kv("Décision MATSAFE :", `${DECISIONS[doc.decision]}${doc.decided_at ? ` le ${frDate(doc.decided_at)}` : ""}${Dd.due && doc.decision === "corrections" ? `, à réaliser avant le ${frDate(Dd.due + "T12:00:00Z")}` : ""}.`);
    if (Dd.msg) { y -= 2; para(Dd.msg, F.reg, 10, INK2); }
  }
  y -= 18;

  // ---- 2. Résultats par exigence (tableau) ----
  heading("Résultats par exigence", 60);
  const cN = ML, cT = ML + 40, cR = W - MR - 92, rowPad = 6;

  page.drawRectangle({ x: ML, y: y - 6, width: CW, height: 20, color: ECRU });
  text("N°", cN + 8, y, F.semi, 8.8, INK2); text("Exigence", cT, y, F.semi, 8.8, INK2); text("Résultat", cR, y, F.semi, 8.8, INK2);
  y -= 20;
  for (const k of KEYS) {
    const r = REF[k], s = A[k]?.s;
    const tl = wrap(clean(r[1], dispSet), F.d8, 8.8, cR - cT - 12);
    const h = tl.length * 11.5 + rowPad * 2 - 2;
    if (y - h < MB) { newPage(); }
    const top = y;
    page.drawCircle({ x: cN + 3.5, y: top + 3, size: 3, color: DOT[r[0]] || MUTED });
    text(k, cN + 11, top, F.d8, 8.8, INK);
    tl.forEach((l, i) => text(l, cT, top - i * 11.5, F.d8, 8.8, INK, 0.1));
    const res = s ? STATES[s] : "Non renseignée";
    text(res, cR, top, s === "ko" || s === "fix" ? F.bold : F.reg, 9.2, s === "ko" ? INK : s ? INK2 : MUTED);
    y = top - tl.length * 11.5 - rowPad + 4;
    rule(y + 2); y -= rowPad + 4;
  }
  y -= 14;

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
      let px = x;
      for (const it of r) {
        const ih = Math.min(PH, it.w * it.im.height / it.im.width), iw = ih * it.im.width / it.im.height;
        page.drawImage(it.im, { x: px, y: y - ih, width: iw, height: ih });
        if (it.cap) text(it.cap, px, y - PH - 9, F.reg, 7.4, MUTED);
        px += Math.max(iw, it.cap ? width(it.cap, F.reg, 7.4) : 0) + G;
      }
      y -= PH + cap + G;
    }
  }
  const textH = (k: string) => {
    const r = REF[k], x = A[k] || {};
    return wrap(clean(r[1], dispSet), F.d8, 10.5, CW - 110).length * 13.5 + wrap(clean(r[2]), F.reg, 8.8, CW - 40).length * 11.5 + wrap(clean(x.note || ""), F.reg, 10, CW - 104).length * 14.5 + 40;
  };
  async function item(k: string, withTag: boolean) {
    const r = REF[k], x = A[k] || {};
    const firstPh = (x.photos || []).length ? 104 + 22 : 0;
    ensure(Math.min(textH(k) + firstPh, H - MT - MB - 40));
    page.drawCircle({ x: ML + 3.5, y: y + 3.4, size: 3.2, color: DOT[r[0]] || MUTED });
    text(k, ML + 11, y, F.d8, 10.5, INK);
    const tl = wrap(clean(r[1], dispSet), F.d8, 10.5, CW - 40 - (withTag ? 100 : 0));
    if (withTag) { const t = STATES[x.s] || ""; text(t, W - MR - width(t, F.bold, 9.2), y, F.bold, 9.2, INK); }
    tl.forEach((l, i) => text(l, ML + 40, y - i * 13.5, F.d8, 10.5, INK, 0.1));
    y -= tl.length * 13.5;
    for (const l of wrap(clean(r[2]), F.reg, 8.8, CW - 40)) { text(l, ML + 40, y, F.reg, 8.8, MUTED); y -= 11.5; }
    y -= 6;
    if (x.note) {
      const lab = x.s === "na" ? "Motif" : withTag ? "Constat" : "Note";
      const nl = wrap(clean(x.note), F.reg, 10, CW - 104);
      ensure(14.5); text(lab, ML + 40, y, F.semi, 10, INK);
      nl.forEach((l, i) => { if (i) { y -= 14.5; ensure(14.5); } text(l, ML + 104, y, F.reg, 10, INK); });
      y -= 16;
    }
    const dl = dataLine(k);
    if (dl) { for (const l of wrap(clean(dl), F.reg, 9.2, CW - 40)) { ensure(12); text(l, ML + 40, y, F.reg, 9.2, INK2); y -= 12; } y -= 4; }
    if ((x.photos || []).length) { y -= 2; await photos(x.photos, ML + 40, CW - 40, withTag ? 104 : 78); }
    y -= 6; rule(y + 4); y -= 18;
  }

  // ---- 3. Écarts constatés ----
  const gaps = KEYS.filter((k) => A[k]?.s === "fix" || A[k]?.s === "ko").sort((x, z) => (A[x].s === "ko" ? 0 : 1) - (A[z].s === "ko" ? 0 : 1) || (x < z ? -1 : 1));
  if (gaps.length) { heading("Écarts constatés", Math.min(textH(gaps[0]) + 126, 300)); for (const k of gaps) await item(k, true); y -= 4; }

  // ---- 4. Observations (exigences conformes ou non applicables avec une note, une photo ou un chiffre de l'app) ----
  const obs = KEYS.filter((k) => (A[k]?.s === "ok" || A[k]?.s === "na") && ((A[k].note || "").trim() || (A[k].photos || []).length || dataLine(k)));
  if (obs.length) { heading("Observations", 80); for (const k of obs) await item(k, A[k].s === "na"); y -= 4; }

  // ---- Signatures ----
  // Cadres plus bas quand le gérant n'a pas signé : les signatures tiennent plus souvent sur la page en cours.
  const S = A._s;
  let sig: PDFImage | null = null;
  if (S?.path && a.photos[S.path]) { try { sig = await pdf.embedPng(a.photos[S.path]); } catch (_) { sig = null; } }
  const boxH = sig ? 112 : 66;
  heading("Signatures", boxH + 10);
  const colW = (CW - 20) / 2, top = y;
  const box = (x: number, title: string, lines: string[], sig?: PDFImage | null) => {
    page.drawRectangle({ x, y: top - boxH, width: colW, height: boxH, borderColor: LINE, borderWidth: 0.8 });
    let yy = top - 20;
    text(title, x + 14, yy, F.semi, 9.6, INK2); yy -= 18;
    for (const l0 of lines) for (const l of wrap(clean(l0), F.reg, 9.6, colW - 28)) { text(l, x + 14, yy, F.reg, 9.6, INK); yy -= 13.5; }
    if (sig) {
      const sh = 54, sw = Math.min(sh * sig.width / sig.height, colW - 28);
      const h2 = sw * sig.height / sig.width;
      page.drawImage(sig, { x: x + 14, y: top - boxH + 12, width: sw, height: Math.min(h2, sh) });
    }
  };
  box(ML, "Auditeur", [doc.auditor || "—", doc.submitted_at ? `Transmis le ${frDate(doc.submitted_at)} à ${hm(doc.submitted_at)}` : ""]);
  box(ML + colW + 20, "Gérant ou personne rencontrée", sig ? [S.name || "—", S.at ? `Signé le ${frDate(S.at)} à ${hm(S.at)}` : ""] : ["Non signé"], sig);
  y = top - boxH - 14;
  if (sig) { para(`${clean(S.name || "La personne rencontrée")} atteste avoir assisté à l'audit.`, F.reg, 8.8, INK2, ML + colW + 20, colW); }

  // ---- Numéros de page ----
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const t = `${i + 1} / ${pages.length}`;
    p.drawText(t, { x: (W - F.reg.widthOfTextAtSize(t, 8)) / 2, y: 30, size: 8, font: F.reg, color: MUTED });
  });
  return await pdf.save();
}
