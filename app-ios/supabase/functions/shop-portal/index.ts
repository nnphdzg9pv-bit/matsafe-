// MatSafe Boutique : ouvre le portail de facturation Stripe du club.
//
// Appelée par l'appli MatSafe Club (ou le site) avec la connexion du gérant.
// Permet au gérant de gérer sa livraison automatique : changer d'IBAN,
// mettre en pause ou arrêter l'abonnement, voir ses factures. Tout se passe
// chez Stripe ; MatSafe n'affiche jamais de coordonnées bancaires.
//
// 1. Vérifie qui appelle (compte connecté, non anonyme).
// 2. Vérifie que c'est bien le gérant du club.
// 3. Retrouve le client Stripe du club (abonnement ou compte club).
// 4. Ouvre une session de portail de facturation Stripe et renvoie son adresse.
//
// Aucune clé dans ce fichier : tout est lu dans les secrets Supabase.
//   STRIPE_SECRET_KEY               clé Stripe (restreinte de préférence)
//   SHOP_SUCCESS_URL_APPLI/_SITE    adresse de retour après le portail (réutilisées)
//   SHOP_PORTAL_RETURN_URL_APPLI/_SITE  (optionnel) retour dédié au portail
//   SHOP_ALLOWED_ORIGINS            sites autorisés à appeler depuis un navigateur
// Fournis automatiquement : SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";

// Mode réel / mode test :
//   - la Salle de démo (club des testeurs, dont Apple) reste TOUJOURS en mode test,
//     avec STRIPE_SECRET_KEY (clé de test déjà en place) ;
//   - les autres clubs utilisent STRIPE_LIVE_SECRET_KEY (clé du mode réel) dès que
//     ce secret existe, sinon STRIPE_SECRET_KEY.
const DEMO_CLUB_ID = "dbb78756-06aa-4908-b7fc-0f50bc04cdd2";
const stripeKey = (clubId: string) =>
  (clubId !== DEMO_CLUB_ID && Deno.env.get("STRIPE_LIVE_SECRET_KEY")) || Deno.env.get("STRIPE_SECRET_KEY") || "";
// L'appli iPhone MATSAFE (Capacitor) s'identifie comme capacitor://localhost : autorisée en plus de la liste.
const APP_ORIGINS = ["capacitor://localhost"];
const allowedOrigins = [
  ...env("SHOP_ALLOWED_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean),
  ...APP_ORIGINS,
];

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  if (!origin || !allowedOrigins.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function reply(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors(req) },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { error: "Méthode non autorisée." });

  // 1. Qui appelle ?
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"));
  const { data: auth, error: authErr } = await userClient.auth.getUser(token);
  const user = auth?.user;
  if (authErr || !user || user.is_anonymous) return reply(req, 401, { error: "Connexion requise." });

  let body: { club_id?: string; channel?: string };
  try { body = await req.json(); } catch { return reply(req, 400, { error: "Requête illisible." }); }
  if (!UUID.test(body.club_id ?? "")) return reply(req, 400, { error: "Club invalide." });
  const channel = body.channel === "site" ? "site" : "appli";

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });

  // 2. Seul le gérant du club peut gérer l'abonnement.
  const { data: manager } = await admin
    .from("club_members").select("id")
    .eq("club_id", body.club_id).eq("user_id", user.id)
    .eq("active", true).eq("role_in_club", "club_direction").maybeSingle();
  if (!manager) return reply(req, 403, { error: "Seul le gérant du club peut gérer la livraison automatique." });

  // 3. Client Stripe du club : d'abord un abonnement connu, sinon le compte club.
  const { data: sub } = await admin
    .from("shop_subscriptions").select("stripe_customer_id")
    .eq("club_id", body.club_id).not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { data: acct } = await admin
    .from("shop_club_accounts").select("stripe_customer_id")
    .eq("club_id", body.club_id).maybeSingle();
  const customerId = sub?.stripe_customer_id || acct?.stripe_customer_id || null;
  if (!customerId) return reply(req, 404, { error: "Aucune livraison automatique à gérer pour ce club." });

  // 4. Session de portail de facturation Stripe.
  const suffix = channel === "site" ? "SITE" : "APPLI";
  const returnUrl = env(`SHOP_PORTAL_RETURN_URL_${suffix}`) || env(`SHOP_SUCCESS_URL_${suffix}`);
  const form = new URLSearchParams();
  form.set("customer", customerId);
  form.set("locale", "fr");
  if (returnUrl) form.set("return_url", returnUrl);

  const stripeRes = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeKey(body.club_id ?? "")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
  });
  const session = await stripeRes.json().catch(() => null);
  if (!stripeRes.ok || !session?.url) {
    console.error("stripe billing portal", stripeRes.status, session?.error?.message);
    return reply(req, 502, { error: "La gestion de l'abonnement est momentanément indisponible, réessayez." });
  }
  return reply(req, 200, { url: session.url });
});

