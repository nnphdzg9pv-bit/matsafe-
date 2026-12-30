// MATSAFE — compte rendu d'audit en PDF (A4), dans la DA de l'app :
// logo MATSAFE centré en haut, Archivo pour les titres, IBM Plex Sans pour le texte, écru #F2F0EC, encre #161718.
// Le titre n'apparaît qu'une fois ; les pages suivantes sont la suite du document (seul le numéro de page est répété).
import { PDFDocument, rgb, popGraphicsState, pushGraphicsState, setCharacterSpacing } from "npm:pdf-lib@1.17.1";
import type { PDFFont, PDFImage, PDFPage } from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";

export type Ref = Record<string, [string, string, string]>;
export interface AuditDoc {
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
  pdf.setAuthor("MATSAFE");
  pdf.setCreator("MATSAFE");
  pdf.setProducer("MATSAFE");
  pdf.setLanguage("fr-FR");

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

  const W = 595.28, H = 841.89, ML = 52, MR = 52, MT = 46, MB = 58, CW = W - ML - MR;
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
        while (width(w, f, s) > max) { // mot trop long : coupé
          let i = w.length - 1; while (i > 1 && width(w.slice(0, i), f, s) > max) i--;
          if (line) { out.push(line); line = ""; }
          out.push(w.slice(0, i)); w = w.slice(i);
        }
        const tryLine = line ? line + " " + w : w;
        if (width(tryLine, f, s) <= max) line = tryLine; else { out.push(line); line = w; }
      }
      out.push(line);
    }
    return out;
  }
  function newPage() { page = pdf.addPage([W, H]); y = H - MT; }
  function ensure(h: number) { if (y - h < MB) newPage(); }
  function roundRect(x: number, yy: number, w: number, h: number, r: number, color: ReturnType<typeof rgb>, border?: ReturnType<typeof rgb>) {
    const k = 0.5523 * r;
    const p = `M ${x + r} ${yy} L ${x + w - r} ${yy} C ${x + w - r + k} ${yy} ${x + w} ${yy + r - k} ${x + w} ${yy + r} L ${x + w} ${yy + h - r} C ${x + w} ${yy + h - r + k} ${x + w - r + k} ${yy + h} ${x + w - r} ${yy + h} L ${x + r} ${yy + h} C ${x + r - k} ${yy + h} ${x} ${yy + h - r + k} ${x} ${yy + h - r} L ${x} ${yy + r} C ${x} ${yy + r - k} ${x + r - k} ${yy} ${x + r} ${yy} Z`;
    // drawSvgPath mesure y vers le bas depuis le point d'origine : on place l'origine en haut à gauche de la page.
    page.drawSvgPath(p.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, px, py) => `${px} ${(H - Number(py)).toFixed(2)}`), {
      x: 0, y: H, color, borderColor: border, borderWidth: border ? 0.8 : 0,
    });
  }
  function eyebrow(t: string, x: number, yy: number, color = MUTED) { text(clean(t, dispSet).toUpperCase(), x, yy, F.d8, 8.5, color, 0.7); }
  function center(t: string, f: PDFFont, s: number, yy: number, color = INK, sp = 0) { text(t, (W - width(t, f, s, sp)) / 2, yy, f, s, color, sp); }

  // Chiffres de l'app MATSAFE figés à l'envoi du rapport (exigences 14 et 16).
  const D = (doc.answers || {})._data || null;
  const dataLine = (k: string) => {
    if (!D) return "";
    if (k === "14") return `Dans l'app MATSAFE, 30 derniers jours : ${D.cleanings30} nettoyage${D.cleanings30 > 1 ? "s" : ""} validé${D.cleanings30 > 1 ? "s" : ""}${D.lastCleaning ? `, dernier le ${frDate(D.lastCleaning)}` : ""}.`;
    if (k === "16") return `Dans l'app MATSAFE, 30 derniers jours : ${D.sig30} signalement${D.sig30 > 1 ? "s" : ""} reçu${D.sig30 > 1 ? "s" : ""}, ${D.sigResolved} traité${D.sigResolved > 1 ? "s" : ""}.`;
    return "";
  };
  const REF = doc.ref || {};
  const KEYS = Object.keys(REF).sort();
  const A = doc.answers || {};
  const n = { ok: 0, fix: 0, ko: 0, na: 0 } as Record<string, number>;
  KEYS.forEach((k) => { const s = A[k]?.s; if (s && n[s] !== undefined) n[s]++; });

  // ---- En-tête (une seule fois) ----
  const logo: PDFImage = await pdf.embedPng(a.logo);
  const lw = 150, lh = lw * logo.height / logo.width;
  page.drawImage(logo, { x: (W - lw) / 2, y: y - lh, width: lw, height: lh });
  y -= lh + 30;
  const eb = "COMPTE RENDU D'AUDIT";
  text(eb, (W - width(eb, F.d8, 9, 1.2)) / 2, y, F.d8, 9, MUTED, 1.2);
  y -= 30;
  for (const l of wrap(clean(name, dispSet), F.d9, 28, CW)) { center(l, F.d9, 28, y, INK, -0.4); y -= 31; }
  y += 6;
  const addr = clean([doc.club?.address, [doc.club?.postal, doc.club?.city].filter(Boolean).join(" ")].filter(Boolean).join(", "));
  if (addr) { for (const l of wrap(addr, F.reg, 10.5, CW)) { center(l, F.reg, 10.5, y, INK2); y -= 15; } }
  const start = (A._t && A._t.start) || null;
  const when = doc.submitted_at ? `Audit du ${frDate(doc.submitted_at)}${start && hm(start) && hm(start) !== hm(doc.submitted_at) ? `, de ${hm(start)} à ${hm(doc.submitted_at)}` : ""}` : "";
  const meta = clean([when, doc.auditor ? `Auditeur : ${doc.auditor}` : ""].filter(Boolean).join("  ·  "));
  if (meta) { center(meta, F.reg, 10, y, INK2); y -= 15; }
  const met = clean(A._p?.note || "");
  if (met) { center(`Personne rencontrée : ${met}`, F.reg, 10, y, INK2); y -= 15; }
  y -= 16;

  // ---- Chiffres clés ----
  const gap = 10, bw = (CW - 2 * gap) / 3, bh = 66;
  [["ok", "Conformes"], ["fix", "À corriger"], ["ko", "Non conformes"]].forEach(([k, l], i) => {
    const x = ML + i * (bw + gap);
    roundRect(x, y - bh, bw, bh, 12, ECRU);
    text(String(n[k]), x + 14, y - 36, F.d9, 27, INK, -0.5);
    text(l, x + 14, y - 54, F.semi, 9.5, INK2);
  });
  y -= bh + 22;
  if (n.na) { const t = `${n.na} exigence${n.na > 1 ? "s" : ""} non applicable${n.na > 1 ? "s" : ""}`; center(t, F.reg, 9.5, y + 6, INK2); y -= 16; }

  // ---- Avis de l'auditeur et décision MATSAFE ----
  function block(label: string, title: string, body?: string) {
    const lines = body ? wrap(clean(body), F.reg, 10, CW - 36) : [];
    const h = 18 + 12 + 20 + (lines.length ? 6 + lines.length * 14 : 0) + 12;
    ensure(h + 10);
    roundRect(ML, y - h, CW, h, 14, WHITE, LINE);
    let yy = y - 24;
    eyebrow(label, ML + 18, yy);
    yy -= 22;
    text(clean(title, dispSet), ML + 18, yy, F.d8, 15, INK, -0.2);
    yy -= 8;
    for (const l of lines) { yy -= 14; text(l, ML + 18, yy, F.reg, 10, INK2); }
    y -= h + 10;
  }
  block("Avis de l'auditeur", VERDICTS[doc.verdict || ""] || "—", A._c?.note || "");
  if (doc.decision && DECISIONS[doc.decision]) {
    const Dd = A._d || {};
    const body = [Dd.due && doc.decision === "corrections" ? `Corrections à faire avant le ${frDate(Dd.due + "T12:00:00Z")}.` : "", Dd.msg || ""].filter(Boolean).join("\n");
    block("Décision MATSAFE", `${DECISIONS[doc.decision]}${doc.decided_at ? ` le ${frDate(doc.decided_at)}` : ""}`, body);
  }
  y -= 10;

  // ---- Points à corriger ----
  const gaps = KEYS.filter((k) => A[k]?.s === "fix" || A[k]?.s === "ko").sort((x, z) => (A[x].s === "ko" ? 0 : 1) - (A[z].s === "ko" ? 0 : 1) || (x < z ? -1 : 1));
  function section(label: string, count: number, minNext: number) {
    ensure(30 + minNext);
    eyebrow(label, ML, y, INK2);
    if (count >= 0) { const c = String(count); text(c, W - MR - width(c, F.d8, 8.5), y, F.d8, 8.5, MUTED); }
    y -= 9; page.drawLine({ start: { x: ML, y }, end: { x: W - MR, y }, thickness: 0.8, color: LINE }); y -= 20;
  }
  // Mise en page des photos : rangées de hauteur fixe, largeur selon le format.
  const imgCache: Record<string, PDFImage | null> = {};
  async function img(path: string) {
    if (path in imgCache) return imgCache[path];
    const b = a.photos[path];
    try { imgCache[path] = b ? await pdf.embedJpg(b) : null; } catch (_) { imgCache[path] = null; }
    return imgCache[path];
  }
  async function photoRows(paths: string[], maxW: number) {
    const PH = 104, G = 8, rows: { im: PDFImage; w: number; cap: string }[][] = [];
    let row: { im: PDFImage; w: number; cap: string }[] = [], rw = 0;
    for (const p of paths) {
      const im = await img(p); if (!im) continue;
      const w = Math.min(PH * im.width / im.height, maxW);
      if (row.length && rw + G + w > maxW) { rows.push(row); row = []; rw = 0; }
      row.push({ im, w, cap: clean(photoCaption(p)) }); rw += (row.length > 1 ? G : 0) + w;
    }
    if (row.length) rows.push(row);
    return { rows, PH, G, CAP: rows.some((r) => r.some((it) => it.cap)) ? 12 : 0 };
  }
  const tx = ML + 46, tw = CW - 46;
  async function measure(k: string) {
    const r = REF[k], x = A[k];
    const tLines = wrap(clean(r[1], dispSet), F.d8, 11, tw - 96);
    const dLines = wrap(clean(r[2]), F.reg, 8.8, tw);
    const nLines = wrap(clean(x.note || "Pas de remarque."), F.reg, 10.2, tw - 60);
    const mLines = dataLine(k) ? wrap(clean(dataLine(k)), F.reg, 9.2, tw) : [];
    const pr = await photoRows(x.photos || [], tw);
    const hText = tLines.length * 14 + 6 + dLines.length * 11.5 + 10 + nLines.length * 14.5 + (mLines.length ? 6 + mLines.length * 12 : 0);
    const hPhotos = pr.rows.length ? 10 + pr.rows.length * (pr.PH + pr.CAP + pr.G) : 0;
    // hHead : texte + première rangée de photos. Les rangées suivantes passent d'elles-mêmes à la page suivante,
    // donc une exigence commence sur la page en cours dès que ce début y tient (pas de grand blanc en bas de page).
    const hHead = hText + 18 + (pr.rows.length ? 10 + pr.PH + pr.CAP + pr.G : 0);
    return { r, x, tLines, dLines, nLines, mLines, pr, h: Math.min(hText + hPhotos + 18, H - MT - MB - 40), hHead: Math.min(hHead, H - MT - MB - 40) };
  }
  if (gaps.length) {
    section("Points à corriger", gaps.length, (await measure(gaps[0])).hHead);
    for (const k of gaps) {
      const { r, x, tLines, dLines, nLines, mLines, pr, hHead } = await measure(k);
      ensure(hHead);
      const top = y;
      // numéro + pastille
      page.drawCircle({ x: ML + 5, y: top - 4, size: 3.6, color: DOT[r[0]] || MUTED });
      text(k, ML + 14, top - 8, F.d8, 10.5, INK);
      // étiquette d'état
      const tag = STATES[x.s], ts = 8.6, tgw = width(tag, F.bold, ts) + 18;
      roundRect(W - MR - tgw, top - 13, tgw, 17, 8.5, x.s === "ko" ? INK : ECRU);
      text(tag, W - MR - tgw + 9, top - 7.6, F.bold, ts, x.s === "ko" ? WHITE : INK);
      let yy = top - 8;
      for (const l of tLines) { text(l, tx, yy, F.d8, 11, INK, 0.1); yy -= 14; }
      yy -= 2;
      for (const l of dLines) { text(l, tx, yy, F.reg, 8.8, INK2); yy -= 11.5; }
      yy -= 8;
      text("Constat", tx, yy, F.semi, 10.2, INK);
      nLines.forEach((l, i) => { text(l, tx + 60, yy, F.reg, 10.2, INK); if (i < nLines.length - 1) yy -= 14.5; });
      yy -= 6;
      if (mLines.length) { yy -= 8; for (const l of mLines) { text(l, tx, yy, F.reg, 9.2, INK2); yy -= 12; } yy += 6; }
      if (pr.rows.length) {
        yy -= 4;
        for (const row of pr.rows) {
          if (yy - pr.PH - pr.CAP < MB) { newPage(); yy = y; }
          let px = tx;
          for (const it of row) {
            const ih = it.w * it.im.height / it.im.width > pr.PH ? pr.PH : it.w * it.im.height / it.im.width;
            const iw = ih * it.im.width / it.im.height;
            page.drawImage(it.im, { x: px, y: yy - ih, width: iw, height: ih });
            if (it.cap) text(it.cap, px, yy - pr.PH - 9, F.reg, 7.4, MUTED);
            px += iw + pr.G;
          }
          yy -= pr.PH + pr.CAP + pr.G;
        }
      }
      y = yy - 10;
      page.drawLine({ start: { x: ML, y: y + 2 }, end: { x: W - MR, y: y + 2 }, thickness: 0.6, color: LINE });
      y -= 18;
    }
    y -= 4;
  }

  // ---- Exigences conformes ----
  async function compactList(keys: string[]) {
    for (const k of keys) {
      const r = REF[k];
      const lines = wrap(clean(r[1], dispSet), F.d8, 9.6, CW - 46);
      const note = String(A[k].note || "").trim();
      const nLines = note ? wrap(clean(note), F.reg, 9.2, CW - 46) : [];
      const mLines = dataLine(k) ? wrap(clean(dataLine(k)), F.reg, 9.2, CW - 46) : [];
      const pr = await photoRows(A[k].photos || [], CW - 46);
      const PHs = 70, hPh = pr.rows.length ? 6 + pr.rows.length * (PHs + pr.CAP + pr.G) : 0;
      const h = lines.length * 12.5 + (nLines.length ? 2 + nLines.length * 12 : 0) + (mLines.length ? 2 + mLines.length * 12 : 0) + hPh + 9;
      const hHead = h - hPh + (pr.rows.length ? 6 + PHs + pr.CAP + pr.G : 0);
      ensure(Math.min(hHead, H - MT - MB - 40));
      page.drawCircle({ x: ML + 5, y: y + 3.2, size: 3.4, color: DOT[r[0]] || MUTED });
      text(k, ML + 14, y, F.d8, 9.6, INK);
      let yy = y;
      for (const l of lines) { text(l, ML + 46, yy, F.d8, 9.6, INK, 0.1); yy -= 12.5; }
      if (nLines.length) { yy -= 1; for (const l of nLines) { text(l, ML + 46, yy, F.reg, 9.2, INK2); yy -= 12; } }
      if (mLines.length) { yy -= 1; for (const l of mLines) { text(l, ML + 46, yy, F.reg, 9.2, INK2); yy -= 12; } }
      if (pr.rows.length) {
        yy -= 2;
        for (const row of pr.rows) {
          if (yy - PHs - pr.CAP < MB) { newPage(); yy = y; }
          let px = ML + 46;
          for (const it of row) {
            const iw = PHs * it.im.width / it.im.height; page.drawImage(it.im, { x: px, y: yy - PHs, width: iw, height: PHs });
            if (it.cap) text(it.cap, px, yy - PHs - 9, F.reg, 7.4, MUTED);
            px += Math.max(iw, it.cap ? width(it.cap, F.reg, 7.4) : 0) + pr.G;
          }
          yy -= PHs + pr.CAP + pr.G;
        }
        yy += 4;
      }
      y = yy - 9;
    }
  }
  const oks = KEYS.filter((k) => A[k]?.s === "ok");
  if (oks.length) { section("Exigences conformes", oks.length, 60); await compactList(oks); }
  const nas = KEYS.filter((k) => A[k]?.s === "na");
  if (nas.length) { y -= 10; section("Non applicables", nas.length, 40); await compactList(nas); }
  const unanswered = KEYS.filter((k) => !A[k]?.s);
  if (unanswered.length) {
    section("Exigences non renseignées", unanswered.length, 20);
    for (const k of unanswered) { ensure(22); text(`${k}  ${clean(REF[k][1], dispSet)}`, ML, y, F.d8, 9.6, MUTED); y -= 21; }
  }

  // ---- Signature du gérant (attestation de passage) ----
  const S = A._s;
  if (S && S.path && a.photos[S.path]) {
    let sig: PDFImage | null = null; try { sig = await pdf.embedPng(a.photos[S.path]); } catch (_) { sig = null; }
    if (sig) {
      const sh = 64, sw = Math.min(sh * sig.width / sig.height, 240);
      const nm = clean(S.name || "Le gérant");
      const att = `${nm} atteste avoir assisté à l'audit.`;
      y -= 10; section("Signature du gérant", -1, 24 + sh + 30);
      text(att, ML, y, F.reg, 10.2, INK); y -= 10;
      roundRect(ML, y - sh - 12, sw + 24, sh + 12, 10, ECRU);
      page.drawImage(sig, { x: ML + 12, y: y - sh - 6, width: sw, height: sw * sig.height / sig.width > sh ? sh : sw * sig.height / sig.width });
      y -= sh + 28;
      if (S.at) { text(clean(`Signé le ${frDate(S.at)} à ${hm(S.at)}`), ML, y, F.reg, 9.2, INK2); y -= 14; }
    }
  }

  // ---- Numéros de page ----
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const t = `${i + 1} / ${pages.length}`;
    p.drawText(t, { x: (W - F.reg.widthOfTextAtSize(t, 8)) / 2, y: 30, size: 8, font: F.reg, color: MUTED });
  });
  return await pdf.save();
}
