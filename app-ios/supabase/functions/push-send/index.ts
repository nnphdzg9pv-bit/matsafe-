// MatSafe — push-send : envoie les notifications APNs.
// Appelée par les déclencheurs de la base avec { kind, id }. Elle ne fait pas confiance
// au message : elle relit l'événement en base, vérifie qu'il est récent (5 min) et ne
// l'envoie qu'une fois (journal push_log). Secrets lus dans l'environnement :
// APNS_PRIVATE_KEY (contenu du fichier .p8), APNS_KEY_ID, APNS_TEAM_ID.
import { createClient } from "npm:@supabase/supabase-js@2";

const TOPIC = "fr.matsafe.ios";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CATS: Record<string, string> = { hygiene: "Hygiène", materiel: "Matériel", vestiaires: "Vestiaires", sanitaires: "Sanitaires", douches_sanitaires: "Douches et sanitaires", tatami: "Tatami", autre: "Autre" };
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function b64url(buf: ArrayBuffer | Uint8Array | string) {
  const bytes = typeof buf === "string" ? new TextEncoder().encode(buf) : new Uint8Array(buf as ArrayBuffer);
  let s = ""; bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
let jwtCache: { t: string; at: number } | null = null;
async function apnsJwt() {
  if (jwtCache && Date.now() - jwtCache.at < 40 * 60 * 1000) return jwtCache.t;
  const pem = (Deno.env.get("APNS_PRIVATE_KEY") || "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: (Deno.env.get("APNS_KEY_ID")||"R64L8758WS") }));
  const body = b64url(JSON.stringify({ iss: (Deno.env.get("APNS_TEAM_ID")||"TVHVAG5X68"), iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + body));
  const t = head + "." + body + "." + b64url(sig);
  jwtCache = { t, at: Date.now() };
  return t;
}
async function sendOne(dev: { token: string; env: string }, title: string, body: string, data: Record<string, string>) {
  const payload = JSON.stringify({ aps: { alert: { title, body }, sound: "default" }, ...data });
  const jwt = await apnsJwt();
  const go = (env: string) => fetch(`https://${env === "sandbox" ? "api.sandbox.push.apple.com" : "api.push.apple.com"}/3/device/${dev.token}`, {
    method: "POST",
    headers: { authorization: `bearer ${jwt}`, "apns-topic": TOPIC, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" },
    body: payload,
  });
  let r = await go(dev.env);
  if (r.status === 400) {
    const why = (await r.json().catch(() => ({}))).reason;
    if (why === "BadDeviceToken") {   // build Xcode (sandbox) ou App Store (production) : on essaie l'autre
      const other = dev.env === "sandbox" ? "production" : "sandbox";
      r = await go(other);
      if (r.ok) await db.from("push_devices").update({ env: other }).eq("token", dev.token);
    }
  }
  if (r.status === 410) await db.from("push_devices").delete().eq("token", dev.token);
  return r.ok;
}
async function once(key: string) {
  const { error } = await db.from("push_log").insert({ key });
  return !error;   // conflit = déjà envoyé
}
const recent = (ts: string) => Date.now() - new Date(ts).getTime() < 5 * 60 * 1000;
async function slugOf(clubId: string) {
  const { data } = await db.from("clubs").select("public_slug").eq("id", clubId).single();
  return data?.public_slug as string | undefined;
}

Deno.serve(async (req) => {
  try {
    const { kind, id } = await req.json();
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("bad", { status: 400 });
    let devices: { token: string; env: string; retour_hashes?: string[] }[] = [];
    let title = "", body = "", key = "", data: Record<string, string> = {};

    if (kind === "new_return") {
      const { data: r } = await db.from("member_returns").select("id,club_id,category,created_at").eq("id", id).single();
      if (!r || !recent(r.created_at)) return new Response("old");
      const slug = await slugOf(r.club_id); if (!slug) return new Response("noclub");
      ({ data: devices = [] } = await db.from("push_devices").select("token,env").eq("club_slug", slug).eq("role", "gerant") as any);
      title = "Nouveau retour d'un adhérent"; body = (CATS[r.category] || "Retour") + " · à traiter dans l'app"; key = "new_return:" + id; data = { go: "returns" };
    } else if (kind === "return_update") {
      const { data: r } = await db.from("member_returns").select("id,club_id,status,public_reply,token_hash,user_id,updated_at").eq("id", id).single();
      if (!r || !recent(r.updated_at)) return new Response("old");
      const slug = await slugOf(r.club_id); if (!slug) return new Response("noclub");
      const { data: all = [] } = await db.from("push_devices").select("token,env,retour_hashes").eq("club_slug", slug).eq("role", "adherent") as any;
      const h = String(r.token_hash || "").toLowerCase();
      devices = (all || []).filter((d: any) => (d.retour_hashes || []).some((x: string) => String(x).toLowerCase() === h));
      // Retour rattaché à un compte : tous les téléphones de ce compte, quel que soit le club affiché.
      if (r.user_id) {
        const { data: mine = [] } = await db.from("push_devices").select("token,env").eq("user_id", r.user_id) as any;
        for (const d of (mine || [])) if (!devices.some((x) => x.token === d.token)) devices.push(d);
      }
      if (r.status === "resolu") { title = "Votre retour a été traité"; body = r.public_reply ? "Le club vous a répondu : " + String(r.public_reply).slice(0, 120) : "Merci, le club a réglé le point signalé."; }
      else if (r.status === "pris_en_charge") { title = "Votre retour est pris en charge"; body = r.public_reply ? "Le club vous a répondu : " + String(r.public_reply).slice(0, 120) : "Le club s'en occupe."; }
      else if (r.public_reply) { title = "Le club a répondu à votre retour"; body = String(r.public_reply).slice(0, 140); }
      else return new Response("nothing");
      key = "return_update:" + id + ":" + r.status + ":" + (r.public_reply ? r.public_reply.length : 0); data = { go: "retours" };
    } else if (kind === "cancel") {
      const { data: c } = await db.from("club_schedule_cancellations").select("id,club_id,cancellation_date,created_at,schedule_slot_id").eq("id", id).single();
      if (!c || !recent(c.created_at)) return new Response("old");
      const slug = await slugOf(c.club_id); if (!slug) return new Response("noclub");
      const today = new Date().toISOString().slice(0, 10), in14 = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
      if (c.cancellation_date < today || c.cancellation_date > in14) return new Response("far");
      // Une fermeture annule plusieurs cours d'un coup : un seul message pour le lot.
      const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const { count } = await db.from("club_schedule_cancellations").select("id", { count: "exact", head: true })
        .eq("club_id", c.club_id).gte("created_at", since).gte("cancellation_date", today).lte("cancellation_date", in14);
      ({ data: devices = [] } = await db.from("push_devices").select("token,env").eq("club_slug", slug).eq("role", "adherent") as any);
      if ((count || 1) > 1) {
        title = (count) + " cours annulés"; body = "Le club a modifié le planning. Voir les cours de la semaine.";
        key = "cancel-batch:" + c.club_id + ":" + Math.floor(Date.now() / (5 * 60 * 1000));
      } else {
        const { data: s } = await db.from("club_schedule_slots").select("discipline,start_time").eq("id", c.schedule_slot_id).single();
        const d = new Date(c.cancellation_date + "T12:00:00Z");
        title = "Cours annulé";
        body = (s?.discipline || "Cours") + (s?.start_time ? " de " + String(s.start_time).slice(0, 5).replace(":", "h") : "") + ", " + JOURS[d.getUTCDay()] + " " + d.getUTCDate() + " " + MOIS[d.getUTCMonth()];
        key = "cancel:" + id;
      }
      data = { go: "emploi" };
    } else if (kind === "monthly") {
      // Le 1er du mois (pg_cron) : « Le bilan de <mois> est disponible ». Accepté seulement les 1er et 2 du mois.
      const paris = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }));
      if (paris.getDate() > 2) return new Response("notnow");
      const { data: club } = await db.from("clubs").select("id,public_slug,active").eq("id", id).single();
      if (!club || !club.active || !club.public_slug) return new Response("noclub");
      ({ data: devices = [] } = await db.from("push_devices").select("token,env").eq("club_slug", club.public_slug).eq("role", "adherent") as any);
      const prev = new Date(paris.getFullYear(), paris.getMonth() - 1, 1);
      const m = MOIS[prev.getMonth()];
      title = "Votre compte rendu du mois " + (/^[aeiouéè]/.test(m) ? "d’" : "de ") + m + " est disponible";
      body = "Nettoyages, points réglés : voyez ce que votre club a fait pour votre hygiène.";
      key = "monthly:" + club.id + ":" + prev.getFullYear() + "-" + (prev.getMonth() + 1); data = { go: "bilan" };
    } else if (kind === "recap") {
      // Récap du soir pour le gérant (pg_cron à 20 h et 21 h UTC) : envoyé seulement à 22 h, heure de Paris, une fois par jour.
      const paris = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }));
      if (paris.getHours() !== 22) return new Response("notnow");
      const { data: club } = await db.from("clubs").select("id,public_slug,active").eq("id", id).single();
      if (!club || !club.active || !club.public_slug) return new Response("noclub");
      const day = paris.getFullYear() + "-" + String(paris.getMonth() + 1).padStart(2, "0") + "-" + String(paris.getDate()).padStart(2, "0");
      const { data: st } = await db.rpc("month_cleaning_stats", { p_club: club.id, p_from: day, p_to: day });
      const row: any = Array.isArray(st) ? st[0] : st;
      const planned = Number(row?.planned || 0), done = Number(row?.done || 0);
      if (!planned) return new Response("nocourse");
      ({ data: devices = [] } = await db.from("push_devices").select("token,env").eq("club_slug", club.public_slug).eq("role", "gerant") as any);
      const miss = Math.max(0, planned - done);
      title = "Hygiène du jour";
      body = !miss ? "Tous les cours du jour ont un nettoyage validé."
        : (done + (done > 1 ? " nettoyages validés" : " nettoyage validé") + " · " + miss + (miss > 1 ? " cours sans validation" : " cours sans validation") + " aujourd'hui");
      key = "recap:" + club.id + ":" + day; data = { go: "hygiene" };
    } else return new Response("kind", { status: 400 });

    if (!devices || !devices.length) return new Response("nodevice");
    if (!(await once(key))) return new Response("dup");
    let n = 0;
    for (const dv of devices) { try { if (await sendOne(dv, title, body, data)) n++; } catch (_) { /* on continue */ } }
    await db.from("push_log").update({ devices: n }).eq("key", key);
    return new Response(JSON.stringify({ sent: n }), { headers: { "content-type": "application/json" } });
  } catch (_e) {
    return new Response("error", { status: 500 });
  }
});
