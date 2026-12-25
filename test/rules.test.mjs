// The database rules, run on a real Postgres in memory.
import { test } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { PGlite } from "@electric-sql/pglite";
const read = (f) => fs.readFileSync(new URL(`../supabase/${f}`, import.meta.url), "utf8");
const A = "00000000-0000-0000-0000-00000000000a", B = "00000000-0000-0000-0000-00000000000b", C = "00000000-0000-0000-0000-00000000000c";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth, public to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('jwt.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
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
