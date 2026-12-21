-- MatSafe — « Mon parcours » v1 : l'historique des clubs de chaque adhérent connecté.
-- Une seule période ouverte à la fois (le club principal). Rien n'est lisible par les clubs.

create table public.member_club_history (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,  -- supprimé avec le compte
  club_id     uuid not null references public.clubs(id) on delete cascade,
  started_at  date not null default current_date,
  ended_at    date,
  label_since date,        -- figé à la fin de la période : le statut du club à ce moment-là
  created_at  timestamptz not null default now()
);
create unique index member_club_history_one_open on public.member_club_history(user_id) where ended_at is null;
alter table public.member_club_history enable row level security;
-- Aucune policy : on ne lit et n'écrit que par les deux fonctions ci-dessous.

-- Le club principal de l'adhérent connecté change (ou est choisi pour la première fois).
create or replace function public.parcours_set_club(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_club uuid; v_open record;
begin
  if v_uid is null then return; end if;
  select id into v_club from clubs where public_slug = p_slug and active;
  if v_club is null then return; end if;
  select * into v_open from member_club_history where user_id = v_uid and ended_at is null;
  if found and v_open.club_id = v_club then return; end if;          -- même club : rien à faire
  if found then
    update member_club_history h
       set ended_at = current_date,
           label_since = (select case when c.status = 'labelled' then coalesce(c.joined_at, c.created_at)::date end
                            from clubs c where c.id = h.club_id)
     where h.id = v_open.id;
  end if;
  insert into member_club_history(user_id, club_id) values (v_uid, v_club);
end $$;

-- Le parcours de l'adhérent connecté, du plus récent au plus ancien.
create or replace function public.parcours_get()
returns table(name text, city text, started_at date, ended_at date, label_since date)
language sql stable security definer set search_path = public as $$
  select c.name, c.city, h.started_at, h.ended_at,
         case when h.ended_at is null
              then (case when c.status = 'labelled' then coalesce(c.joined_at, c.created_at)::date end)
              else h.label_since end
    from member_club_history h join clubs c on c.id = h.club_id
   where h.user_id = auth.uid()
   order by h.started_at desc, h.created_at desc;
$$;

revoke all on function public.parcours_set_club(text), public.parcours_get() from public, anon;
grant execute on function public.parcours_set_club(text), public.parcours_get() to authenticated;
