-- MatSafe — « Le bilan du mois » côté adhérent v1.
-- 1) Chiffres publics d'un mois pour un club (mêmes règles que get_public_hygiene, rien de nominatif).
-- 2) Le 1er de chaque mois à 10 h (Paris), une notification « Le bilan de <mois> est disponible ».

create or replace function public.month_cleaning_stats(p_club uuid, p_from date, p_to date)
returns table(planned int, done int)
language sql stable security definer set search_path to 'pg_catalog','public' as $$
  with now_p as (select now() at time zone 'Europe/Paris' as n),
  courses as (
    select d::date as cd, s.id, s.start_time, s.zone_id
      from generate_series(p_from, p_to, interval '1 day') d
      join public.club_schedule_slots s
        on s.club_id = p_club and s.active and s.day_of_week = extract(isodow from d)::int - 1
     where (d::date + s.start_time) <= (select n from now_p)
       and not exists (select 1 from public.club_schedule_cancellations x
                        where x.schedule_slot_id = s.id and x.cancellation_date = d::date)
  )
  select count(*)::int,
         count(*) filter (where exists (
           select 1 from public.cleaning_validations cv
            where cv.club_id = p_club and cv.validated_at is not null and cv.state <> 'voided'
              and (cv.validated_at at time zone 'Europe/Paris')::date = courses.cd
              and (cv.course_ref = courses.id::text or (
                   left(cv.course_time, 5) = to_char(courses.start_time, 'HH24:MI')
                   and (cv.zone_id = courses.zone_id or cv.zone_id is null)))))::int
    from courses;
$$;
revoke all on function public.month_cleaning_stats(uuid, date, date) from public, anon, authenticated;

create or replace function public.get_public_month(p_slug text, p_month date default null)
returns jsonb
language plpgsql stable security definer set search_path to 'pg_catalog','public' as $$
declare
  v_club uuid; v_from date; v_to date; v_pfrom date; v_pto date;
  c record; p record; v_zones int; v_fixed int;
begin
  select id into v_club from public.clubs where lower(public_slug) = lower(trim(p_slug)) and active limit 1;
  if v_club is null then return null; end if;
  -- Par défaut : le mois précédent (le bilan d'un mois terminé).
  v_from  := date_trunc('month', coalesce(p_month, ((now() at time zone 'Europe/Paris')::date - interval '1 month')::date))::date;
  v_to    := (v_from + interval '1 month - 1 day')::date;
  v_pfrom := (v_from - interval '1 month')::date;
  v_pto   := (v_from - 1);
  select * into c from public.month_cleaning_stats(v_club, v_from, v_to);
  select * into p from public.month_cleaning_stats(v_club, v_pfrom, v_pto);
  -- Entretiens de zones (vestiaires, sanitaires, matériel…) : un par zone et par jour.
  select count(*) into v_zones from (
    select distinct z.id, (o.performed_at at time zone 'Europe/Paris')::date
      from public.operations o join public.zones z on z.id = o.zone_id
     where o.club_id = v_club and (o.performed_at at time zone 'Europe/Paris')::date between v_from and v_to
    union
    select distinct z.id, (cv.validated_at at time zone 'Europe/Paris')::date
      from public.cleaning_validations cv join public.zones z on z.id = cv.zone_id
     where cv.club_id = v_club and cv.validated_at is not null and cv.state <> 'voided' and z.zone_type <> 'tatami'
       and (cv.validated_at at time zone 'Europe/Paris')::date between v_from and v_to) t;
  -- Points signalés par les adhérents et réglés par le club ce mois-ci (nombre seulement).
  select count(*) into v_fixed from public.member_returns
   where club_id = v_club and status = 'resolu'
     and (coalesce(resolved_at, updated_at) at time zone 'Europe/Paris')::date between v_from and v_to;
  return jsonb_build_object('month', v_from,
    'planned', c.planned, 'done', c.done,
    'prevPlanned', p.planned, 'prevDone', p.done,
    'zones', v_zones, 'fixed', v_fixed);
end $$;
grant execute on function public.get_public_month(text, date) to anon, authenticated;

-- Notification mensuelle : un envoi par club qui a des adhérents inscrits aux notifications.
create or replace function public.push_monthly() returns void
language plpgsql security definer set search_path to 'pg_catalog','public' as $$
declare r record;
begin
  for r in select distinct c.id from public.clubs c join public.push_devices d on d.club_slug = c.public_slug
            where c.active and d.role = 'adherent' loop
    perform public.push_ping(jsonb_build_object('kind','monthly','id',r.id));
  end loop;
end $$;
revoke all on function public.push_monthly() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('matsafe-bilan-mensuel', '0 9 1 * *', $$select public.push_monthly()$$);  -- 9 h UTC = 10 h à Paris l'hiver
