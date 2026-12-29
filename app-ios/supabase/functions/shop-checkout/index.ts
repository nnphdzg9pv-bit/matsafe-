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
// Deux modes :
//   - commande unique : paiement carte (comportement d'origine, inchangé) ;
//   - livraison automatique : abonnement Stripe -10 % payé par prélèvement SEPA
//     (corps { subscription: { product_id, quantity, interval_count } }).
//
// Aucune clé dans ce fichier : tout est lu dans les secrets Supabase.
//   STRIPE_SECRET_KEY            clé Stripe du mode test (Salle de démo, et tous les clubs tant que la clé réelle manque)
//   STRIPE_LIVE_SECRET_KEY       clé Stripe du mode réel, pour tous les clubs sauf la Salle de démo
//   SHOP_SUCCESS_URL_APPLI       retour après paiement, appli
//   SHOP_CANCEL_URL_APPLI        retour si abandon, appli
//   SHOP_SUCCESS_URL_SITE        retour après paiement, site
//   SHOP_CANCEL_URL_SITE         retour si abandon, site
//   SHOP_ALLOWED_ORIGINS         sites autorisés à appeler depuis un navigateur (séparés par des virgules)
//   SHOP_STRIPE_INVOICES         "1" pour que Stripe émette une facture (option payante chez Stripe)
// Fournis automatiquement par Supabase : SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.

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

// ---------------------------------------------------------------------------
// Livraison automatique récurrente à -10 %, payée par prélèvement SEPA.
//
// Ouvre un paiement Stripe en mode « abonnement ». La remise et le prix sont
// TOUJOURS calculés ici depuis la base (jamais envoyés par l'app). Aucune
// commande n'est créée maintenant : c'est le webhook qui créera une commande
// « payée » à chaque prélèvement réussi (invoice.paid). On met seulement de
// côté, dans les métadonnées Stripe, tout ce dont le webhook aura besoin.
// ---------------------------------------------------------------------------
async function startSubscription(
  req: Request,
  admin: ReturnType<typeof createClient>,
  user: { id: string; email?: string | null },
  clubId: string,
  channel: "appli" | "site",
  sub: { product_id?: string; quantity?: number; interval_count?: number },
) {
  const quantity = sub.quantity ?? 0;
  const intervalCount = sub.interval_count ?? 0;
  // Bornes imposées côté serveur : quantité 1 à 5, récurrence 1 / 2 / 3 mois.
  if (!UUID.test(clubId) || !UUID.test(sub.product_id ?? "") ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 5 ||
      !Number.isInteger(intervalCount) || ![1, 2, 3].includes(intervalCount)) {
    return reply(req, 400, { error: "Demande de livraison automatique invalide." });
  }

  // Seul le gérant du club peut souscrire (contrôle serveur).
  const { data: manager } = await admin
    .from("club_members").select("id")
    .eq("club_id", clubId).eq("user_id", user.id)
    .eq("active", true).eq("role_in_club", "club_direction").maybeSingle();
  if (!manager) return reply(req, 403, { error: ERRORS.SHOP_NOT_ALLOWED[1], code: "SHOP_NOT_ALLOWED" });

  const { data: club } = await admin.from("clubs").select("active").eq("id", clubId).maybeSingle();
  if (!club?.active) return reply(req, 403, { error: ERRORS.SHOP_CLUB_INACTIVE[1], code: "SHOP_CLUB_INACTIVE" });

  // Prix LU DANS LA BASE ; remise -10 % appliquée sur le HT, puis TVA.
  const { data: product } = await admin
    .from("shop_products")
    .select("id, name, unit_price_ht_cents, vat_rate, max_per_order, active, visible_club_id")
    .eq("id", sub.product_id).maybeSingle();
  if (!product || !product.active || (product.visible_club_id && product.visible_club_id !== clubId)) {
    return reply(req, 400, { error: "Produit indisponible." });
  }
  if (product.max_per_order && quantity > product.max_per_order) {
    return reply(req, 400, { error: ERRORS.SHOP_MAX_PER_ORDER[1], code: "SHOP_MAX_PER_ORDER" });
  }

  const vat = Number(product.vat_rate);
  const unitHt = Math.round(product.unit_price_ht_cents * 0.9); // -10 % sur le HT
  const unitTtc = Math.round(unitHt * (1 + vat / 100));          // TTC prélevé par bidon
  if (!(unitTtc > 0)) return reply(req, 400, { error: "Produit indisponible." });

  // Réutilise le client Stripe du club s'il existe déjà (évite les doublons).
  const { data: acct } = await admin
    .from("shop_club_accounts").select("stripe_customer_id").eq("club_id", clubId).maybeSingle();
  const { data: knownSub } = await admin
    .from("shop_subscriptions").select("stripe_customer_id")
    .eq("club_id", clubId).not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const customerId = acct?.stripe_customer_id || knownSub?.stripe_customer_id || null;

  const suffix = channel === "site" ? "SITE" : "APPLI";
  const successUrl = env(`SHOP_SUCCESS_URL_${suffix}`);
  const cancelUrl = env(`SHOP_CANCEL_URL_${suffix}`);

  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("locale", "fr");
  form.set("client_reference_id", clubId);
  // Prélèvement SEPA uniquement pour la livraison automatique.
  form.set("allowed_payment_method_types[0]", "sepa_debit");
  form.set("line_items[0][quantity]", String(quantity));
  form.set("line_items[0][price_data][currency]", "eur");
  form.set("line_items[0][price_data][unit_amount]", String(unitTtc));
  form.set("line_items[0][price_data][recurring][interval]", "month");
  form.set("line_items[0][price_data][recurring][interval_count]", String(intervalCount));
  form.set("line_items[0][price_data][product_data][name]", `${product.name} — livraison automatique (-10 %)`);
  // Tout ce dont le webhook a besoin pour enregistrer l'abonnement et facturer.
  const meta: Record<string, string> = {
    kind: "abonnement",
    club_id: clubId,
    product_id: product.id,
    placed_by: user.id,
    channel,
    quantity: String(quantity),
    interval_count: String(intervalCount),
    vat_rate: String(vat),
    unit_ht_cents: String(unitHt),
    unit_ttc_cents: String(unitTtc),
  };
  for (const [k, v] of Object.entries(meta)) {
    form.set(`metadata[${k}]`, v);
    form.set(`subscription_data[metadata][${k}]`, v);
  }
  if (customerId) form.set("customer", customerId);
  else if (user.email) form.set("customer_email", user.email);
  form.set("success_url", `${successUrl}${successUrl.includes("?") ? "&" : "?"}abonnement=1`);
  form.set("cancel_url", `${cancelUrl}${cancelUrl.includes("?") ? "&" : "?"}abonnement=0`);

  const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeKey(clubId)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
  });
  const session = await stripeRes.json().catch(() => null);
  if (!stripeRes.ok || !session?.url) {
    console.error("stripe subscription checkout", stripeRes.status, session?.error?.message);
    return reply(req, 502, { error: "Le paiement est momentanément indisponible, réessayez." });
  }
  return reply(req, 200, { url: session.url, mode: "subscription" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { error: "Méthode non autorisée." });

  // 1. Qui appelle ?
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"));
  const { data: auth, error: authErr } = await userClient.auth.getUser(token);
  const user = auth?.user;
  if (authErr || !user || user.is_anonymous) return reply(req, 401, { error: "Connexion requise." });

  // Lecture du corps : identifiants et quantités seulement, jamais de prix.
  let body: {
    club_id?: string;
    channel?: string;
    lines?: { product_id?: string; quantity?: number }[];
    subscription?: { product_id?: string; quantity?: number; interval_count?: number };
  };
  try { body = await req.json(); } catch { return reply(req, 400, { error: "Requête illisible." }); }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });

  // Livraison automatique récurrente (-10 %) payée par prélèvement SEPA.
  if (body.subscription && typeof body.subscription === "object") {
    const subChannel = body.channel === "site" ? "site" : "appli";
    return await startSubscription(req, admin, user, body.club_id ?? "", subChannel, body.subscription);
  }

  // Commande unique (paiement carte) : comportement inchangé.
  const channel = body.channel === "site" ? "site" : body.channel === "appli" ? "appli" : null;
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!channel || !UUID.test(body.club_id ?? "") || lines.length < 1 || lines.length > 20 ||
      lines.some((l) => !UUID.test(l.product_id ?? "") || !Number.isInteger(l.quantity) || (l.quantity ?? 0) < 1 || (l.quantity ?? 0) > 1000)) {
    return reply(req, 400, { error: ERRORS.SHOP_BAD_CART[1] });
  }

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
      Authorization: `Bearer ${stripeKey(body.club_id ?? "")}`,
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
      headers: { Authorization: `Bearer ${stripeKey(body.club_id ?? "")}` },
    }).catch(() => {});
    await admin.rpc("shop_release", { p_order: orderId, p_new_status: "annulee", p_actor_label: "automatique" });
    return reply(req, 500, { error: "Commande impossible pour le moment, réessayez." });
  }

  // 4. Adresse de la page de paiement
  return reply(req, 200, { url: session.url, order_number: orderNumber });
});

