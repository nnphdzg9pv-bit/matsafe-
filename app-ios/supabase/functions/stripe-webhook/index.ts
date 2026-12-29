// MatSafe Boutique : reçoit les notifications de Stripe.
//
// Stripe appelle cette adresse quand un paiement réussit, quand une page de
// paiement expire, ou quand un remboursement est fait. Cette fonction :
// 1. vérifie que la notification vient bien de Stripe (signature) ;
// 2. transmet à la base, qui décrémente / rend le stock une seule fois,
//    même si Stripe envoie la même notification plusieurs fois.
//
// Déployée SANS vérification de connexion Supabase (Stripe n'a pas de compte
// MatSafe) : la sécurité repose sur la signature Stripe.
//
// Secrets Supabase :
//   STRIPE_WEBHOOK_SECRET       « secret de signature » du webhook en mode réel (whsec_…)
//   STRIPE_TEST_WEBHOOK_SECRET  « secret de signature » du webhook en mode test (Salle de démo)
// Fournis automatiquement : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
//
// Notifications à cocher dans Stripe :
//   Commande unique : checkout.session.completed,
//     checkout.session.async_payment_succeeded, checkout.session.expired,
//     refund.created, refund.updated
//   Livraison automatique (abonnement SEPA) : invoice.paid,
//     invoice.payment_failed, customer.subscription.updated,
//     customer.subscription.deleted
//     (checkout.session.completed sert aussi à enregistrer l'abonnement).

import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const TOLERANCE_SECONDS = 300;

const enc = new TextEncoder();

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Signature Stripe : en-tête « Stripe-Signature: t=…,v1=… »,
// HMAC-SHA256 de « t.corps_brut » avec le secret de signature.
async function verifyStripeSignature(rawBody: string, header: string, secret: string) {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const v1s = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !v1s.length || !secret) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCE_SECONDS) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${rawBody}`)));
  return v1s.some((v) => sameText(v, expected));
}

const ok = (msg = "ok") => new Response(msg, { status: 200 });
const retry = () => new Response("Erreur, à réessayer", { status: 500 });

// Enregistre l'abonnement quand la page de paiement est validée (mandat SEPA
// accepté). AUCUNE commande n'est créée ici : le prélèvement SEPA est différé,
// la commande « payée » sera créée au premier invoice.paid. Statut initial :
// « en attente du premier prélèvement ». Idempotent (abonnement Stripe unique).
async function recordSubscription(
  admin: ReturnType<typeof createClient>,
  eventId: string,
  obj: Record<string, any>,
) {
  const m = obj.metadata ?? {};
  const subId = typeof obj.subscription === "string" ? obj.subscription : obj.subscription?.id;
  const custId = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
  if (!subId || m.kind !== "abonnement" || !m.club_id || !m.product_id) return ok("ignoré");

  const quantity = parseInt(m.quantity ?? "", 10);
  const intervalCount = parseInt(m.interval_count ?? "", 10);
  const unitHt = parseInt(m.unit_ht_cents ?? "", 10);
  const unitTtc = parseInt(m.unit_ttc_cents ?? "", 10);
  const vat = Number(m.vat_rate);
  if (![1, 2, 3].includes(intervalCount) || !(quantity >= 1 && quantity <= 5) ||
      !(unitTtc > 0) || !(unitHt > 0) || !Number.isFinite(vat)) {
    console.warn("abonnement : métadonnées invalides", eventId, m);
    return ok("ignoré");
  }

  const { error } = await admin.from("shop_subscriptions").upsert({
    club_id: m.club_id,
    product_id: m.product_id,
    placed_by: m.placed_by || null,
    channel: m.channel === "site" ? "site" : "appli",
    stripe_customer_id: custId ?? null,
    stripe_subscription_id: subId,
    quantity,
    interval_count: intervalCount,
    vat_rate: vat,
    unit_price_ht_cents: unitHt,
    unit_price_ttc_cents: unitTtc,
    status: "en_attente_premier_prelevement",
    last_payment_status: "en_attente",
  }, { onConflict: "stripe_subscription_id", ignoreDuplicates: true });
  if (error) { console.error("enregistrement abonnement", eventId, error); return retry(); }

  // Mémorise le client Stripe au niveau du club pour le portail de facturation,
  // sans jamais écraser un identifiant déjà en place.
  if (custId) {
    await admin.from("shop_club_accounts").update({ stripe_customer_id: custId })
      .eq("club_id", m.club_id).is("stripe_customer_id", null);
  }
  return ok("abonnement enregistré");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });

  const rawBody = await req.text();
  const sigHeader = req.headers.get("Stripe-Signature") ?? "";
  const secret = env("STRIPE_WEBHOOK_SECRET").trim();
  // Deux webhooks possibles : mode réel (STRIPE_WEBHOOK_SECRET) et mode test de la
  // Salle de démo (STRIPE_TEST_WEBHOOK_SECRET). La notification doit être signée par l'un des deux.
  const testSecret = env("STRIPE_TEST_WEBHOOK_SECRET").trim();
  const valid = (await verifyStripeSignature(rawBody, sigHeader, secret)) ||
    (testSecret.length > 0 && await verifyStripeSignature(rawBody, sigHeader, testSecret));
  if (!valid) {
    // Diagnostic sans jamais écrire le secret : présence, longueur, préfixe, forme de l'en-tête.
    const t = Number(sigHeader.split(",").map((p) => p.trim().split("=")).find(([k]) => k === "t")?.[1] ?? "0");
    console.warn("signature invalide", JSON.stringify({
      secret_present: secret.length > 0,
      secret_len: secret.length,
      secret_prefix_ok: secret.startsWith("whsec_"),
      raw_secret_had_spaces: env("STRIPE_WEBHOOK_SECRET").length !== secret.length,
      header_present: sigHeader.length > 0,
      header_keys: sigHeader.split(",").map((p) => p.trim().split("=")[0]),
      age_seconds: t ? Math.round(Date.now() / 1000 - t) : null,
    }));
    return new Response("Signature invalide", { status: 400 });
  }

  let event: { id: string; type: string; data: { object: Record<string, any> } };
  try { event = JSON.parse(rawBody); } catch { return new Response("Corps illisible", { status: 400 }); }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
  const obj = event.data?.object ?? {};

  // Appelle la base. Erreur technique → 500, Stripe réessaiera plus tard.
  // Erreur « commande inconnue » (paiement qui ne vient pas de la boutique) → 200, on ignore.
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await admin.rpc(fn, args);
    if (error) {
      if (/SHOP_UNKNOWN_(ORDER|PAYMENT)|SHOP_SESSION_MISMATCH/.test(error.message ?? "")) {
        console.warn(fn, event.id, error.message);
        return ok("ignoré");
      }
      console.error(fn, event.id, error);
      return new Response("Erreur, à réessayer", { status: 500 });
    }
    console.log(fn, event.id, data);
    return ok(String(data));
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // Livraison automatique : enregistrer l'abonnement, sans créer de commande.
      if (obj.mode === "subscription") return await recordSubscription(admin, event.id, obj);
      const orderId = obj.metadata?.order_id ?? obj.client_reference_id;
      if (!orderId) return ok("ignoré");
      if (obj.payment_status !== "paid") return ok("paiement pas encore confirmé");
      return call("shop_mark_paid", {
        p_event_id: event.id,
        p_order: orderId,
        p_session_id: obj.id,
        p_payment_intent: typeof obj.payment_intent === "string" ? obj.payment_intent : obj.payment_intent?.id,
        p_amount_cents: obj.amount_total,
      });
    }

    case "checkout.session.expired": {
      const orderId = obj.metadata?.order_id ?? obj.client_reference_id;
      if (!orderId) return ok("ignoré");
      return call("shop_release", {
        p_order: orderId,
        p_new_status: "expiree",
        p_actor_label: "stripe",
        p_event_id: event.id,
      });
    }

    case "refund.created":
    case "refund.updated": {
      if (obj.status !== "succeeded") return ok("remboursement pas encore effectif");
      const pi = typeof obj.payment_intent === "string" ? obj.payment_intent : obj.payment_intent?.id;
      if (!pi) return ok("ignoré");
      return call("shop_record_refund", {
        p_event_id: event.id,
        p_payment_intent: pi,
        p_refund_id: obj.id,
        p_amount_cents: obj.amount,
      });
    }

    // Livraison automatique : un prélèvement SEPA a réussi.
    // À chaque facture payée -> une commande « payée » + décrément du stock.
    // Idempotence garantie dans la base (une facture = une commande au plus).
    case "invoice.paid": {
      const subId = typeof obj.subscription === "string" ? obj.subscription : obj.subscription?.id;
      if (!subId) return ok("ignoré"); // facture hors abonnement
      const kind = obj.subscription_details?.metadata?.kind ?? obj.lines?.data?.[0]?.metadata?.kind;
      if (kind && kind !== "abonnement") return ok("ignoré"); // abonnement non MatSafe
      const pi = typeof obj.payment_intent === "string" ? obj.payment_intent : obj.payment_intent?.id;
      const periodEndUnix = obj.lines?.data?.[0]?.period?.end ?? null;
      return call("shop_subscription_invoice_paid", {
        p_stripe_subscription: subId,
        p_invoice_id: obj.id,
        p_payment_intent: pi ?? null,
        p_amount_cents: obj.amount_paid ?? obj.total ?? obj.amount_due,
        p_period_end: periodEndUnix ? new Date(periodEndUnix * 1000).toISOString() : null,
      });
    }

    // Livraison automatique : un prélèvement SEPA a échoué. Aucune commande.
    case "invoice.payment_failed": {
      const subId = typeof obj.subscription === "string" ? obj.subscription : obj.subscription?.id;
      if (!subId) return ok("ignoré");
      const { error } = await admin.from("shop_subscriptions")
        .update({ last_payment_status: "echoue" })
        .eq("stripe_subscription_id", subId);
      if (error) { console.error("invoice.payment_failed", event.id, error); return retry(); }
      return ok("échec de prélèvement enregistré");
    }

    // Statut de l'abonnement modifié ou résilié côté Stripe (ou via le portail).
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subId = obj.id;
      if (!subId) return ok("ignoré");
      const STATUS: Record<string, string> = {
        active: "active",
        trialing: "active",
        past_due: "paiement_en_retard",
        unpaid: "paiement_en_retard",
        canceled: "annulee",
        incomplete: "en_attente_premier_prelevement",
        incomplete_expired: "annulee",
        paused: "suspendue",
      };
      const mapped = event.type === "customer.subscription.deleted"
        ? "annulee"
        : (STATUS[obj.status] ?? obj.status ?? "active");
      const patch: Record<string, unknown> = { status: mapped };
      const cpe = obj.current_period_end ?? obj.items?.data?.[0]?.current_period_end ?? null;
      if (cpe) patch.current_period_end = new Date(cpe * 1000).toISOString();
      const { error } = await admin.from("shop_subscriptions").update(patch)
        .eq("stripe_subscription_id", subId);
      if (error) { console.error("customer.subscription", event.id, error); return retry(); }
      return ok("abonnement mis à jour");
    }

    default:
      return ok("non utilisé");
  }
});

