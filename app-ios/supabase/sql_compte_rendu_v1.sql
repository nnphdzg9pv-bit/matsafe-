-- Compte rendu mensuel : ajoute « reported » (points signalés par les adhérents dans le mois).
create or replace function public.get_public_month(p_slug text, p_month date default null)
returns jsonb
language plpgsql stable security definer set search_path to 'pg_catalog','public' as $$
declare
  v_club uuid; v_from date; v_to date; v_pfrom date; v_pto date;
  c record; p record; v_zones int; v_fixed int; v_reported int;
begin
  select id into v_club from public.clubs where lower(public_slug) = lower(trim(p_slug)) and active limit 1;
  if v_club is null then return null; end if;
  v_from  := date_trunc('month', coalesce(p_month, ((now() at time zone 'Europe/Paris')::date - interval '1 month')::date))::date;
  v_to    := (v_from + interval '1 month - 1 day')::date;
  v_pfrom := (v_from - interval '1 month')::date;
  v_pto   := (v_from - 1);
  select * into c from public.month_cleaning_stats(v_club, v_from, v_to);
  select * into p from public.month_cleaning_stats(v_club, v_pfrom, v_pto);
  select count(*) into v_zones from (
    select distinct z.id, (o.performed_at at time zone 'Europe/Paris')::date
      from public.operations o join public.zones z on z.id = o.zone_id
     where o.club_id = v_club and (o.performed_at at time zone 'Europe/Paris')::date between v_from and v_to
    union
    select distinct z.id, (cv.validated_at at time zone 'Europe/Paris')::date
      from public.cleaning_validations cv join public.zones z on z.id = cv.zone_id
     where cv.club_id = v_club and cv.validated_at is not null and cv.state <> 'voided' and z.zone_type <> 'tatami'
       and (cv.validated_at at time zone 'Europe/Paris')::date between v_from and v_to) t;
  select count(*) into v_fixed from public.member_returns
   where club_id = v_club and status = 'resolu'
     and (coalesce(resolved_at, updated_at) at time zone 'Europe/Paris')::date between v_from and v_to;
  select count(*) into v_reported from public.member_returns
   where club_id = v_club and (created_at at time zone 'Europe/Paris')::date between v_from and v_to;
  return jsonb_build_object('month', v_from,
    'planned', c.planned, 'done', c.done,
    'prevPlanned', p.planned, 'prevDone', p.done,
    'zones', v_zones, 'fixed', v_fixed, 'reported', v_reported);
end $$;
grant execute on function public.get_public_month(text, date) to anon, authenticated;
