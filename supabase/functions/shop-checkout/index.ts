// MatSafe Boutique : ouvre le paiement Stripe pour un panier.
//
// Appelée par l'appli MatSafe Club et par la page boutique de matsafe.fr,
// avec la connexion du gérant (jeton Supabase dans l'en-tête Authorization).
//
// 1. Vérifie qui appelle (compte connecté, non anonyme).
// 2. Crée la commande et bloque le stock dans la base (shop_create_order) :
//    la base refuse si le gérant n'a pas le droit ou si le stock ne suffit pas.
// 3. Ouvre une page de paiement Stripe avec les prix LUS DANS LA BASE.
// 4. Renvoie l'adresse de cette page.
//
// Aucune clé dans ce fichier : tout est lu dans les secrets Supabase.
//   STRIPE_SECRET_KEY            clé Stripe (restreinte de préférence)
//   SHOP_SUCCESS_URL_APPLI       retour après paiement, appli
//   SHOP_CANCEL_URL_APPLI        retour si abandon, appli
//   SHOP_SUCCESS_URL_SITE        retour après paiement, site
//   SHOP_CANCEL_URL_SITE         retour si abandon, site
//   SHOP_ALLOWED_ORIGINS         sites autorisés à appeler depuis un navigateur (séparés par des virgules)
//   SHOP_STRIPE_INVOICES         "1" pour que Stripe émette une facture (option payante chez Stripe)
// Fournis automatiquement par Supabase : SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
// L'appli iPhone MATSAFE (Capacitor) s'identifie toujours comme capacitor://localhost : autorisée en plus de la liste.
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

// Messages affichés au gérant, sans jamais révéler le chiffre du stock.
const ERRORS: Record<string, [number, string]> = {
  SHOP_NOT_ALLOWED: [403, "Seul le gérant du club peut commander."],
  SHOP_CLUB_INACTIVE: [403, "Ce club n'est pas actif."],
  SHOP_BAD_CART: [400, "Le panier n'est pas valide."],
  SHOP_MAX_PER_ORDER: [400, "La quantité dépasse le maximum autorisé par commande."],
  SHOP_OUT_OF_STOCK: [409, "Quantité non disponible pour le moment."],
};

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

  // Lecture du panier envoyé (seulement des identifiants et des quantités, jamais de prix)
  let body: { club_id?: string; channel?: string; lines?: { product_id?: string; quantity?: number }[] };
  try { body = await req.json(); } catch { return reply(req, 400, { error: "Requête illisible." }); }
  const channel = body.channel === "site" ? "site" : body.channel === "appli" ? "appli" : null;
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!channel || !UUID.test(body.club_id ?? "") || lines.length < 1 || lines.length > 20 ||
      lines.some((l) => !UUID.test(l.product_id ?? "") || !Number.isInteger(l.quantity) || (l.quantity ?? 0) < 1 || (l.quantity ?? 0) > 1000)) {
    return reply(req, 400, { error: ERRORS.SHOP_BAD_CART[1] });
  }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });

  // 2. Commande + blocage du stock (la base décide)
  const { data: created, error: createErr } = await admin.rpc("shop_create_order", {
    p_user: user.id,
    p_club: body.club_id,
    p_channel: channel,
    p_lines: lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
  });
  if (createErr) {
    const code = Object.keys(ERRORS).find((k) => createErr.message?.includes(k));
    if (code) return reply(req, ERRORS[code][0], { error: ERRORS[code][1], code });
    console.error("shop_create_order", createErr);
    return reply(req, 500, { error: "Commande impossible pour le moment, réessayez." });
  }
  const orderId: string = created.order_id;
  const orderNumber: string = created.order_number;

  // Lignes et prix tels qu'enregistrés dans la base
  const { data: orderLines, error: linesErr } = await admin
    .from("shop_order_lines")
    .select("product_name, quantity, unit_price_ttc_cents")
    .eq("order_id", orderId)
    .order("product_name");
  if (linesErr || !orderLines?.length) {
    await admin.rpc("shop_release", { p_order: orderId, p_new_status: "annulee", p_actor_label: "automatique" });
    console.error("lecture lignes", linesErr);
    return reply(req, 500, { error: "Commande impossible pour le moment, réessayez." });
  }

  // 3. Page de paiement Stripe
  const suffix = channel === "site" ? "SITE" : "APPLI";
  const successUrl = env(`SHOP_SUCCESS_URL_${suffix}`);
  const cancelUrl = env(`SHOP_CANCEL_URL_${suffix}`);
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("locale", "fr");
  form.set("client_reference_id", orderId);
  form.set("metadata[order_id]", orderId);
  form.set("metadata[order_number]", orderNumber);
  form.set("payment_intent_data[metadata][order_id]", orderId);
  form.set("payment_intent_data[metadata][order_number]", orderNumber);
  // Stripe (API 2026-09-30) : payment_method_types n'existe plus pour Checkout.
  form.set("allowed_payment_method_types[0]", "card"); // carte, Apple Pay et Google Pay
  // 31 minutes : minimum Stripe 30 min ; la réservation dans la base dure 35 min.
  form.set("expires_at", String(Math.floor(Date.now() / 1000) + 31 * 60));
  form.set("success_url", `${successUrl}${successUrl.includes("?") ? "&" : "?"}commande=${encodeURIComponent(orderNumber)}`);
  form.set("cancel_url", `${cancelUrl}${cancelUrl.includes("?") ? "&" : "?"}commande=${encodeURIComponent(orderNumber)}`);
  if (user.email) form.set("customer_email", user.email);
  if (env("SHOP_STRIPE_INVOICES") === "1") form.set("invoice_creation[enabled]", "true");
  orderLines.forEach((l, i) => {
    form.set(`line_items[${i}][quantity]`, String(l.quantity));
    form.set(`line_items[${i}][price_data][currency]`, "eur");
    form.set(`line_items[${i}][price_data][unit_amount]`, String(l.unit_price_ttc_cents));
    form.set(`line_items[${i}][price_data][product_data][name]`, l.product_name);
  });

  const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `checkout-${orderId}`,
    },
    body: form,
  });
  const session = await stripeRes.json().catch(() => null);
  if (!stripeRes.ok || !session?.id || !session?.url) {
    // Stripe indisponible : on rend tout de suite le stock bloqué
    await admin.rpc("shop_release", { p_order: orderId, p_new_status: "annulee", p_actor_label: "automatique" });
    console.error("stripe checkout", stripeRes.status, session?.error?.message);
    return reply(req, 502, { error: "Le paiement est momentanément indisponible, réessayez." });
  }

  const { error: attachErr } = await admin.rpc("shop_attach_checkout", { p_order: orderId, p_session_id: session.id });
  if (attachErr) {
    // Sans ce lien, le paiement ne pourrait pas être reconnu : on ferme la page Stripe et on rend le stock.
    console.error("shop_attach_checkout", attachErr);
    await fetch(`https://api.stripe.com/v1/checkout/sessions/${session.id}/expire`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}` },
    }).catch(() => {});
    await admin.rpc("shop_release", { p_order: orderId, p_new_status: "annulee", p_actor_label: "automatique" });
    return reply(req, 500, { error: "Commande impossible pour le moment, réessayez." });
  }

  // 4. Adresse de la page de paiement
  return reply(req, 200, { url: session.url, order_number: orderNumber });
});
