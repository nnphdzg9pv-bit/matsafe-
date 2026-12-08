-- =====================================================================
-- MatSafe Boutique & Stock : migration V1
-- Appliquée le 08/12/2026 (migration « shop_v1_boutique_stock », sections 1 à 18).
-- Projet : « Matsafe Club app » (enhyrejspgjywnqgmoth)
--
-- Principes :
--  * On AJOUTE seulement des tables nouvelles, toutes préfixées « shop_ ».
--    On ne modifie aucune table existante (clubs, club_members, cleaning_validations…).
--  * Les clubs ne lisent ni n'écrivent jamais directement dans ces tables.
--    Ils passent par 2 fonctions de lecture (catalogue, mes commandes).
--    Toutes les écritures passent par des fonctions réservées au serveur
--    (Edge Functions Stripe) et au CRM.
--  * Le stock ne peut pas devenir négatif : la règle est écrite dans la table.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Listes de valeurs
-- ---------------------------------------------------------------------
create type public.shop_order_status as enum (
  'en_attente_paiement',  -- panier validé, stock réservé, paiement Stripe en cours
  'payee',                -- payée : stock décrémenté
  'preparee',
  'expediee',
  'livree',
  'annulee',              -- annulée (avant ou après paiement)
  'remboursee',
  'expiree'               -- paiement jamais terminé : réservation rendue
);

create type public.shop_movement_kind as enum (
  'reception',    -- palette reçue du fournisseur (+)
  'reservation',  -- stock bloqué pendant le paiement (le physique ne bouge pas)
  'liberation',   -- réservation rendue (paiement abandonné ou annulé)
  'vente',        -- commande payée (-)
  'annulation',   -- commande payée annulée ou remboursée avant expédition (+)
  'retour',       -- bidons revenus physiquement après expédition (+)
  'ajustement'    -- correction d'inventaire, commentaire obligatoire (+/-)
);

create type public.shop_purchase_status as enum ('commandee', 'recue', 'annulee');
create type public.shop_channel        as enum ('appli', 'site');

-- ---------------------------------------------------------------------
-- 2. Catalogue
-- ---------------------------------------------------------------------
create table public.shop_products (
  id                   uuid primary key default gen_random_uuid(),
  sku                  text not null unique check (char_length(sku) <= 40),
  name                 text not null check (char_length(name) <= 120),
  description          text check (description is null or char_length(description) <= 2000),
  unit_label           text not null default 'bidon 5 L',
  image_url            text,
  unit_price_ht_cents  integer not null check (unit_price_ht_cents > 0),
  vat_rate             numeric(4,2) not null default 20.00 check (vat_rate >= 0 and vat_rate < 100),
  max_per_order        integer check (max_per_order > 0),
  -- Réapprovisionnement (utilisé par les alertes en V2)
  supplier_name        text,
  pallet_size          integer check (pallet_size > 0),                          -- ex. 126
  supplier_lead_days   integer not null default 14 check (supplier_lead_days >= 0),
  prep_days            integer not null default 2  check (prep_days >= 0),       -- préparation + envoi
  reorder_threshold    integer not null default 0  check (reorder_threshold >= 0),
  active               boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. Stock : UN compteur par produit
-- ---------------------------------------------------------------------
create table public.shop_stock (
  product_id  uuid primary key references public.shop_products(id) on delete restrict,
  on_hand     integer not null default 0,   -- bidons physiquement chez MatSafe
  reserved    integer not null default 0,   -- bidons bloqués par des paiements en cours
  updated_at  timestamptz not null default now(),
  -- LES 3 GARDE-FOUS : la base refuse toute opération qui les violerait.
  constraint shop_stock_on_hand_positive check (on_hand >= 0),
  constraint shop_stock_reserved_positive check (reserved >= 0),
  constraint shop_stock_reserved_covered check (reserved <= on_hand)  -- = « disponible » jamais négatif
);

-- ---------------------------------------------------------------------
-- 4. Infos de facturation / livraison des clubs (sans toucher à « clubs »)
-- ---------------------------------------------------------------------
create table public.shop_club_accounts (
  club_id              uuid primary key references public.clubs(id) on delete restrict,
  legal_name           text,          -- raison sociale / nom de l'association
  siret                text,
  vat_number           text,
  billing_email        text,
  delivery_name        text,
  delivery_address     text,
  delivery_postal_code text,
  delivery_city        text,
  delivery_phone       text,
  stripe_customer_id   text unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Achats fournisseur (palettes)
-- ---------------------------------------------------------------------
create table public.shop_purchases (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references public.shop_products(id) on delete restrict,
  quantity            integer not null check (quantity > 0),                 -- ex. 126
  unit_cost_ht_cents  integer check (unit_cost_ht_cents >= 0),
  supplier_name       text,
  supplier_ref        text,
  status              public.shop_purchase_status not null default 'commandee',
  ordered_at          date not null default current_date,
  expected_at         date,
  received_at         timestamptz,
  note                text,
  created_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. Commandes des clubs
-- ---------------------------------------------------------------------
create sequence public.shop_order_number_seq;

create table public.shop_orders (
  id                          uuid primary key default gen_random_uuid(),
  order_number                text not null unique default
    ('MS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.shop_order_number_seq')::text, 5, '0')),
  club_id                     uuid not null references public.clubs(id) on delete restrict,
  placed_by                   uuid references auth.users(id) on delete set null,
  channel                     public.shop_channel not null,
  status                      public.shop_order_status not null default 'en_attente_paiement',
  total_ht_cents              integer not null default 0 check (total_ht_cents >= 0),
  total_tva_cents             integer not null default 0 check (total_tva_cents >= 0),
  shipping_ttc_cents          integer not null default 0 check (shipping_ttc_cents >= 0),
  total_ttc_cents             integer not null default 0 check (total_ttc_cents >= 0),
  delivery_snapshot           jsonb,        -- adresse figée au moment de la commande
  reservation_expires_at      timestamptz,
  stripe_checkout_session_id  text unique,
  stripe_payment_intent_id    text unique,
  paid_at                     timestamptz,
  shipped_at                  timestamptz,
  delivered_at                timestamptz,
  cancelled_at                timestamptz,
  refunded_at                 timestamptz,
  needs_attention             boolean not null default false,  -- à traiter dans le CRM
  admin_note                  text,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);
create index shop_orders_club_idx   on public.shop_orders(club_id, created_at desc);
create index shop_orders_status_idx on public.shop_orders(status);

create table public.shop_order_lines (
  id                   uuid primary key default gen_random_uuid(),
  order_id             uuid not null references public.shop_orders(id) on delete restrict,
  product_id           uuid not null references public.shop_products(id) on delete restrict,
  product_name         text not null,                         -- figé au moment de la commande
  quantity             integer not null check (quantity > 0),
  unit_price_ht_cents  integer not null check (unit_price_ht_cents > 0),
  unit_price_ttc_cents integer not null check (unit_price_ttc_cents > 0),
  vat_rate             numeric(4,2) not null,
  unique (order_id, product_id)
);
create index shop_order_lines_product_idx on public.shop_order_lines(product_id);

-- ---------------------------------------------------------------------
-- 7. Paiements et remboursements (miroir de Stripe)
-- ---------------------------------------------------------------------
create table public.shop_payments (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.shop_orders(id) on delete restrict,
  kind              text not null check (kind in ('paiement', 'remboursement')),
  amount_cents      integer not null check (amount_cents > 0),
  currency          text not null default 'eur',
  stripe_object_id  text not null unique,          -- pi_… ou re_… : jamais deux fois le même
  status            text not null,
  created_at        timestamptz not null default now()
);
create index shop_payments_order_idx on public.shop_payments(order_id);

-- Journal des notifications Stripe : une notification n'est traitée qu'UNE fois.
create table public.shop_stripe_events (
  event_id      text primary key,                  -- evt_… fourni par Stripe
  event_type    text not null,
  order_id      uuid references public.shop_orders(id) on delete restrict,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz
);

-- ---------------------------------------------------------------------
-- 8. Journal des mouvements de stock (on écrit, on n'efface jamais)
-- ---------------------------------------------------------------------
create table public.shop_stock_movements (
  id               uuid primary key default gen_random_uuid(),
  product_id       uuid not null references public.shop_products(id) on delete restrict,
  kind             public.shop_movement_kind not null,
  on_hand_change   integer not null default 0,
  reserved_change  integer not null default 0,
  on_hand_after    integer not null,
  reserved_after   integer not null,
  order_id         uuid references public.shop_orders(id) on delete restrict,
  purchase_id      uuid references public.shop_purchases(id) on delete restrict,
  actor_id         uuid references auth.users(id) on delete set null,
  actor_label      text not null,                  -- 'stripe', 'crm', 'gerant', 'automatique'
  note             text,
  created_at       timestamptz not null default now(),
  check (on_hand_change <> 0 or reserved_change <> 0),
  check (kind <> 'ajustement' or coalesce(char_length(note), 0) > 0)
);
create index shop_mvt_product_idx  on public.shop_stock_movements(product_id, created_at desc);
create index shop_mvt_order_idx    on public.shop_stock_movements(order_id);
create index shop_mvt_purchase_idx on public.shop_stock_movements(purchase_id);

-- ANTI DOUBLE DÉCOMPTE : pour une commande et un produit, il ne peut exister
-- qu'une seule réservation, une seule libération, une seule vente, une seule annulation.
create unique index shop_mvt_once_per_order
  on public.shop_stock_movements(order_id, product_id, kind)
  where order_id is not null and kind in ('reservation', 'liberation', 'vente', 'annulation');
-- Une palette ne peut être « reçue » qu'une fois.
create unique index shop_mvt_once_per_purchase
  on public.shop_stock_movements(purchase_id)
  where kind = 'reception';

-- ---------------------------------------------------------------------
-- 9. Automatismes simples
-- ---------------------------------------------------------------------
-- Journal non modifiable
create function private.shop_forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Le journal des mouvements de stock ne se modifie pas et ne se supprime pas';
end $$;
create trigger shop_mvt_append_only before update or delete on public.shop_stock_movements
  for each row execute function private.shop_forbid_change();

-- Chaque nouveau produit reçoit sa ligne de stock (à 0)
create function private.shop_product_init_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shop_stock(product_id) values (new.id);
  return new;
end $$;
create trigger shop_products_init_stock after insert on public.shop_products
  for each row execute function private.shop_product_init_stock();

-- Dates de mise à jour (fonction existante réutilisée)
create trigger shop_products_updated_at      before update on public.shop_products      for each row execute function public.set_updated_at();
create trigger shop_club_accounts_updated_at before update on public.shop_club_accounts for each row execute function public.set_updated_at();
create trigger shop_purchases_updated_at     before update on public.shop_purchases     for each row execute function public.set_updated_at();
create trigger shop_orders_updated_at        before update on public.shop_orders        for each row execute function public.set_updated_at();

-- Historique « qui a changé quoi » (fonction existante audit_trigger → table audit_log)
create trigger shop_products_audit      after insert or update or delete on public.shop_products      for each row execute function public.audit_trigger();
create trigger shop_club_accounts_audit after insert or update or delete on public.shop_club_accounts for each row execute function public.audit_trigger();
create trigger shop_purchases_audit     after insert or update or delete on public.shop_purchases     for each row execute function public.audit_trigger();
create trigger shop_orders_audit        after insert or update or delete on public.shop_orders        for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- 10. LE SEUL ENDROIT où le stock change : private.shop_move
--     (modifie le compteur ET écrit la ligne de journal, dans la même opération)
-- ---------------------------------------------------------------------
create function private.shop_move(
  p_product     uuid,
  p_kind        public.shop_movement_kind,
  p_on_hand     integer,
  p_reserved    integer,
  p_order       uuid default null,
  p_purchase    uuid default null,
  p_actor       uuid default null,
  p_actor_label text default 'automatique',
  p_note        text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_on integer; v_res integer;
begin
  -- L'UPDATE verrouille la ligne du produit : une 2e opération simultanée attend
  -- son tour, puis repart des chiffres à jour. Si le résultat viole une règle
  -- (stock < 0, réservé > stock), la base refuse et TOUT est annulé.
  update public.shop_stock
     set on_hand = on_hand + p_on_hand,
         reserved = reserved + p_reserved,
         updated_at = now()
   where product_id = p_product
  returning on_hand, reserved into v_on, v_res;
  if not found then raise exception 'SHOP_NO_STOCK_ROW %', p_product; end if;

  insert into public.shop_stock_movements(product_id, kind, on_hand_change, reserved_change,
         on_hand_after, reserved_after, order_id, purchase_id, actor_id, actor_label, note)
  values (p_product, p_kind, p_on_hand, p_reserved, v_on, v_res,
          p_order, p_purchase, p_actor, p_actor_label, p_note);
end $$;

-- ---------------------------------------------------------------------
-- 11. Créer une commande + réserver le stock (appelée par l'Edge Function
--     « shop-checkout », avec l'identité du gérant vérifiée par sa connexion)
-- ---------------------------------------------------------------------
create function public.shop_create_order(p_user uuid, p_club uuid, p_channel public.shop_channel, p_lines jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_number text; v_line record;
  v_ht bigint := 0; v_ttc bigint := 0; v_ttc_unit integer;
begin
  -- Le demandeur est gérant actif de ce club
  if not exists (select 1 from public.club_members m
                  where m.club_id = p_club and m.user_id = p_user and m.active
                    and m.role_in_club = 'club_direction') then
    raise exception 'SHOP_NOT_ALLOWED';
  end if;
  if not exists (select 1 from public.clubs c where c.id = p_club and c.active) then
    raise exception 'SHOP_CLUB_INACTIVE';
  end if;
  -- Panier valide : 1 à 20 lignes, produits actifs, quantités > 0
  if jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) not between 1 and 20
     or exists (select 1 from jsonb_array_elements(p_lines) l
                  left join public.shop_products p on p.id = (l->>'product_id')::uuid and p.active
                 where p.id is null or coalesce((l->>'quantity')::int, 0) <= 0) then
    raise exception 'SHOP_BAD_CART';
  end if;

  insert into public.shop_orders(club_id, placed_by, channel, reservation_expires_at, delivery_snapshot)
  values (p_club, p_user, p_channel, now() + interval '35 minutes',
          (select to_jsonb(a) - 'stripe_customer_id' - 'created_at' - 'updated_at'
             from public.shop_club_accounts a where a.club_id = p_club))
  returning id, order_number into v_order, v_number;

  -- Toujours le même ordre (par produit) : deux commandes ne peuvent pas se bloquer mutuellement
  for v_line in
    select p.id as product_id, p.name, p.unit_price_ht_cents, p.vat_rate, p.max_per_order,
           sum((l->>'quantity')::int)::int as qty
      from jsonb_array_elements(p_lines) l
      join public.shop_products p on p.id = (l->>'product_id')::uuid
     group by p.id
     order by p.id
  loop
    if v_line.max_per_order is not null and v_line.qty > v_line.max_per_order then
      raise exception 'SHOP_MAX_PER_ORDER:%', v_line.product_id;
    end if;
    -- Réservation : refusée par la base s'il n'en reste pas assez (règle « réservé ≤ stock »)
    begin
      perform private.shop_move(v_line.product_id, 'reservation', 0, v_line.qty,
                                v_order, null, p_user, 'gerant', null);
    exception when check_violation then
      raise exception 'SHOP_OUT_OF_STOCK:%', v_line.product_id;
    end;
    -- Prix toujours lus dans la base, jamais envoyés par l'appli ou le site
    v_ttc_unit := round(v_line.unit_price_ht_cents * (1 + v_line.vat_rate / 100))::int;
    insert into public.shop_order_lines(order_id, product_id, product_name, quantity,
                                        unit_price_ht_cents, unit_price_ttc_cents, vat_rate)
    values (v_order, v_line.product_id, v_line.name, v_line.qty,
            v_line.unit_price_ht_cents, v_ttc_unit, v_line.vat_rate);
    v_ht  := v_ht  + v_line.qty * v_line.unit_price_ht_cents;
    v_ttc := v_ttc + v_line.qty * v_ttc_unit;
  end loop;

  update public.shop_orders
     set total_ht_cents = v_ht, total_tva_cents = v_ttc - v_ht,
         total_ttc_cents = v_ttc + shipping_ttc_cents
   where id = v_order;

  return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'total_ttc_cents', v_ttc);
end $$;

-- Rattacher la session de paiement Stripe à la commande
create function public.shop_attach_checkout(p_order uuid, p_session_id text)
returns void
language sql security definer set search_path = '' as $$
  update public.shop_orders set stripe_checkout_session_id = p_session_id
   where id = p_order and status = 'en_attente_paiement' and stripe_checkout_session_id is null;
$$;

-- ---------------------------------------------------------------------
-- 12. Paiement confirmé par Stripe → stock décrémenté (une seule fois)
-- ---------------------------------------------------------------------
create function public.shop_mark_paid(p_event_id text, p_order uuid, p_session_id text,
                                      p_payment_intent text, p_amount_cents integer)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_o public.shop_orders; v_l record; v_no_stock boolean := false;
begin
  -- Verrou n°1 : notification Stripe déjà vue → on s'arrête
  insert into public.shop_stripe_events(event_id, event_type, order_id)
  values (p_event_id, 'checkout.session.completed', p_order)
  on conflict (event_id) do nothing;
  if not found then return 'deja_traite'; end if;

  -- Verrou n°2 : la commande est verrouillée et son statut vérifié
  select * into v_o from public.shop_orders where id = p_order for update;
  if not found then raise exception 'SHOP_UNKNOWN_ORDER'; end if;
  if v_o.stripe_checkout_session_id is distinct from p_session_id then
    raise exception 'SHOP_SESSION_MISMATCH';
  end if;
  if v_o.status not in ('en_attente_paiement', 'expiree', 'annulee') or v_o.paid_at is not null then
    return 'deja_payee';
  end if;

  begin
    for v_l in select product_id, quantity from public.shop_order_lines
                where order_id = p_order order by product_id loop
      if v_o.status = 'en_attente_paiement' then
        -- cas normal : la réservation devient une vente
        perform private.shop_move(v_l.product_id, 'vente', -v_l.quantity, -v_l.quantity,
                                  p_order, null, null, 'stripe', null);
      else
        -- cas rare : paiement arrivé après la fin de la réservation → on reprend sur le disponible
        perform private.shop_move(v_l.product_id, 'vente', -v_l.quantity, 0,
                                  p_order, null, null, 'stripe', 'paiement reçu après expiration');
      end if;
    end loop;
  exception when check_violation then
    v_no_stock := true;   -- plus assez de stock : rien n'est décompté, la commande est signalée
  end;

  update public.shop_orders
     set status = 'payee', paid_at = now(), stripe_payment_intent_id = p_payment_intent,
         needs_attention = v_no_stock or p_amount_cents <> v_o.total_ttc_cents,
         admin_note = concat_ws(E'\n', admin_note,
           case when v_no_stock then 'Payée mais stock insuffisant : à servir ou rembourser' end,
           case when p_amount_cents <> v_o.total_ttc_cents then 'Montant payé différent du total : à vérifier' end)
   where id = p_order;

  insert into public.shop_payments(order_id, kind, amount_cents, stripe_object_id, status)
  values (p_order, 'paiement', p_amount_cents, p_payment_intent, 'reussi')
  on conflict (stripe_object_id) do nothing;

  update public.shop_stripe_events set processed_at = now() where event_id = p_event_id;
  return case when v_no_stock then 'payee_sans_stock' else 'ok' end;
end $$;

-- ---------------------------------------------------------------------
-- 13. Paiement abandonné / commande non payée annulée → réservation rendue
-- ---------------------------------------------------------------------
create function public.shop_release(p_order uuid, p_new_status public.shop_order_status,
                                    p_actor uuid default null, p_actor_label text default 'automatique',
                                    p_event_id text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_o public.shop_orders; v_l record;
begin
  if p_new_status not in ('expiree', 'annulee') then raise exception 'SHOP_BAD_STATUS'; end if;
  if p_event_id is not null then
    insert into public.shop_stripe_events(event_id, event_type, order_id)
    values (p_event_id, 'checkout.session.expired', p_order) on conflict (event_id) do nothing;
    if not found then return 'deja_traite'; end if;
  end if;

  select * into v_o from public.shop_orders where id = p_order for update;
  if not found or v_o.status <> 'en_attente_paiement' then return 'rien_a_faire'; end if;

  for v_l in select product_id, quantity from public.shop_order_lines
              where order_id = p_order order by product_id loop
    perform private.shop_move(v_l.product_id, 'liberation', 0, -v_l.quantity,
                              p_order, null, p_actor, p_actor_label, null);
  end loop;

  update public.shop_orders
     set status = p_new_status,
         cancelled_at = case when p_new_status = 'annulee' then now() end
   where id = p_order;
  if p_event_id is not null then
    update public.shop_stripe_events set processed_at = now() where event_id = p_event_id;
  end if;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------
-- 14. Annuler une commande PAYÉE pas encore expédiée (depuis le CRM)
--     → remise en stock. Le remboursement se fait ensuite dans Stripe.
-- ---------------------------------------------------------------------
create function public.shop_cancel_paid(p_order uuid, p_note text, p_actor uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_o public.shop_orders; v_l record;
begin
  select * into v_o from public.shop_orders where id = p_order for update;
  if not found or v_o.status not in ('payee', 'preparee') then return 'impossible'; end if;
  for v_l in select product_id, quantity from public.shop_order_lines
              where order_id = p_order order by product_id loop
    perform private.shop_move(v_l.product_id, 'annulation', v_l.quantity, 0,
                              p_order, null, p_actor, 'crm', p_note);
  end loop;
  update public.shop_orders
     set status = 'annulee', cancelled_at = now(), needs_attention = true,
         admin_note = concat_ws(E'\n', admin_note, 'Annulée : rembourser dans Stripe. ' || coalesce(p_note, ''))
   where id = p_order;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------
-- 15. Remboursement signalé par Stripe
--     Avant expédition + remboursement total → remise en stock automatique.
--     Après expédition ou remboursement partiel → signalé dans le CRM
--     (les bidons doivent revenir physiquement : voir shop_return_goods).
-- ---------------------------------------------------------------------
create function public.shop_record_refund(p_event_id text, p_payment_intent text,
                                          p_refund_id text, p_amount_cents integer)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_o public.shop_orders; v_l record; v_refunded bigint;
begin
  select * into v_o from public.shop_orders where stripe_payment_intent_id = p_payment_intent for update;
  if not found then raise exception 'SHOP_UNKNOWN_PAYMENT'; end if;

  insert into public.shop_stripe_events(event_id, event_type, order_id)
  values (p_event_id, 'refund', v_o.id) on conflict (event_id) do nothing;
  if not found then return 'deja_traite'; end if;

  insert into public.shop_payments(order_id, kind, amount_cents, stripe_object_id, status)
  values (v_o.id, 'remboursement', p_amount_cents, p_refund_id, 'reussi')
  on conflict (stripe_object_id) do nothing;

  select coalesce(sum(amount_cents), 0) into v_refunded
    from public.shop_payments where order_id = v_o.id and kind = 'remboursement';

  if v_refunded >= v_o.total_ttc_cents and v_o.status in ('payee', 'preparee') then
    for v_l in select product_id, quantity from public.shop_order_lines
                where order_id = v_o.id order by product_id loop
      perform private.shop_move(v_l.product_id, 'annulation', v_l.quantity, 0,
                                v_o.id, null, null, 'stripe', 'remboursement total avant expédition');
    end loop;
    update public.shop_orders set status = 'remboursee', refunded_at = now() where id = v_o.id;
  elsif v_refunded >= v_o.total_ttc_cents then
    update public.shop_orders
       set status = 'remboursee', refunded_at = now(),
           needs_attention = (v_o.status in ('expediee', 'livree')),
           admin_note = case when v_o.status in ('expediee', 'livree')
                          then concat_ws(E'\n', admin_note, 'Remboursée après expédition : remettre en stock si les bidons reviennent')
                          else admin_note end
     where id = v_o.id;
  else
    update public.shop_orders
       set needs_attention = true,
           admin_note = concat_ws(E'\n', admin_note, 'Remboursement partiel : choisir ce qui revient en stock')
     where id = v_o.id;
  end if;

  update public.shop_stripe_events set processed_at = now() where event_id = p_event_id;
  return 'ok';
end $$;

-- Bidons revenus physiquement (CRM) : jamais plus que la quantité vendue
create function public.shop_return_goods(p_order uuid, p_product uuid, p_qty integer,
                                         p_note text, p_actor uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_sold integer; v_back integer;
begin
  if p_qty <= 0 then raise exception 'SHOP_BAD_QTY'; end if;
  perform 1 from public.shop_orders where id = p_order for update;
  select quantity into v_sold from public.shop_order_lines where order_id = p_order and product_id = p_product;
  select coalesce(sum(on_hand_change), 0) into v_back from public.shop_stock_movements
   where order_id = p_order and product_id = p_product and kind in ('retour', 'annulation');
  if v_sold is null or v_back + p_qty > v_sold then raise exception 'SHOP_RETURN_TOO_MANY'; end if;
  perform private.shop_move(p_product, 'retour', p_qty, 0, p_order, null, p_actor, 'crm', p_note);
  return 'ok';
end $$;

-- ---------------------------------------------------------------------
-- 16. Actions stock du CRM
-- ---------------------------------------------------------------------
-- Palette reçue → stock +quantité (une seule fois par palette)
create function public.shop_receive_purchase(p_purchase uuid, p_actor uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_p public.shop_purchases;
begin
  select * into v_p from public.shop_purchases where id = p_purchase for update;
  if not found or v_p.status <> 'commandee' then return 'impossible'; end if;
  perform private.shop_move(v_p.product_id, 'reception', v_p.quantity, 0,
                            null, p_purchase, p_actor, 'crm', null);
  update public.shop_purchases set status = 'recue', received_at = now() where id = p_purchase;
  return 'ok';
end $$;

-- Correction d'inventaire (casse, comptage…) : commentaire obligatoire
create function public.shop_adjust_stock(p_product uuid, p_delta integer, p_note text, p_actor uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_delta = 0 or coalesce(char_length(trim(p_note)), 0) = 0 then raise exception 'SHOP_BAD_ADJUSTMENT'; end if;
  perform private.shop_move(p_product, 'ajustement', p_delta, 0, null, null, p_actor, 'crm', p_note);
  return 'ok';
end $$;

-- Suivi d'expédition : payée → préparée → expédiée → livrée (jamais en arrière)
create function public.shop_set_fulfilment(p_order uuid, p_status public.shop_order_status)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_cur public.shop_order_status;
begin
  select status into v_cur from public.shop_orders where id = p_order for update;
  if not ((v_cur = 'payee'    and p_status in ('preparee', 'expediee'))
       or (v_cur = 'preparee' and p_status = 'expediee')
       or (v_cur = 'expediee' and p_status = 'livree')) then
    return 'impossible';
  end if;
  update public.shop_orders
     set status = p_status,
         shipped_at   = case when p_status = 'expediee' then now() else shipped_at end,
         delivered_at = case when p_status = 'livree'   then now() else delivered_at end
   where id = p_order;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------
-- 17. Ce que voient les gérants (appli + matsafe.fr) : 2 lectures seulement
-- ---------------------------------------------------------------------
-- Catalogue : prix + « Disponible » ou « Épuisé, de retour dans environ N jours ».
-- Pas de précommande : un produit épuisé ne peut pas être commandé.
-- Le chiffre du stock n'est jamais renvoyé.
create function public.shop_catalog()
returns table (product_id uuid, name text, description text, unit_label text, image_url text,
               unit_price_ht_cents integer, vat_rate numeric, unit_price_ttc_cents integer,
               max_per_order integer, disponibilite text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.description, p.unit_label, p.image_url,
         p.unit_price_ht_cents, p.vat_rate,
         round(p.unit_price_ht_cents * (1 + p.vat_rate / 100))::int,
         p.max_per_order,
         case when s.on_hand - s.reserved > 0 then 'Disponible'
              else 'Épuisé, de retour dans environ ' || (greatest(0, coalesce(
                     (select min(pu.expected_at) - current_date from public.shop_purchases pu
                       where pu.product_id = p.id and pu.status = 'commandee'
                         and pu.expected_at >= current_date),
                     p.supplier_lead_days)) + p.prep_days) || ' jours'
         end
    from public.shop_products p
    join public.shop_stock s on s.product_id = p.id
   where p.active
     and exists (select 1 from public.club_members m
                  where m.user_id = (select auth.uid()) and m.active
                    and m.role_in_club = 'club_direction')
   order by p.name;
$$;

-- Mes commandes (gérant du club uniquement), sans les paniers abandonnés
create function public.shop_my_orders(p_club uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'order_number', o.order_number, 'status', o.status, 'created_at', o.created_at,
           'paid_at', o.paid_at, 'shipped_at', o.shipped_at, 'total_ttc_cents', o.total_ttc_cents,
           'lines', (select jsonb_agg(jsonb_build_object('name', l.product_name, 'quantity', l.quantity,
                                                         'unit_price_ttc_cents', l.unit_price_ttc_cents))
                       from public.shop_order_lines l where l.order_id = o.id))
         order by o.created_at desc), '[]'::jsonb)
    from public.shop_orders o
   where o.club_id = p_club
     and o.status <> 'expiree'
     and private.has_club_role(p_club, 'club_direction');
$$;

-- ---------------------------------------------------------------------
-- 18. Droits d'accès
-- ---------------------------------------------------------------------
-- Tables : aucun accès direct pour les visiteurs et les comptes connectés.
alter table public.shop_products        enable row level security;
alter table public.shop_stock           enable row level security;
alter table public.shop_club_accounts   enable row level security;
alter table public.shop_purchases       enable row level security;
alter table public.shop_orders          enable row level security;
alter table public.shop_order_lines     enable row level security;
alter table public.shop_payments        enable row level security;
alter table public.shop_stripe_events   enable row level security;
alter table public.shop_stock_movements enable row level security;

revoke all on public.shop_products, public.shop_stock, public.shop_club_accounts,
              public.shop_purchases, public.shop_orders, public.shop_order_lines,
              public.shop_payments, public.shop_stripe_events, public.shop_stock_movements
  from anon, authenticated;
revoke all on sequence public.shop_order_number_seq from anon, authenticated;

-- Lecture réservée aux administrateurs MatSafe (table platform_admins existante),
-- pour une future page d'administration avec connexion.
grant select on public.shop_products, public.shop_stock, public.shop_club_accounts,
                public.shop_purchases, public.shop_orders, public.shop_order_lines,
                public.shop_payments, public.shop_stock_movements
  to authenticated;
create policy shop_products_admin_read  on public.shop_products        for select to authenticated using (private.is_platform_admin());
create policy shop_stock_admin_read     on public.shop_stock           for select to authenticated using (private.is_platform_admin());
create policy shop_accounts_admin_read  on public.shop_club_accounts   for select to authenticated using (private.is_platform_admin());
create policy shop_purchases_admin_read on public.shop_purchases       for select to authenticated using (private.is_platform_admin());
create policy shop_orders_admin_read    on public.shop_orders          for select to authenticated using (private.is_platform_admin());
create policy shop_lines_admin_read     on public.shop_order_lines     for select to authenticated using (private.is_platform_admin());
create policy shop_payments_admin_read  on public.shop_payments        for select to authenticated using (private.is_platform_admin());
create policy shop_mvt_admin_read       on public.shop_stock_movements for select to authenticated using (private.is_platform_admin());

-- Fonctions d'écriture : uniquement le serveur (Edge Functions) — le CRM passe par le connecteur Supabase.
revoke all on function private.shop_move(uuid, public.shop_movement_kind, integer, integer, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function private.shop_forbid_change()      from public, anon, authenticated;
revoke all on function private.shop_product_init_stock() from public, anon, authenticated;
revoke all on function public.shop_create_order(uuid, uuid, public.shop_channel, jsonb)                from public, anon, authenticated;
revoke all on function public.shop_attach_checkout(uuid, text)                                         from public, anon, authenticated;
revoke all on function public.shop_mark_paid(text, uuid, text, text, integer)                          from public, anon, authenticated;
revoke all on function public.shop_release(uuid, public.shop_order_status, uuid, text, text)           from public, anon, authenticated;
revoke all on function public.shop_cancel_paid(uuid, text, uuid)                                       from public, anon, authenticated;
revoke all on function public.shop_record_refund(text, text, text, integer)                            from public, anon, authenticated;
revoke all on function public.shop_return_goods(uuid, uuid, integer, text, uuid)                       from public, anon, authenticated;
revoke all on function public.shop_receive_purchase(uuid, uuid)                                        from public, anon, authenticated;
revoke all on function public.shop_adjust_stock(uuid, integer, text, uuid)                             from public, anon, authenticated;
revoke all on function public.shop_set_fulfilment(uuid, public.shop_order_status)                      from public, anon, authenticated;
grant execute on function public.shop_create_order(uuid, uuid, public.shop_channel, jsonb)      to service_role;
grant execute on function public.shop_attach_checkout(uuid, text)                               to service_role;
grant execute on function public.shop_mark_paid(text, uuid, text, text, integer)                to service_role;
grant execute on function public.shop_release(uuid, public.shop_order_status, uuid, text, text) to service_role;
grant execute on function public.shop_record_refund(text, text, text, integer)                  to service_role;

-- Lectures gérants : comptes connectés seulement (jamais les visiteurs anonymes)
revoke all on function public.shop_catalog()        from public, anon;
revoke all on function public.shop_my_orders(uuid)  from public, anon;
grant execute on function public.shop_catalog()       to authenticated;
grant execute on function public.shop_my_orders(uuid) to authenticated;

commit;

-- =====================================================================
-- 19. Filet de sécurité (à part) : rendre toutes les 10 minutes les
--     réservations dont le paiement n'a jamais abouti (si Stripe n'a pas
--     pu nous prévenir). Nécessite d'activer l'extension pg_cron (déjà
--     disponible sur le projet, pas encore activée).
-- =====================================================================
-- create extension if not exists pg_cron with schema pg_catalog;
-- select cron.schedule(
--   'shop-liberer-reservations-expirees',
--   '*/10 * * * *',
--   $$ select public.shop_release(o.id, 'expiree', null, 'automatique')
--        from public.shop_orders o
--       where o.status = 'en_attente_paiement'
--         and o.reservation_expires_at < now() $$
-- );
