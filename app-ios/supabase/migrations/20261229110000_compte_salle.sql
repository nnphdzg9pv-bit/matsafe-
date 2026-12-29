-- Compte salle : infos de la structure + demandes de création en attente de validation MatSafe
alter table public.clubs
  add column if not exists legal_name text,
  add column if not exists siret text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists validated_at timestamptz;

create table if not exists public.club_signups (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null,
  email text not null,
  first_name text not null,
  last_name text not null,
  phone text,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  validated_at timestamptz,
  refused_at timestamptz
);
-- Table privée : seul le serveur MatSafe y accède (aucune règle d'accès publique).
alter table public.club_signups enable row level security;
