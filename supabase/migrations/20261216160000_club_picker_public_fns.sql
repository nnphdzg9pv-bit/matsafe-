-- Choix du club par l'adhérent (sans compte) : deux fonctions publiques en LECTURE SEULE.
-- Elles n'exposent que le nom, la ville et l'identifiant public (slug) des clubs labellisés actifs.

create or replace function public.list_labelled_clubs()
returns table(slug text, name text, city text)
language sql stable security definer
set search_path = ''
as $$
  select c.public_slug, c.name, c.city
  from public.clubs c
  where c.active = true and c.status = 'labelled' and c.public_slug is not null
  order by c.name;
$$;

create or replace function public.club_from_zone_token(p_token text)
returns table(slug text, name text, city text)
language sql stable security definer
set search_path = ''
as $$
  select c.public_slug, c.name, c.city
  from public.zones z
  join public.clubs c on c.id = z.club_id
  where z.zone_token = p_token and z.active = true
    and c.active = true and c.status = 'labelled' and c.public_slug is not null
  limit 1;
$$;

revoke all on function public.list_labelled_clubs() from public;
revoke all on function public.club_from_zone_token(text) from public;
grant execute on function public.list_labelled_clubs() to anon, authenticated;
grant execute on function public.club_from_zone_token(text) to anon, authenticated;
