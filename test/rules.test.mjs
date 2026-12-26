// The database rules, run on a real Postgres in memory.
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { PGlite } from "@electric-sql/pglite";
const read = (f) => fs.readFileSync(new URL(`../supabase/${f}`, import.meta.url), "utf8");
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", C = "00000000-0000-0000-0000-00000000000c";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('jwt.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial, bucket_id text, name text); alter table storage.objects enable row level security; grant select, insert on storage.objects to anon, authenticated; grant usage on all sequences in schema storage to anon, authenticated;
  insert into auth.users values ('${A}','a@x.com'),('${B}','B@x.com'),('${C}','c@x.com');`);
await db.exec(read("setup.sql")); await db.exec(read("setup.sql"));   // twice: it must be safe to run again
const add = (slug, name, email) => db.exec(read("add-client.sql").replace("'client-name'", `'${slug}'`).replace("'Client Name'", `'${name}'`).replace("'client@example.com'", `'${email}'`));
await add("ann", "Ann", "a@x.com"); await add("ben", "Ben", "b@x.com");
const as = (role, sub, sql) => db.transaction(async (t) => { await t.exec(`set local role ${role}; select set_config('jwt.sub','${sub || ""}',true);`); return (await t.query(sql)).rows; });

test("each client sees only their own", async () => {
  assert.deepEqual((await as("authenticated", A, "select slug from clients")).map((r) => r.slug), ["ann"]);
  assert.deepEqual((await as("authenticated", B, "select slug from clients")).map((r) => r.slug), ["ben"]);
  assert.equal((await as("authenticated", A, "select * from members")).length, 1);
});
test("signed in but not set up sees nothing", async () => assert.equal((await as("authenticated", C, "select * from clients")).length, 0));
test("a stranger can't read or list the tables", async () => { for (const t of ["clients", "members"]) await assert.rejects(as("anon", "", `select * from ${t}`), /permission denied/); });
test("a stranger with the link gets the name, colour and stills only", async () => {
  const [{ client_card: c }] = await as("anon", "", "select client_card('ann')");
  assert.deepEqual(Object.keys(c).sort(), ["accent", "name", "pictures"]);
  assert.equal((await as("anon", "", "select client_card('nobody')"))[0].client_card, null);
  assert.equal((await as("anon", "", "select client_card('%')"))[0].client_card, null);
});
test("nobody signed in can change anything, or join another client", async () => {
  for (const q of ["update clients set name='x'", "delete from clients", "insert into clients(slug,name) values('z','z')", `insert into members select '${A}', id from clients`, "delete from members"]) await assert.rejects(as("authenticated", A, q), /permission denied/);
});
test("adding someone with no account says what to do", async () => assert.rejects(add("zed", "Zed", "z@x.com"), /Add them under Authentication/));

await db.exec(`insert into batches (client_id, film_by) select id, '2027-01-08' from clients;
  insert into topics (client_id, batch_id, title, stage) select client_id, id, 'secret of ' || client_id, 'check' from batches;
  insert into storage.objects (bucket_id, name) values ('stills','ann/2.jpg'),('stills','ann/1.png'),('stills','ann/.emptyFolderPlaceholder'),('stills','ben/1.jpg'),('stills','annie/1.jpg'),('private','ann/new.jpg'),('private','ben/new.jpg')`);
test("videos and dates: only your own, and a stranger gets none", async () => {
  for (const t of ["topics", "batches"]) { assert.equal((await as("authenticated", A, `select * from ${t}`)).length, 1); assert.equal((await as("authenticated", C, `select * from ${t}`)).length, 0); await assert.rejects(as("anon", "", `select * from ${t}`), /permission denied/); await assert.rejects(as("authenticated", A, `delete from ${t}`), /permission denied/); }
  await assert.rejects(as("authenticated", A, "update topics set stage='posted'"), /permission denied/);
});
test("unposted pictures: only your own, never a stranger's", async () => {
  assert.deepEqual((await as("authenticated", A, "select name from storage.objects")).map((r) => r.name), ["ann/new.jpg"]);
  assert.equal((await as("anon", "", "select * from storage.objects")).length, 0);
});
test("the sign-in stills come from that client's folder, in order, and nothing else", async () => {
  assert.deepEqual((await as("anon", "", "select client_card('ann')"))[0].client_card.pictures, ["stills/ann/1.png", "stills/ann/2.jpg"]);
});
test("a video can't sit in another client's batch; a new stage gets a new date", async () => {
  await assert.rejects(db.exec("insert into topics (client_id, batch_id, title) select c.id, b.id, 'x' from clients c join batches b on b.client_id <> c.id limit 1"), /foreign key/);
  await db.exec("update topics set stage_at='2020-01-01'"); await db.exec("update topics set title='t'"); assert.equal((await db.query("select count(*)::int n from topics where stage_at < '2021-01-01'")).rows[0].n, 2);
  await db.exec("update topics set stage='post'"); assert.equal((await db.query("select count(*)::int n from topics where stage_at < '2021-01-01'")).rows[0].n, 0);
});
test("the sample fills one client and leaves the others alone", async () => {
  const sql = read("sample-home.sql").replace("'taiyi'", "'ann'"); await db.exec(sql); await db.exec(sql);
  assert.deepEqual((await db.query("select c.slug, count(*)::int n from topics t join clients c on c.id = t.client_id group by 1 order by 1")).rows, [{ slug: "ann", n: 6 }, { slug: "ben", n: 1 }]);
});
test("a script is only its own client's, and has to be a set of fields", async () => {
  await db.exec(`update topics set script='{"lines":["secret"]}'`);
  assert.equal((await as("authenticated", A, "select script from topics where script is not null")).length, 6); assert.equal((await as("authenticated", C, "select script from topics")).length, 0);
  await assert.rejects(as("anon", "", "select script from topics"), /permission denied/); await assert.rejects(as("authenticated", A, "update topics set script=null"), /permission denied/);
  await assert.rejects(db.exec("update topics set script='[]'"), /check constraint/);
});

// ---- voice notes ----
const send = (role, slug, videos, day = "2027-01-02") => as(role, "", `select * from send_topics('${slug}', '${day}', '${JSON.stringify(videos)}')`);
const V = (no, title = `Topic ${no}`) => ({ no, title, ask: { questions: [{ q: "Who asks this?", guess: "Buyers" }] } });
const put = (sub, name) => as("authenticated", sub, `insert into storage.objects (bucket_id, name) values ('voice', '${name}')`);
const stage = async (id) => (await db.query(`select stage from topics where id = '${id}'`)).rows[0].stage;
test("only Floy's key can send topics; a batch lands whole, and sending again updates it", async () => {
  for (const r of ["anon", "authenticated"]) await assert.rejects(send(r, "ann", [V(40)]), /permission denied/);
  await assert.rejects(send("service_role", "nobody", [V(40)]), /not on the site/);
  await assert.rejects(send("service_role", "ann", [V(40), V(41, "")]), /check constraint/); assert.equal((await db.query("select 1 from topics where floy_no is not null")).rows.length, 0);
  assert.deepEqual((await send("service_role", "ann", [V(40), V(41)])).map((r) => [r.no, r.now_at]), [[40, "voice"], [41, "voice"]]);
  await send("service_role", "ann", [V(41, "Better words")]);
  const mine = await as("authenticated", A, "select t.title, t.ask, b.record_by::text, b.film_by from topics t join batches b on b.id = t.batch_id where floy_no is not null order by t.position");
  assert.deepEqual(mine.map((r) => r.title), ["Topic 40", "Better words"]); assert.equal(mine[0].record_by, "2027-01-02"); assert.equal(mine[0].ask.questions[0].guess, "Buyers");
  assert.equal((await as("authenticated", B, "select * from topics where floy_no is not null")).length, 0);
  assert.equal((await db.query("select count(*)::int n from batches where record_by is not null")).rows[0].n, 1);
});
test("a recording: only for your own open topic, only files that are there, once", async () => {
  const id = (await db.query("select id from topics where floy_no = 40")).rows[0].id, f = `ann/${id}/a.m4a`, hand = (sub, file, pics = "{}") => as("authenticated", sub, `select send_recording('${id}', '${file}', 90, '${pics}')`);
  await assert.rejects(put(B, f), /row-level security/); await assert.rejects(put(A, `ben/${id}/a.m4a`), /row-level security/); await assert.rejects(put(A, `ann/${B}/a.m4a`), /row-level security/); await assert.rejects(as("anon", "", `insert into storage.objects (bucket_id, name) values ('voice','${f}')`), /row-level security/);
  await assert.rejects(hand(A, f), /not there/); await put(A, f);
  await assert.rejects(hand(B, f), /not open/); await assert.rejects(hand(A, f, "{private/x.jpg}"), /not there/); await assert.rejects(as("anon", "", `select send_recording('${id}', '${f}', 9)`), /permission denied/);
  await hand(A, f); await hand(A, f); assert.equal(await stage(id), "writing");
  assert.equal((await db.query("select * from recordings")).rows.length, 1);
  await assert.rejects(as("authenticated", A, "select * from recordings"), /permission denied/); assert.equal((await as("authenticated", A, "select * from storage.objects where bucket_id = 'voice'")).length, 0);
  await put(A, `ann/${id}/b.m4a`); await hand(A, `ann/${id}/b.m4a`);   // something they forgot
  assert.equal((await as("service_role", "", "select * from recordings where collected_at is null")).length, 2);
  assert.equal((await send("service_role", "ann", [V(40, "Too late")]))[0].now_at, "writing"); assert.equal((await db.query("select title from topics where floy_no = 40")).rows[0].title, "Topic 40");
  await db.exec(`update topics set stage = 'film' where id = '${id}'`); await assert.rejects(put(A, `ann/${id}/c.m4a`), /row-level security/); await assert.rejects(hand(A, `ann/${id}/b.m4a`), /not open/);
});
test("the database can be set up again with voice notes in it", async () => { await db.exec(read("setup.sql")); assert.equal((await db.query("select * from recordings")).rows.length, 2); });

test("photos added before a retry reach Floy again; an old video without a number isn't doubled", async () => {
  await send("service_role", "ann", [V(50)]); const id = (await db.query("select id from topics where floy_no = 50")).rows[0].id, f = `ann/${id}/a.m4a`; await put(A, f); await put(A, `ann/${id}/p.jpg`); await as("authenticated", A, `select send_recording('${id}', '${f}', 9)`);
  await db.exec("update recordings set collected_at = now()"); await as("authenticated", A, `select send_recording('${id}', '${f}', 9)`); assert.equal((await db.query("select 1 from recordings where collected_at is null")).rows.length, 0);
  await as("authenticated", A, `select send_recording('${id}', '${f}', 9, '{ann/${id}/p.jpg}')`); assert.equal((await db.query("select photos from recordings where collected_at is null")).rows[0].photos.length, 1);
  await db.exec("insert into topics (client_id, batch_id, title, stage) select client_id, id, 'Old one', 'film' from batches where client_id = (select id from clients where slug = 'ann') limit 1"); assert.equal((await send("service_role", "ann", [V(51, "Old one")]))[0].now_at, "film"); assert.equal((await db.query("select 1 from topics where title = 'Old one'")).rows.length, 1);
});
