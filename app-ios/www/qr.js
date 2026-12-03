/* MatSafe — reconnaissance des QR codes (logique pure, sans écran).
 *
 * RÈGLE N°1 (impérative) : les QR déjà imprimés au Cube — adresses github.io
 * du type « …/valider.html?z=JETON » ou « …/q/JETON » — doivent TOUJOURS
 * fonctionner. parseMatsafeQR(...) les reconnaît et en extrait le jeton de zone.
 *
 * L'appli embarque sa propre copie de valider.html : on peut donc rester
 * 100 % dans l'appli en ouvrant « valider.html?z=JETON » localement
 * (même projet Supabase, clé publique uniquement — règle n°5).
 */

/* Extrait le jeton de zone d'un texte de QR (URL complète, chemin, ou brut). */
export function zoneTokenFrom(text){
  if(!text) return null;
  const s = String(text).trim();

  // 1) Essai en tant qu'URL absolue (cas des QR imprimés : https://…github.io/…)
  try{
    const u = new URL(s);
    const z = u.searchParams.get('z');
    if(z) return z;
    const m = u.pathname.match(/\/q\/([^/?#]+)/);
    if(m) return decodeURIComponent(m[1]);
  }catch(_){ /* pas une URL absolue */ }

  // 2) Fragments relatifs ou bruts : « valider.html?z=… », « ?z=… », « /q/… »
  const mz = s.match(/[?&]z=([^&#\s]+)/);
  if(mz) return decodeURIComponent(mz[1]);
  const mq = s.match(/\/q\/([^/?#\s]+)/);
  if(mq) return decodeURIComponent(mq[1]);

  return null;
}

/* Un QR est-il un QR de validation MatSafe ? */
function looksLikeValidation(s){
  return /valider\.html|[?&]z=|\/q\//.test(s);
}

/* Détection (provisoire, à confirmer) d'un QR « rejoindre un club ».
 * Le format exact côté adhérent reste à valider avec l'équipe ; on reconnaît
 * déjà les formes probables sans rien casser. */
function joinInfoFrom(s){
  try{
    const u = new URL(s);
    if(/rejoindre|join|invite|club/i.test(u.pathname) || u.searchParams.has('club') || u.searchParams.has('c')){
      return { code: u.searchParams.get('c') || u.searchParams.get('club') || null, url: s };
    }
  }catch(_){ }
  // Pas de devinette sur un code « nu » : le format exact du QR « rejoindre un club »
  // sera confirmé avec l'équipe avant d'être reconnu automatiquement.
  return null;
}

/* QR d'activation coach (app) : « MATSAFE-ACT:1:<jeton de zone>:<code> ».
 * Texte volontairement non-URL : un appareil photo classique n'y voit pas de lien,
 * donc le code ne fuite pas. Lu uniquement par l'app. */
function activationFrom(s){
  const m = /^MATSAFE-ACT:1:([^:]+):([0-9]{4,8})$/i.exec(String(s).trim());
  if(m) return { zoneToken: m[1], code: m[2] };
  return null;
}

/* Analyse principale : renvoie un objet décrivant le QR scanné. */
export function parseMatsafeQR(text){
  const raw = text == null ? '' : String(text).trim();
  if(!raw) return { kind:'empty', raw };

  const act = activationFrom(raw);
  if(act) return { kind:'activate', zoneToken: act.zoneToken, code: act.code, raw };

  if(looksLikeValidation(raw)){
    const token = zoneTokenFrom(raw);
    if(token) return { kind:'validate', token, raw };
  }

  const join = joinInfoFrom(raw);
  if(join) return { kind:'join', ...join, raw };

  if(/^https?:\/\//i.test(raw)) return { kind:'url', url: raw, raw };

  return { kind:'unknown', raw };
}

/* Destination interne pour un QR de validation : la copie locale de valider.html,
 * en conservant le jeton d'origine (donc les QR imprimés marchent à l'identique). */
export function validateDestination(token){
  return 'valider.html?z=' + encodeURIComponent(token);
}
