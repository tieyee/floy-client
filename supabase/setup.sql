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

-- ---- Voice notes ----
-- A batch gets "record by" when topics are sent and "film by" when scripts are.
alter table public.batches add column if not exists record_by date;
alter table public.batches alter column film_by drop not null;
-- What Taiyi asks: { questions: [{ q, guess }] }. floy_no is the video's number in Floy, so sending twice updates the same one.
alter table public.topics add column if not exists ask jsonb check (ask is null or jsonb_typeof(ask) = 'object');
alter table public.topics add column if not exists floy_no int;
create unique index if not exists topics_floy_no on public.topics (client_id, floy_no);

create table if not exists public.recordings (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients (id) on delete cascade,
  topic_id     uuid not null references public.topics (id) on delete cascade,
  path         text not null unique,             -- in the "voice" bucket: client-name/topic/file
  photos       text[] not null default '{}',
  seconds      int not null default 0,
  created_at   timestamptz not null default now(),
  collected_at timestamptz                       -- when Floy had it safely on Taiyi's computer
);
alter table public.recordings enable row level security;
revoke all on public.recordings from anon, authenticated;   -- clients only add one, through send_recording below

-- "voice": a client can put files in for their own open topics. Nobody signed in can read, change or delete them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('voice', 'voice', false, 52428800, array['audio/*', 'video/mp4', 'image/*'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "send your own voice notes" on storage.objects;
create policy "send your own voice notes" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and exists (
    select 1 from public.topics t join public.clients c on c.id = t.client_id join public.members m on m.client_id = c.id
    where m.user_id = (select auth.uid()) and t.stage in ('voice', 'writing')
      and c.slug = split_part(objects.name, '/', 1) and t.id::text = split_part(objects.name, '/', 2)));

-- The files are up: hand them over, and the topic becomes Taiyi's turn. Safe to call again after a lost answer.
create or replace function public.send_recording(for_topic uuid, file text, secs int, pics text[] default '{}') returns void
  language plpgsql security definer set search_path = '' as $$
declare v_client uuid; v_folder text;
begin
  select t.client_id, c.slug || '/' || t.id || '/' into v_client, v_folder
    from public.topics t join public.clients c on c.id = t.client_id join public.members m on m.client_id = t.client_id
    where t.id = for_topic and m.user_id = auth.uid() and t.stage in ('voice', 'writing');
  if v_client is null then raise exception 'That video is not open for a recording'; end if;
  if coalesce(array_length(pics, 1), 0) > 6 or exists (select 1 from unnest(array[file] || pics) as p(name)
      where p.name is null or not starts_with(p.name, v_folder) or not exists (select 1 from storage.objects o where o.bucket_id = 'voice' and o.name = p.name))
    then raise exception 'Those files are not there'; end if;
  insert into public.recordings (client_id, topic_id, path, photos, seconds) values (v_client, for_topic, file, coalesce(pics, '{}'), greatest(0, least(coalesce(secs, 0), 86400)))
    on conflict (path) do update set photos = excluded.photos, collected_at = null where public.recordings.photos is distinct from excluded.photos;   -- photos added before trying again
  update public.topics set stage = 'writing' where id = for_topic and stage = 'voice';
end $$;
revoke all on function public.send_recording(uuid, text, int, text[]) from public, anon;
grant execute on function public.send_recording(uuid, text, int, text[]) to authenticated;

-- Floy's one Send: the whole batch goes on the page together, or nothing does. videos: [{ no, title, ask }]
-- A topic already recorded keeps what it has; the answer says which stage each one is in.
create or replace function public.send_topics(for_slug text, by_date date, videos jsonb) returns table (no int, topic uuid, now_at text)
  language plpgsql set search_path = '' as $$
declare v_client uuid; v_batch uuid; v jsonb;
begin
  select c.id into v_client from public.clients c where c.slug = for_slug;
  if v_client is null then raise exception 'That client is not on the site yet'; end if;
  select b.id into v_batch from public.batches b where b.client_id = v_client and b.record_by = by_date order by b.created_at desc limit 1;
  if v_batch is null then insert into public.batches (client_id, record_by) values (v_client, by_date) returning id into v_batch; end if;
  for v in select * from jsonb_array_elements(videos) loop
    -- a video sent before they had numbers is the same video
    update public.topics t set floy_no = (v->>'no')::int where t.client_id = v_client and t.floy_no is null and t.title = v->>'title'
      and not exists (select 1 from public.topics x where x.client_id = v_client and x.floy_no = (v->>'no')::int);
    insert into public.topics as t (client_id, batch_id, floy_no, title, ask, stage, position)
      values (v_client, v_batch, (v->>'no')::int, v->>'title', v->'ask', 'voice', (select coalesce(max(x.position), 0) + 1 from public.topics x where x.client_id = v_client))
      on conflict (client_id, floy_no) do update set batch_id = excluded.batch_id, title = excluded.title, ask = excluded.ask where t.stage = 'voice';
  end loop;
  return query select t.floy_no, t.id, t.stage from public.topics t where t.client_id = v_client and t.floy_no in (select (x->>'no')::int from jsonb_array_elements(videos) x);
end $$;
revoke all on function public.send_topics(text, date, jsonb) from public, anon, authenticated;
grant execute on function public.send_topics(text, date, jsonb) to service_role;   -- the secret key, kept in Floy on Taiyi's computer
grant select on public.clients to service_role;
grant select, insert on public.batches to service_role;
grant select, insert, update, delete on public.topics to service_role;
grant select, update on public.recordings to service_role;
