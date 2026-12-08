-- Correctif : shop_record_refund
-- Appliqué le 08/12/2026 (migration « shop_v1_fix_record_refund »).
-- Stripe envoie souvent 2 notifications pour UN même remboursement
-- (refund.created puis refund.updated). La 2e ne doit rien changer :
--  * si ce remboursement (re_…) est déjà enregistré → on s'arrête ;
--  * un signalement « à traiter » n'est jamais effacé par une notification.
-- Seules les lignes marquées « NOUVEAU » changent par rapport à la version en base.

create or replace function public.shop_record_refund(p_event_id text, p_payment_intent text,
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
  if not found then                                                       -- NOUVEAU
    update public.shop_stripe_events set processed_at = now() where event_id = p_event_id;  -- NOUVEAU
    return 'deja_enregistre';                                             -- NOUVEAU
  end if;                                                                 -- NOUVEAU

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
           needs_attention = needs_attention or (v_o.status in ('expediee', 'livree')),   -- NOUVEAU (« or »)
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

revoke all on function public.shop_record_refund(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.shop_record_refund(text, text, text, integer) to service_role;
