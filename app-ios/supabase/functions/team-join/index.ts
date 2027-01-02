// MatSafe — team-join : rejoindre l'équipe d'un club grâce à une invitation par e-mail,
// ou se reconnecter avec un compte déjà rattaché à un membre actif du club.
// Appelé par l'app avec :
//   - Authorization : la session anonyme de l'appareil (celle qui sera reliée au club) ;
//   - body.emailToken : le jeton obtenu juste avant en vérifiant le code reçu par e-mail
//     (preuve que la personne possède bien l'adresse invitée).
// Effet : relie CET appareil au membre invité (device_bindings), exactement comme le
// code d'activation, et marque l'invitation comme acceptée.
import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const env = (n: string) => { const v = Deno.env.get(n); if (!v) throw new Error("missing " + n); return v; };
const svcClient = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const svc = svcClient();
  const devToken = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: dev } = devToken ? await svc.auth.getUser(devToken) : { data: { user: null } } as any;
  if (!dev?.user) return json({ error: "unauthenticated" }, 401);
  let b: any; try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  const emailToken = String(b.emailToken || "");
  if (!emailToken) return json({ error: "email_token_required" }, 400);
  const { data: em } = await svc.auth.getUser(emailToken);
  const who = em?.user;
  if (!who || !who.email || !(who.email_confirmed_at || (who as any).confirmed_at)) return json({ error: "email_not_verified" }, 401);
  const email = who.email.toLowerCase();

  // Invitations ouvertes pour cette adresse (la plus récente d'abord ; clubId optionnel pour choisir).
  let q = svc.from("team_invitations").select("id, club_id, member_id, created_at").ilike("email", email).is("revoked_at", null).order("created_at", { ascending: false });
  if (b.clubId) q = q.eq("club_id", String(b.clubId));
  const { data: invs } = await q;
  let inv: any = null, member: any = null;
  for (const i of invs ?? []) {
    const { data: m } = await svc.from("club_members").select("id, display_name, role_in_club, role_label, active, club_id").eq("id", (i as any).member_id).eq("active", true).maybeSingle();
    if (m) { inv = i; member = m; break; }
  }
  // Sans invitation : un compte déjà rattaché à un membre actif d'un club (gérant qui se reconnecte).
  if (!inv) {
    let mq = svc.from("club_members").select("id, display_name, role_in_club, role_label, active, club_id").eq("user_id", who.id).eq("active", true).order("created_at", { ascending: false });
    if (b.clubId) mq = mq.eq("club_id", String(b.clubId));
    const { data: ms } = await mq;
    if (ms && ms.length) { member = ms[0]; inv = { id: null, club_id: (member as any).club_id, member_id: (member as any).id }; }
  }
  if (!inv) return json({ error: "no_invitation" }, 404);

  const { data: club } = await svc.from("clubs").select("id, name, public_slug, active").eq("id", inv.club_id).maybeSingle();
  if (!club || !(club as any).active) return json({ error: "club_inactive" }, 403);

  const nowIso = new Date().toISOString();
  // Un appareil = un seul club / un seul membre : on remplace la liaison précédente.
  await svc.from("device_bindings").update({ active: false, revoked_at: nowIso }).eq("auth_user_id", dev.user.id).eq("active", true);
  const { data: binding, error: bErr } = await svc.from("device_bindings").insert({ club_id: inv.club_id, member_id: member.id, auth_user_id: dev.user.id, user_agent: req.headers.get("User-Agent") ?? null, last_seen_at: nowIso }).select("id").single();
  if (bErr) return json({ error: "binding_failed", detail: bErr.message }, 500);
  if (inv.id) await svc.from("team_invitations").update({ accepted_at: nowIso, accepted_user_id: who.id }).eq("id", inv.id).is("accepted_at", null);

  return json({ ok: true, binding: { id: (binding as any).id },
    club: { id: (club as any).id, name: (club as any).name, slug: (club as any).public_slug },
    member: { id: member.id, name: member.display_name, role: member.role_in_club, roleLabel: member.role_label } });
});
