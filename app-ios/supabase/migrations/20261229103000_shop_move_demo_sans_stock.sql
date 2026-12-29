-- Salle de démo : les commandes test ne touchent pas au vrai stock
create or replace function private.shop_move(p_product uuid, p_kind shop_movement_kind, p_on_hand integer, p_reserved integer, p_order uuid default null, p_purchase uuid default null, p_actor uuid default null, p_actor_label text default 'automatique', p_note text default null)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_on integer; v_res integer;
begin
  if p_order is not null and exists (select 1 from public.shop_orders
       where id = p_order and club_id = 'dbb78756-06aa-4908-b7fc-0f50bc04cdd2') then
    return;
  end if;
  update public.shop_stock set on_hand = on_hand + p_on_hand, reserved = reserved + p_reserved, updated_at = now()
   where product_id = p_product returning on_hand, reserved into v_on, v_res;
  if not found then raise exception 'SHOP_NO_STOCK_ROW %', p_product; end if;
  insert into public.shop_stock_movements(product_id, kind, on_hand_change, reserved_change,
         on_hand_after, reserved_after, order_id, purchase_id, actor_id, actor_label, note)
  values (p_product, p_kind, p_on_hand, p_reserved, v_on, v_res, p_order, p_purchase, p_actor, p_actor_label, p_note);
end $function$;
