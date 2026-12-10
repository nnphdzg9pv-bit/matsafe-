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
//   STRIPE_WEBHOOK_SECRET   « secret de signature » affiché par Stripe (whsec_…)
// Fournis automatiquement : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
//
// Notifications à cocher dans Stripe :
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   checkout.session.expired, refund.created, refund.updated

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

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });

  const rawBody = await req.text();
  const sigHeader = req.headers.get("Stripe-Signature") ?? "";
  const secret = env("STRIPE_WEBHOOK_SECRET").trim();
  const valid = await verifyStripeSignature(rawBody, sigHeader, secret);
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

    default:
      return ok("non utilisé");
  }
});
