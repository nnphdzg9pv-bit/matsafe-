-- MatSafe Boutique v2 : livraison automatique récurrente -10 % payée par SEPA.
-- N'altère rien du flux « commande unique » existant.

-- 1) Table des abonnements (un abonnement = un produit livré automatiquement)
create table public.shop_subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  club_id               uuid not null references public.clubs(id)          on delete restrict,
  product_id            uuid not null references public.shop_products(id)  on delete restrict,
  placed_by             uuid          references auth.users(id)            on delete set null,
  channel               public.shop_channel not null default 'appli',
  stripe_customer_id    text,
  stripe_subscription_id text not null unique,
  quantity              integer not null check (quantity between 1 and 5),
  interval_count        integer not null check (interval_count in (1,2,3)),
  vat_rate              numeric not null,
  -- prix unitaires remisés (-10 %) figés à la souscription, calculés serveur
  unit_price_ht_cents   integer not null check (unit_price_ht_cents  > 0),
  unit_price_ttc_cents  integer not null check (unit_price_ttc_cents > 0),
  status                text not null default 'en_attente_premier_prelevement',
  last_payment_status   text default 'en_attente' check (last_payment_status in ('en_attente','paye','echoue')),
  current_period_end    timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index shop_subscriptions_club_idx on public.shop_subscriptions(club_id);

create trigger shop_subscriptions_set_updated_at
  before update on public.shop_subscriptions
  for each row execute function public.set_updated_at();

-- 2) Lien commande -> abonnement + idempotence par facture Stripe
alter table public.shop_orders
  add column subscription_id  uuid references public.shop_subscriptions(id) on delete set null,
  add column stripe_invoice_id text;

-- Jamais deux commandes pour la même facture Stripe
create unique index shop_orders_stripe_invoice_uidx
  on public.shop_orders(stripe_invoice_id)
  where stripe_invoice_id is not null;

create index shop_orders_subscription_idx
  on public.shop_orders(subscription_id)
  where subscription_id is not null;

-- 3) RLS : un gérant ne voit QUE les abonnements de son club. Aucune écriture
--    côté client (seule la fonction serveur / service_role écrit).
alter table public.shop_subscriptions enable row level security;

revoke all on public.shop_subscriptions from anon, authenticated;
grant select on public.shop_subscriptions to authenticated;

create policy shop_subscriptions_select_manager
  on public.shop_subscriptions
  for select to authenticated
  using (exists (
    select 1 from public.club_members m
     where m.club_id = shop_subscriptions.club_id
       and m.user_id = (select auth.uid())
       and m.active
       and m.role_in_club = 'club_direction'
  ));

-- 4) RPC appelée par le webhook à CHAQUE prélèvement réussi (invoice.paid).
--    Crée une commande « payee » + décrémente le stock, de façon idempotente
--    sur l'id de facture. Prix lus dans l'abonnement (figés serveur).
create or replace function public.shop_subscription_invoice_paid(
  p_stripe_subscription text,
  p_invoice_id          text,
  p_payment_intent      text,
  p_amount_cents        integer,
  p_period_end          timestamptz
) returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_sub      public.shop_subscriptions;
  v_name     text;
  v_order    uuid;
  v_ht       bigint;
  v_ttc      bigint;
  v_tva      bigint;
  v_no_stock boolean := false;
begin
  if p_invoice_id is null or length(p_invoice_id) = 0 then
    raise exception 'SHOP_BAD_INVOICE';
  end if;

  -- Verrouille l'abonnement : sérialise les livraisons concurrentes de la même facture
  select * into v_sub
    from public.shop_subscriptions
   where stripe_subscription_id = p_stripe_subscription
   for update;
  if not found then raise exception 'SHOP_UNKNOWN_SUBSCRIPTION'; end if;

  -- Idempotence : une facture = au plus une commande
  if exists (select 1 from public.shop_orders where stripe_invoice_id = p_invoice_id) then
    update public.shop_subscriptions
       set last_payment_status = 'paye',
           status = case when status = 'en_attente_premier_prelevement' then 'active' else status end,
           current_period_end = coalesce(p_period_end, current_period_end)
     where id = v_sub.id;
    return 'deja_traite';
  end if;

  select name into v_name from public.shop_products where id = v_sub.product_id;

  v_ht  := v_sub.quantity::bigint * v_sub.unit_price_ht_cents;
  v_ttc := v_sub.quantity::bigint * v_sub.unit_price_ttc_cents;
  v_tva := v_ttc - v_ht;

  insert into public.shop_orders(
      club_id, placed_by, channel, status,
      total_ht_cents, total_tva_cents, shipping_ttc_cents, total_ttc_cents,
      delivery_snapshot, paid_at, stripe_payment_intent_id,
      subscription_id, stripe_invoice_id)
  values (
      v_sub.club_id, v_sub.placed_by, v_sub.channel, 'payee',
      v_ht, v_tva, 0, v_ttc,
      (select to_jsonb(a) - 'stripe_customer_id' - 'created_at' - 'updated_at'
         from public.shop_club_accounts a where a.club_id = v_sub.club_id),
      now(), nullif(p_payment_intent, ''),
      v_sub.id, p_invoice_id)
  returning id into v_order;

  insert into public.shop_order_lines(
      order_id, product_id, product_name, quantity,
      unit_price_ht_cents, unit_price_ttc_cents, vat_rate)
  values (
      v_order, v_sub.product_id, coalesce(v_name, 'Bidon MATSAFE'), v_sub.quantity,
      v_sub.unit_price_ht_cents, v_sub.unit_price_ttc_cents, v_sub.vat_rate);

  -- Décrément du stock : pas de réservation préalable (abonnement) -> on_hand uniquement
  begin
    perform private.shop_move(v_sub.product_id, 'vente', -v_sub.quantity, 0,
                              v_order, null, null, 'stripe', 'livraison automatique');
  exception when check_violation then
    v_no_stock := true;
  end;

  if coalesce(p_amount_cents, 0) > 0 then
    insert into public.shop_payments(order_id, kind, amount_cents, stripe_object_id, status)
    values (v_order, 'paiement', p_amount_cents,
            coalesce(nullif(p_payment_intent, ''), p_invoice_id), 'reussi')
    on conflict (stripe_object_id) do nothing;
  end if;

  if v_no_stock or p_amount_cents is distinct from v_ttc::integer then
    update public.shop_orders
       set needs_attention = true,
           admin_note = concat_ws(E'\n',
             case when v_no_stock then 'Abonnement payé mais stock insuffisant : à réapprovisionner' end,
             case when p_amount_cents is distinct from v_ttc::integer
                  then 'Montant prélevé différent du total calculé : à vérifier' end)
     where id = v_order;
  end if;

  update public.shop_subscriptions
     set last_payment_status = 'paye',
         status = case when status = 'en_attente_premier_prelevement' then 'active' else status end,
         current_period_end = coalesce(p_period_end, current_period_end),
         stripe_customer_id = coalesce(stripe_customer_id,
             (select stripe_customer_id from public.shop_club_accounts a where a.club_id = v_sub.club_id))
   where id = v_sub.id;

  return case when v_no_stock then 'payee_sans_stock' else 'ok' end;
end $function$;

-- Fonction serveur uniquement : EXECUTE révoqué à public, anon ET authenticated
-- (Supabase accorde EXECUTE à anon/authenticated séparément de public).
revoke all on function public.shop_subscription_invoice_paid(text, text, text, integer, timestamptz) from public;
revoke execute on function public.shop_subscription_invoice_paid(text, text, text, integer, timestamptz) from anon, authenticated;
grant execute on function public.shop_subscription_invoice_paid(text, text, text, integer, timestamptz) to service_role;
