// The database rules, run on a real Postgres in memory.
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { PGlite } from "@electric-sql/pglite";
const read = (f) => fs.readFileSync(new URL(`../supabase/${f}`, import.meta.url), "utf8");
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", C = "00000000-0000-0000-0000-00000000000c";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('jwt.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id serial, bucket_id text, name text); alter table storage.objects enable row level security; grant select on storage.objects to anon, authenticated;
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
