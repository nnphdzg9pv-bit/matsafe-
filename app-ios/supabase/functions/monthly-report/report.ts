// MatSafe — compte rendu mensuel adhérent (PDF, une page).
// Fichier partagé : utilisé tel quel par la fonction Supabase « monthly-report »
// et par le test local. Aucune donnée nominative : seulement les chiffres du club.
import { PDFDocument, rgb } from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// Un conseil par mois (le compte rendu de décembre, reçu le 1er janvier, donne le conseil de janvier).
export const CONSEILS = [
  ["Prendre soin de ses pieds", "Après les fêtes, la reprise est le moment où les mycoses circulent le plus. Séchez bien entre les orteils après la douche, et portez des claquettes dès que vous quittez le tatami."],
  ["Rester chez soi quand on est malade", "Rhume, fièvre, gastro : un jour de repos protège tout le club. Apportez votre propre gourde et évitez de la partager."],
  ["Garder les ongles courts", "Des ongles courts et propres évitent les griffures et limitent les bactéries transmises pendant les échanges au sol."],
  ["Laver sa tenue après chaque séance", "Kimono, rashguard, short : un lavage après chaque entraînement, idéalement à 60 °C, et un séchage complet avant de les remettre."],
  ["Nettoyer son matériel", "Gants, protège-dents, protège-tibias : un nettoyage régulier et un séchage à l'air libre, jamais enfermés dans le sac."],
  ["Bien s'hydrater", "Avec la chaleur, on transpire davantage : buvez avant, pendant et après la séance, et prévoyez une serviette personnelle."],
  ["Préparer la reprise", "Avant de reprendre après une pause, lavez la tenue et le matériel restés dans le sac pendant les vacances."],
  ["Ne jamais marcher pieds nus hors du tatami", "Vestiaires, douches, toilettes : des claquettes à chaque fois, pour ne pas ramener sur le tapis ce qu'on a ramassé au sol."],
  ["Surveiller sa peau à la rentrée", "Une plaie, une rougeur ou un bouton inhabituel ? Couvrez-le, prévenez votre coach, et en cas de doute demandez l'avis d'un professionnel de santé."],
  ["Signaler plutôt que s'entraîner", "Une lésion de peau qui ne guérit pas se transmet facilement au contact. Mieux vaut faire une pause et en parler à son coach."],
  ["Se doucher rapidement après l'entraînement", "Une douche dans l'heure qui suit la séance réduit nettement le risque d'infection de la peau."],
  ["Laver son sac de sport", "Le sac garde l'humidité et les odeurs : videz-le après chaque séance et lavez-le de temps en temps."],
];

export const MOT = "Mois après mois, votre club s'engage pour un tatami propre. Grâce à vous et à vos retours, l'hygiène progresse : les compétiteurs peuvent se concentrer sur leur performance, et ceux qui viennent pour le plaisir s'entraînent sereinement. Merci de faire partie de cette démarche.";

export const KRY = "Un souci de peau ou une question de santé ? La téléconsultation est disponible dans l'app, rubrique Santé.";

const INK = rgb(0.04, 0.04, 0.04), GREY = rgb(0.42, 0.42, 0.42), RED = rgb(0.784, 0.243, 0.192), GREEN = rgb(0.184, 0.49, 0.31), LINE = rgb(0.91, 0.9, 0.88);

// data : { clubName, month: "2026-12-01", done, prevDone, zones, reported, fixed }
// assets : { logo: Uint8Array (PNG), fonts: { title, bold, semi, regular } (Uint8Array) }
export async function buildReport(data, assets) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const F = {
    title: await pdf.embedFont(assets.fonts.title, { subset: true }),
    bold: await pdf.embedFont(assets.fonts.bold, { subset: true }),
    semi: await pdf.embedFont(assets.fonts.semi, { subset: true }),
    reg: await pdf.embedFont(assets.fonts.regular, { subset: true }),
  };
  const m = new Date(data.month + "T12:00:00Z");
  const mi = m.getUTCMonth(), yr = m.getUTCFullYear();
  const moisNom = MOIS[mi] + " " + yr;
  const prevNom = MOIS[(mi + 11) % 12];
  pdf.setTitle("MatSafe — Compte rendu de " + moisNom);
  pdf.setAuthor("MatSafe");
  const page = pdf.addPage([595.28, 841.89]);
  const W = 595.28, H = 841.89, M = 56, TW = W - 2 * M;

  const wrap = (t, font, size, maxw) => {
    const out = []; let cur = "";
    for (const w of t.split(" ")) {
      const test = cur ? cur + " " + w : w;
      if (font.widthOfTextAtSize(test, size) <= maxw) cur = test; else { if (cur) out.push(cur); cur = w; }
    }
    if (cur) out.push(cur);
    return out;
  };
  const para = (y, t, font = F.reg, size = 10.5, color = INK, x = M, maxw = TW, lead = 1.45) => {
    for (const l of wrap(t, font, size, maxw)) { page.drawText(l, { x, y, size, font, color }); y -= size * lead; }
    return y;
  };
  const centre = (y, t, font, size, color) => page.drawText(t, { x: (W - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
  const label = (y, t) => { page.drawText(t.toUpperCase(), { x: M, y, size: 8.5, font: F.semi, color: GREY }); return y - 18; };
  const rule = (y) => { page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: LINE }); return y - 26; };

  // Logo centré, en grand.
  const logo = await pdf.embedPng(assets.logo);
  const lw = 150, lh = lw * logo.height / logo.width;
  let y = H - 44 - lh;
  page.drawImage(logo, { x: (W - lw) / 2, y, width: lw, height: lh });
  y -= 36;
  centre(y, "Compte rendu de " + moisNom, F.title, 22, INK); y -= 20;
  centre(y, data.clubName, F.reg, 11, GREY); y -= 18;
  if (data.labelSince) {
    const dfr = (d) => { const x = new Date(d + "T12:00:00Z"); return x.getUTCDate() + (x.getUTCDate() === 1 ? "er" : "") + " " + MOIS[x.getUTCMonth()] + " " + x.getUTCFullYear(); };
    const lt = "Labellisé MatSafe depuis le " + dfr(data.labelSince) + (data.lastControl ? " · Dernier contrôle : " + dfr(data.lastControl) : "");
    centre(y, lt, F.semi, 9.5, GREEN); y -= 16;
  }
  y -= 16;
  y = rule(y);

  // 1. L'hygiène du club.
  y = label(y, "L'hygiène du club ce mois-ci");
  if (data.done > 0) {
    y = para(y, "Grâce à MatSafe, votre club a tracé " + data.done + " nettoyage" + (data.done > 1 ? "s" : "") + " de tatami en " + MOIS[mi] + " : chaque nettoyage est enregistré et visible dans votre planning.", F.semi, 11.5, INK);
    y -= 4;
  }
  const cols = [[String(data.done), "nettoyages de tatami", "validés après les cours"]];
  if (data.zones > 0) cols.push([String(data.zones), "entretiens de vestiaires,", "sanitaires et matériel"]);
  const cw = TW / 2;
  cols.forEach(([n, a, b], i) => {
    const x = M + i * cw;
    page.drawText(n, { x, y: y - 30, size: 34, font: F.title, color: INK });
    page.drawText(a, { x, y: y - 48, size: 9.5, font: F.reg, color: GREY });
    page.drawText(b, { x, y: y - 61, size: 9.5, font: F.reg, color: GREY });
  });
  y -= 84;
  // Tendance : affichée seulement si elle est positive.
  if (data.prevDone > 0 && data.done > data.prevDone) {
    y = para(y, "En progression par rapport à " + prevNom + " : " + (data.done - data.prevDone) + " nettoyages validés en plus.", F.semi, 10.5, GREEN);
  }
  y -= 8; y = rule(y);

  // 2. Vos retours ont compté.
  y = label(y, "Vos retours ont compté");
  if (data.reported > 0) {
    const s = data.reported > 1 ? "s" : "";
    let t = data.reported + " point" + s + " signalé" + s + " par les adhérents ce mois-ci";
    t += data.fixed > 0 ? ", dont " + data.fixed + " déjà réglé" + (data.fixed > 1 ? "s" : "") + " par le club." : ", transmis au club.";
    y = para(y, t);
  } else {
    y = para(y, "Aucun point signalé par les adhérents ce mois-ci.");
  }
  y = para(y - 2, "Un souci d'hygiène ? Faites un retour depuis l'app, en dix secondes. C'est anonyme : le club le reçoit sans savoir qui l'a envoyé.", F.reg, 9.5, GREY);
  y -= 8; y = rule(y);

  // 3. Le conseil du mois (celui du mois qui commence).
  const [ct, cb] = CONSEILS[(mi + 1) % 12];
  y = label(y, "Le conseil du mois");
  y = para(y, ct, F.bold, 12.5, INK); y -= 2;
  y = para(y, cb);
  // Pied de page : téléconsultation, en discret.
  page.drawLine({ start: { x: M, y: 74 }, end: { x: W - M, y: 74 }, thickness: 0.6, color: LINE });
  para(56, KRY, F.reg, 9, GREY);
  page.drawText("matsafe.fr", { x: W - M - F.semi.widthOfTextAtSize("matsafe.fr", 9), y: 40, size: 9, font: F.semi, color: RED });

  return await pdf.save();
}
