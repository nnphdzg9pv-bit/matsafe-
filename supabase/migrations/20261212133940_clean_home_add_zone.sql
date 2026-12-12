-- Ajoute la zone du dernier nettoyage à get_club_clean_home (additif, read-only).
-- Rétro-compatible : lastValidated gagne un champ 'zone' (nom de la zone, table zones),
-- les consommateurs existants (page club publique) ignorent les champs inconnus.
CREATE OR REPLACE FUNCTION public.get_club_clean_home(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_club_id uuid;
  v_now timestamp := now() at time zone 'Europe/Paris';
  v_last jsonb;
  v_today jsonb;
begin
  select id into v_club_id from public.clubs
   where lower(public_slug)=lower(trim(p_slug)) and active limit 1;
  if v_club_id is null then return null; end if;

  select case when x.validated_at is null then null else jsonb_build_object(
    'date', (x.validated_at at time zone 'Europe/Paris')::date,
    'time', to_char(x.validated_at at time zone 'Europe/Paris','HH24:MI'),
    'by',   x.by,
    'zone', x.zone
  ) end
  into v_last
  from (
    select cv.validated_at,
           coalesce(nullif(cv.cleaned_by_label,''), m.display_name, '') as by,
           coalesce(z.name, '') as zone
    from public.cleaning_validations cv
    left join public.club_members m on m.id = coalesce(cv.cleaned_by_member_id, cv.validated_by_member_id)
    left join public.zones z on z.id = cv.zone_id and z.club_id = cv.club_id
    where cv.club_id = v_club_id and cv.validated_at is not null and cv.state <> 'voided'
    order by cv.validated_at desc
    limit 1
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object(
    'at', to_char(cv.validated_at at time zone 'Europe/Paris','HH24:MI'),
    'by', coalesce(nullif(cv.cleaned_by_label,''), m.display_name, '')
  ) order by cv.validated_at), '[]'::jsonb)
  into v_today
  from public.cleaning_validations cv
  left join public.club_members m on m.id = coalesce(cv.cleaned_by_member_id, cv.validated_by_member_id)
  where cv.club_id = v_club_id and cv.validated_at is not null and cv.state <> 'voided'
    and (cv.validated_at at time zone 'Europe/Paris')::date = v_now::date;

  return jsonb_build_object('lastValidated', v_last, 'today', v_today);
end;
$function$;
