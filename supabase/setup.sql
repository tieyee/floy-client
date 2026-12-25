-- Floy client website: who may sign in, and what each person can see.
-- Paste all of this into Supabase > SQL Editor > New query, then Run. Safe to run again.

create table if not exists public.clients (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique check (slug ~ '^[a-z0-9-]{1,40}$'),   -- the end of their link: ?c=slug
  name      text not null check (length(name) between 1 and 80),
  accent    text not null default '#1B1B1A' check (accent ~* '^#[0-9a-f]{6}$'),
  pictures  text[] not null default '{}',                                -- extra still addresses, if any; normally the stills folder below does this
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

-- ---- Home ----
-- A batch is one round of videos with one "film by" date.
create table if not exists public.batches (
  id        uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  film_by   date not null,
  created_at timestamptz not null default now(),
  unique (id, client_id)
);

-- One row per video. The stage says whose turn it is:
--   voice (client records), writing (Taiyi), film (client), editing (Taiyi), check (client), post (client), posted (done)
create table if not exists public.topics (
  id        uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  batch_id  uuid not null,
  title     text not null check (length(title) between 1 and 200),
  stage     text not null default 'voice' check (stage in ('voice', 'writing', 'film', 'editing', 'check', 'post', 'posted')),
  stage_at  timestamptz not null default now(),
  position  int not null default 0,
  still     text,                                                        -- a picture in the "private" bucket: client-name/file.jpg
  created_at timestamptz not null default now(),
  foreign key (batch_id, client_id) references public.batches (id, client_id) on delete cascade   -- a video can't sit in another client's batch
);
-- What the script page shows: { lines: [..], link, picture, length, how, height, note }. Filled by tools/send-script.mjs.
alter table public.topics add column if not exists script jsonb check (script is null or jsonb_typeof(script) = 'object');
create index if not exists topics_client on public.topics (client_id, stage);

create or replace function public.stamp_stage() returns trigger language plpgsql set search_path = ''
  as $$ begin if new.stage is distinct from old.stage then new.stage_at := now(); end if; return new; end $$;
drop trigger if exists stamp_stage on public.topics;
create trigger stamp_stage before update on public.topics for each row execute function public.stamp_stage();

alter table public.batches enable row level security;
alter table public.topics enable row level security;
revoke all on public.batches, public.topics from anon, authenticated;
grant select on public.batches, public.topics to authenticated;
drop policy if exists "see your own batches" on public.batches;
create policy "see your own batches" on public.batches for select to authenticated
  using (exists (select 1 from public.members m where m.client_id = batches.client_id and m.user_id = (select auth.uid())));
drop policy if exists "see your own videos" on public.topics;
create policy "see your own videos" on public.topics for select to authenticated
  using (exists (select 1 from public.members m where m.client_id = topics.client_id and m.user_id = (select auth.uid())));

-- ---- pictures ----
-- "stills": anyone can see these. ONLY videos already posted. One folder per client, named like the end of their link.
-- "private": only that client can see these. Same folders.
insert into storage.buckets (id, name, public) values ('stills', 'stills', true), ('private', 'private', false)
  on conflict (id) do update set public = excluded.public;
drop policy if exists "see your own private files" on storage.objects;
create policy "see your own private files" on storage.objects for select to authenticated
  using (bucket_id = 'private' and exists (
    select 1 from public.clients c join public.members m on m.client_id = c.id
    where c.slug = split_part(objects.name, '/', 1) and m.user_id = (select auth.uid())));

-- The sign-in page, before anyone signs in: one client's name, colour and posted stills, and only if you know their link.
-- There is no way to list the clients.
create or replace function public.client_card(wanted text) returns json
  language sql stable security definer set search_path = ''
  as $$ select json_build_object('name', c.name, 'accent', c.accent, 'pictures', c.pictures || array(
      select 'stills/' || o.name from storage.objects o
      where o.bucket_id = 'stills' and split_part(o.name, '/', 1) = c.slug and o.name ~* '\.(jpe?g|png|webp)$'
      order by o.name limit 12)) from public.clients c where c.slug = wanted $$;
revoke all on function public.client_card(text) from public;
grant execute on function public.client_card(text) to anon, authenticated;
