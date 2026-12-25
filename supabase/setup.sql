-- Floy client website: who may sign in, and what each person can see.
-- Paste all of this into Supabase > SQL Editor > New query, then Run. Safe to run again.

create table if not exists public.clients (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique check (slug ~ '^[a-z0-9-]{1,40}$'),   -- the end of their link: ?c=slug
  name      text not null check (length(name) between 1 and 80),
  accent    text not null default '#1B1B1A' check (accent ~* '^#[0-9a-f]{6}$'),
  pictures  text[] not null default '{}',                                -- ONLY stills of videos already posted: strangers can see these
  created_at timestamptz not null default now()
);

-- which signed-in person belongs to which client
create table if not exists public.members (
  user_id   uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  primary key (user_id, client_id)
);

-- nothing is open until a rule below opens it
alter table public.clients enable row level security;
alter table public.members enable row level security;
revoke all on public.clients, public.members from anon, authenticated;
grant select on public.clients, public.members to authenticated;

drop policy if exists "see your own membership" on public.members;
create policy "see your own membership" on public.members for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "see your own client" on public.clients;
create policy "see your own client" on public.clients for select to authenticated
  using (exists (select 1 from public.members m where m.client_id = clients.id and m.user_id = (select auth.uid())));

-- The sign-in page, before anyone signs in: one client's name, colour and posted stills, and only if you know their link.
-- There is no way to list the clients.
create or replace function public.client_card(wanted text) returns json
  language sql stable security definer set search_path = ''
  as $$ select json_build_object('name', c.name, 'accent', c.accent, 'pictures', c.pictures) from public.clients c where c.slug = wanted $$;
revoke all on function public.client_card(text) from public;
grant execute on function public.client_card(text) to anon, authenticated;
