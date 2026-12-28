import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type":"application/json" } });
const env = (n: string) => { const v = Deno.env.get(n); if (!v) throw new Error("missing " + n); return v; };
const svcClient = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
async function requireUser(req: Request) { const svc = svcClient(); const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", ""); if (!token) return null; const { data, error } = await svc.auth.getUser(token); if (error || !data.user) return null; return data.user; }
function roleLabel(e: string | null): string { const m: Record<string,string> = { coach:"Coach", hygiene_referent:"Référent", club_direction:"Direction", cleaning_staff:"Intervenant" }; return (e && m[e]) || ""; }
function roleEnum(label: string): string { const s = (label||"").toLowerCase(); if (s.includes("direction")) return "club_direction"; if (s.includes("référent") || s.includes("referent")) return "hygiene_referent"; if (s.includes("coach")) return "coach"; return "cleaning_staff"; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const user = await requireUser(req); if (!user) return json({ error: "unauthenticated" }, 401);
  let b: any; try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const svc = svcClient();
  const { data: binding } = await svc.from("device_bindings").select("id, member_id, club_id, active").eq("auth_user_id", user.id).eq("active", true).maybeSingle();
  let clubId: string | null = binding?.club_id ?? null;
  let callerRole: string | null = null;
  if (binding) { const { data: m } = await svc.from("club_members").select("role_in_club, active").eq("id", binding.member_id).maybeSingle(); if (m && m.active) callerRole = m.role_in_club; }
  let isAdmin = false;
  try { const { data: pa } = await svc.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle(); isAdmin = !!pa; } catch { isAdmin = false; }
  if (isAdmin && !clubId && b.clubId) clubId = b.clubId;

  // PILOTE : pour le club ouvert (clubs.pilot_open=true), la gestion d'équipe est ouverte
  // (sans liaison ni rôle direction), EXACTEMENT comme les autres écritures du pilote.
  // Portée stricte : uniquement les clubs dont pilot_open=true. Les autres clubs gardent
  // la règle direction/référent. L'enrôlement ne change donc jamais le comportement en pilote.
  let pilotOpen = false;
  const slug = (b && b.slug != null) ? String(b.slug).trim() : "";
  if (clubId) {
    const { data: c } = await svc.from("clubs").select("pilot_open").eq("id", clubId).maybeSingle();
    pilotOpen = !!(c && (c as any).pilot_open);
  } else if (slug) {
    const { data: c } = await svc.from("clubs").select("id, pilot_open").eq("active", true).ilike("public_slug", slug).maybeSingle();
    if (c && (c as any).pilot_open) { clubId = (c as any).id; pilotOpen = true; }
  }

  if (!clubId) return json({ error: "not_enrolled" }, 403);
  const canManage = isAdmin || pilotOpen || callerRole === "club_direction" || callerRole === "hygiene_referent";

  async function listMembers() {
    const { data: rows } = await svc.from("club_members").select("id, display_name, role_label, role_in_club").eq("club_id", clubId).eq("active", true).order("role_in_club", { ascending: true }).order("display_name", { ascending: true });
    // Invitations par e-mail (table privée) : statut « Invitation envoyée » ou « Actif ».
    const inv: Record<string, any> = {};
    try {
      const { data: ivs } = await svc.from("team_invitations").select("member_id, email, last_sent_at, accepted_at").eq("club_id", clubId).is("revoked_at", null).order("created_at", { ascending: true });
      for (const i of ivs ?? []) inv[(i as any).member_id] = i;
    } catch (_) { /* table absente : liste comme avant */ }
    return (rows ?? []).map((m: any) => {
      const i = inv[m.id];
      const out: any = { id: m.id, name: m.display_name, role: m.role_label || roleLabel(m.role_in_club) };
      if (i) { out.email = i.email; out.status = i.accepted_at ? "active" : "invited"; out.sentAt = i.last_sent_at; }
      return out;
    });
  }
  // Envoi de l'e-mail d'invitation (modèle « Invite user » de Supabase Auth, SMTP du projet).
  // Si l'adresse a déjà un compte MatSafe confirmé, aucun e-mail n'est envoyé : la personne
  // rejoint directement depuis l'app (Accès gérant › Rejoindre avec une invitation).
  async function sendInvite(email: string, firstName: string, roleLbl: string): Promise<string> {
    const { data: club } = await svc.from("clubs").select("name").eq("id", clubId).maybeSingle();
    let inviter = "";
    if (binding) { const { data: me } = await svc.from("club_members").select("display_name").eq("id", binding.member_id).maybeSingle(); inviter = (me as any)?.display_name || ""; }
    const { error } = await svc.auth.admin.inviteUserByEmail(email, { data: { first_name: firstName, club_name: (club as any)?.name || "", role_label: roleLbl, inviter: inviter } });
    if (error) {
      const m = String((error as any).code || error.message || "").toLowerCase();
      if (m.includes("email_exists") || m.includes("already") || m.includes("registered")) return "existing";
      throw new Error("mail_failed");
    }
    return "sent";
  }
  // Quand un prénom est retiré, on désactive aussi les appareils qui y sont rattachés :
  // un poste lié à un membre supprimé ne doit jamais rester "activé".
  async function deactivateDevices(memberId: string) {
    try { await svc.from("device_bindings").update({ active: false, updated_at: new Date().toISOString() }).eq("member_id", memberId).eq("active", true); } catch (_) { /* best-effort */ }
  }

  const action = b.action || "list";
  if (action === "list") return json({ ok: true, members: await listMembers() });
  if (!canManage) return json({ error: "forbidden" }, 403);

  if (action === "add") {
    const name = String(b.name || "").trim().slice(0, 60);
    if (!name) return json({ error: "name_required" }, 400);
    const label = (String(b.role || "").trim().slice(0, 40)) || "Coach";
    const { error } = await svc.from("club_members").insert({ club_id: clubId, display_name: name, role_label: label, role_in_club: roleEnum(label), active: true });
    if (error) return json({ error: "add_failed", detail: error.message }, 400);
    return json({ ok: true, members: await listMembers() });
  }
  if (action === "invite") {
    // Envoi d'e-mails : réservé à un appareil activé pour ce club (ou admin), même en club ouvert.
    if (!binding && !isAdmin) return json({ error: "activation_required" }, 403);
    const name = String(b.name || "").trim().slice(0, 60);
    const email = String(b.email || "").trim().toLowerCase().slice(0, 160);
    if (!name) return json({ error: "name_required" }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "email_invalid" }, 400);
    const label = (String(b.role || "").trim().slice(0, 40)) || "Coach";
    // Déjà invité dans ce club (et toujours dans l'équipe) ?
    const { data: dup } = await svc.from("team_invitations").select("id, member_id").eq("club_id", clubId).ilike("email", email).is("revoked_at", null).limit(1);
    if (dup && dup.length) { const { data: still } = await svc.from("club_members").select("id").eq("id", (dup[0] as any).member_id).eq("active", true).maybeSingle(); if (still) return json({ error: "already_invited" }, 409); }
    const { data: mem, error: mErr } = await svc.from("club_members").insert({ club_id: clubId, display_name: name, role_label: label, role_in_club: roleEnum(label), active: true }).select("id").single();
    if (mErr || !mem) return json({ error: "add_failed", detail: mErr?.message }, 400);
    const { data: iv, error: iErr } = await svc.from("team_invitations").insert({ club_id: clubId, member_id: (mem as any).id, email, invited_by: binding?.member_id ?? null }).select("id").single();
    if (iErr || !iv) return json({ error: "invite_failed", detail: iErr?.message }, 400);
    let mail = "sent";
    try { mail = await sendInvite(email, name, label); } catch (_) { mail = "failed"; }
    if (mail === "sent") await svc.from("team_invitations").update({ last_sent_at: new Date().toISOString(), send_count: 1 }).eq("id", (iv as any).id);
    return json({ ok: true, mail, members: await listMembers() });
  }
  if (action === "resend") {
    // Envoi d'e-mails : réservé à un appareil activé pour ce club (ou admin), même en club ouvert.
    if (!binding && !isAdmin) return json({ error: "activation_required" }, 403);
    if (!b.id) return json({ error: "id_required" }, 400);
    const { data: iv } = await svc.from("team_invitations").select("id, email, send_count, last_sent_at, accepted_at").eq("club_id", clubId).eq("member_id", b.id).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!iv) return json({ error: "no_invitation" }, 404);
    if ((iv as any).accepted_at) return json({ error: "already_joined" }, 409);
    // Anti-abus : un renvoi par minute au plus, 10 envois au total.
    const last = (iv as any).last_sent_at ? Date.parse((iv as any).last_sent_at) : 0;
    if (Date.now() - last < 60_000) return json({ error: "too_soon" }, 429);
    if (((iv as any).send_count ?? 0) >= 10) return json({ error: "too_many_sends" }, 429);
    const { data: m } = await svc.from("club_members").select("display_name, role_label, role_in_club").eq("id", b.id).eq("club_id", clubId).eq("active", true).maybeSingle();
    if (!m) return json({ error: "invalid_member" }, 400);
    let mail = "sent";
    try { mail = await sendInvite((iv as any).email, (m as any).display_name || "", (m as any).role_label || roleLabel((m as any).role_in_club)); } catch (_) { mail = "failed"; }
    if (mail === "sent") await svc.from("team_invitations").update({ last_sent_at: new Date().toISOString(), send_count: ((iv as any).send_count ?? 0) + 1 }).eq("id", (iv as any).id);
    return json({ ok: true, mail, members: await listMembers() });
  }
  if (action === "update") {
    if (!b.id) return json({ error: "id_required" }, 400);
    const patch: any = { updated_at: new Date().toISOString() };
    if (b.name != null) patch.display_name = String(b.name).trim().slice(0, 60);
    if (b.role != null) { patch.role_label = String(b.role).trim().slice(0, 40); patch.role_in_club = roleEnum(patch.role_label); }
    const { error } = await svc.from("club_members").update(patch).eq("id", b.id).eq("club_id", clubId);
    if (error) return json({ error: "update_failed", detail: error.message }, 400);
    return json({ ok: true, members: await listMembers() });
  }
  if (action === "remove") {
    if (!b.id) return json({ error: "id_required" }, 400);
    const { error } = await svc.from("club_members").update({ active: false, updated_at: new Date().toISOString() }).eq("id", b.id).eq("club_id", clubId);
    if (error) return json({ error: "remove_failed", detail: error.message }, 400);
    await deactivateDevices(b.id);
    try { await svc.from("team_invitations").update({ revoked_at: new Date().toISOString() }).eq("member_id", b.id).is("revoked_at", null); } catch (_) { /* best-effort */ }
    return json({ ok: true, members: await listMembers() });
  }
  return json({ error: "unknown_action" }, 400);
});

