-- MatSafe · Notifications à distance (APNs) — migration push_v1
-- Rien n'est supprimé ni modifié dans les tables existantes : on AJOUTE seulement.

-- 1) Extension pour qu'une modification en base puisse appeler la fonction d'envoi
create extension if not exists pg_net with schema extensions;

-- 2) Les téléphones qui acceptent les notifications
create table if not exists public.push_devices (
  token         text primary key check (char_length(token) between 32 and 200),
  club_slug     text not null,
  role          text not null check (role in ('adherent','gerant')),
  retour_hashes bytea[] not null default '{}',   -- empreintes des codes de suivi (jamais les codes en clair)
  env           text not null default 'production' check (env in ('production','sandbox')),
  updated_at    timestamptz not null default now()
);
alter table public.push_devices enable row level security;   -- aucune lecture publique

-- 3) Journal anti-doublon : une notification n'est envoyée qu'une fois par événement
create table if not exists public.push_log (
  key        text primary key,
  sent_at    timestamptz not null default now(),
  devices    int not null default 0
);
alter table public.push_log enable row level security;

-- 4) Le téléphone s'enregistre (appelé par l'app)
create or replace function public.register_push_device(
  p_token text, p_slug text, p_role text, p_retour_tokens text[] default '{}')
returns void language plpgsql security definer
set search_path to 'pg_catalog','public','extensions' as $$
begin
  if p_token is null or char_length(p_token) not between 32 and 200 then return; end if;
  if p_role not in ('adherent','gerant') then return; end if;
  insert into public.push_devices(token, club_slug, role, retour_hashes, updated_at)
  values (p_token, p_slug, p_role,
          coalesce((select array_agg(extensions.digest(convert_to(t,'UTF8'),'sha256'))
                    from (select t from unnest(coalesce(p_retour_tokens,'{}')) t
                          where char_length(t) between 32 and 128 limit 50) s), '{}'),
          now())
  on conflict (token) do update
    set club_slug=excluded.club_slug, role=excluded.role,
        retour_hashes=excluded.retour_hashes, updated_at=now();
end $$;
revoke all on function public.register_push_device(text,text,text,text[]) from public;
grant execute on function public.register_push_device(text,text,text,text[]) to anon, authenticated;

-- 5) Appel de la fonction d'envoi (elle relit tout en base, elle ne fait pas confiance au message)
create or replace function public.push_ping(p_payload jsonb)
returns void language plpgsql security definer
set search_path to 'pg_catalog','public','extensions' as $$
begin
  perform net.http_post(
    url     := 'https://enhyrejspgjywnqgmoth.supabase.co/functions/v1/push-send',
    headers := jsonb_build_object('Content-Type','application/json'),
    body    := p_payload);
exception when others then null;   -- une notification ratée ne bloque jamais l'action du club
end $$;
revoke all on function public.push_ping(jsonb) from public, anon, authenticated;

-- 6) Déclencheurs
create or replace function public.push_on_return_insert() returns trigger
language plpgsql security definer set search_path to 'pg_catalog','public' as $$
begin perform public.push_ping(jsonb_build_object('kind','new_return','id',new.id)); return new; end $$;

create or replace function public.push_on_return_update() returns trigger
language plpgsql security definer set search_path to 'pg_catalog','public' as $$
begin
  if new.status is distinct from old.status or new.public_reply is distinct from old.public_reply then
    perform public.push_ping(jsonb_build_object('kind','return_update','id',new.id));
  end if;
  return new;
end $$;

create or replace function public.push_on_cancel_insert() returns trigger
language plpgsql security definer set search_path to 'pg_catalog','public' as $$
begin perform public.push_ping(jsonb_build_object('kind','cancel','id',new.id)); return new; end $$;

drop trigger if exists trg_push_return_insert on public.member_returns;
create trigger trg_push_return_insert after insert on public.member_returns
  for each row execute function public.push_on_return_insert();

drop trigger if exists trg_push_return_update on public.member_returns;
create trigger trg_push_return_update after update on public.member_returns
  for each row execute function public.push_on_return_update();

drop trigger if exists trg_push_cancel_insert on public.club_schedule_cancellations;
create trigger trg_push_cancel_insert after insert on public.club_schedule_cancellations
  for each row execute function public.push_on_cancel_insert();

revoke all on function public.push_on_return_insert(), public.push_on_return_update(), public.push_on_cancel_insert() from public, anon, authenticated;
