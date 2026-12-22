-- MatSafe — retours rattachés au compte de l'adhérent (v1).
-- Le club ne voit jamais ce lien : get_club_returns(_auth) listent leurs champs un par un, user_id n'y est pas.
-- Compte supprimé → user_id passe à null, le retour reste anonyme pour le club.

alter table public.member_returns add column user_id uuid references auth.users(id) on delete set null;
create index member_returns_user_idx on public.member_returns(user_id) where user_id is not null;
alter table public.push_devices add column user_id uuid references auth.users(id) on delete set null;

-- 1) Envoi d'un retour : identique à avant, + le compte si l'adhérent est connecté.
create or replace function public.submit_retour(p_slug text, p_payload jsonb)
 returns jsonb language plpgsql security definer
 set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare
  v_club_id uuid; v_id uuid; v_token text;
  v_kind text := coalesce(nullif(trim(p_payload->>'kind'), ''), 'avis');
  v_category text := coalesce(nullif(trim(p_payload->>'category'), ''), 'autre');
  v_zone text := nullif(trim(p_payload->>'zone'), '');
  v_description text := trim(coalesce(p_payload->>'description', ''));
  v_rating smallint;
begin
  select id into v_club_id from public.clubs where lower(public_slug) = lower(trim(p_slug)) and active limit 1;
  if v_club_id is null then raise exception 'club_not_found' using errcode = 'P0001'; end if;
  if v_kind not in ('avis','signalement') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  if v_category not in ('hygiene','materiel','vestiaires','sanitaires','tatami','autre','douches_sanitaires') then
    raise exception 'invalid_category' using errcode = '22023'; end if;
  if char_length(v_description) < 1 or char_length(v_description) > 1500 then
    raise exception 'invalid_description_length' using errcode = '22023'; end if;
  if v_zone is not null and char_length(v_zone) > 120 then raise exception 'invalid_zone_length' using errcode = '22023'; end if;
  if p_payload ? 'rating' and nullif(p_payload->>'rating','') is not null then
    begin v_rating := (p_payload->>'rating')::smallint;
    exception when others then raise exception 'invalid_rating' using errcode = '22023'; end;
    if v_rating < 1 or v_rating > 5 then raise exception 'invalid_rating' using errcode = '22023'; end if;
  end if;
  if (select count(*) from public.member_returns where club_id = v_club_id and created_at > now() - interval '1 minute') >= 5 then
    raise exception 'rate_limit_exceeded' using errcode = 'P0001'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.member_returns (club_id, token_hash, kind, rating, category, zone_label, description, user_id)
  values (v_club_id, extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), v_kind, v_rating, v_category, v_zone, v_description, auth.uid())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'token', v_token, 'status', 'transmis', 'createdAt', now());
end;
$function$;

-- 2) À la connexion : les retours déjà envoyés depuis ce téléphone sont rattachés au compte.
create or replace function public.claim_retours(p_tokens text[])
 returns int language plpgsql security definer set search_path to 'pg_catalog','public','extensions' as $$
declare n int;
begin
  if auth.uid() is null then return 0; end if;
  update public.member_returns set user_id = auth.uid()
   where user_id is null
     and token_hash in (select extensions.digest(convert_to(t,'UTF8'),'sha256')
                          from unnest(coalesce(p_tokens,'{}')) t where char_length(t) between 32 and 128 limit 50);
  get diagnostics n = row_count; return n;
end $$;

-- 3) « Mes retours » : les retours du compte connecté, sur n'importe quel téléphone.
create or replace function public.my_retours()
 returns jsonb language sql stable security definer set search_path to 'pg_catalog','public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', mr.id, 'club', c.name, 'slug', c.public_slug, 'kind', mr.kind, 'category', mr.category,
    'zone', mr.zone_label, 'description', mr.description, 'rating', mr.rating, 'status', mr.status,
    'reply', mr.public_reply, 'createdAt', mr.created_at, 'updatedAt', mr.updated_at
  ) order by mr.created_at desc), '[]'::jsonb)
  from public.member_returns mr join public.clubs c on c.id = mr.club_id
  where auth.uid() is not null and mr.user_id = auth.uid();
$$;

-- 4) Notifications : le téléphone retient aussi le compte connecté (réponse du club reçue sur tous ses téléphones).
create or replace function public.register_push_device(p_token text, p_slug text, p_role text, p_retour_tokens text[] default '{}'::text[])
 returns void language plpgsql security definer set search_path to 'pg_catalog','public','extensions' as $function$
begin
  if p_token is null or char_length(p_token) not between 32 and 200 then return; end if;
  if p_role not in ('adherent','gerant') then return; end if;
  insert into public.push_devices(token, club_slug, role, retour_hashes, user_id, updated_at)
  values (p_token, p_slug, p_role,
          coalesce((select array_agg(extensions.digest(convert_to(t,'UTF8'),'sha256'))
                    from (select t from unnest(coalesce(p_retour_tokens,'{}')) t where char_length(t) between 32 and 128 limit 50) s), '{}'),
          auth.uid(), now())
  on conflict (token) do update
    set club_slug=excluded.club_slug, role=excluded.role, retour_hashes=excluded.retour_hashes,
        user_id=excluded.user_id, updated_at=now();
end $function$;

revoke all on function public.claim_retours(text[]), public.my_retours() from public, anon;
grant execute on function public.claim_retours(text[]), public.my_retours() to authenticated;
