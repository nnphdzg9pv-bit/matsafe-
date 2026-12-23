-- MatSafe — Invitations de l'équipe par e-mail (v1)
-- Ajout pur : une nouvelle table, rien n'est modifié ni supprimé dans l'existant.
-- Les e-mails restent privés : RLS activé SANS aucune règle d'accès,
-- seules les fonctions serveur (team-manage, team-join) peuvent les lire.

create table if not exists public.team_invitations (
  id               uuid primary key default gen_random_uuid(),
  club_id          uuid not null references public.clubs(id) on delete cascade,
  member_id        uuid not null references public.club_members(id) on delete cascade,
  email            text not null check (position('@' in email) > 1),
  invited_by       uuid references public.club_members(id) on delete set null,
  created_at       timestamptz not null default now(),
  last_sent_at     timestamptz,
  send_count       integer not null default 0,
  accepted_at      timestamptz,
  accepted_user_id uuid,
  revoked_at       timestamptz
);

create index if not exists team_invitations_email_idx  on public.team_invitations (lower(email)) where revoked_at is null;
create index if not exists team_invitations_member_idx on public.team_invitations (member_id);

alter table public.team_invitations enable row level security;
revoke all on public.team_invitations from anon, authenticated;
