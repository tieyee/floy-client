// Writes the SQL that puts one approved script on a client's page: paste it into Supabase > SQL Editor, then Run.
// node tools/send-script.mjs <page.json> [email]
// page.json, kept in the client's own folder, never in this public repo:
//   { client: Floy's id, no: idea number, slug, name, accent, film_by, title, lines, length, how, height, note, picture: a jpg beside it }
// With an email, the client is added too (first make the user: Supabase > Authentication > Users). Running the SQL again updates the same video.
import { promises as fs } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const [file, email = ""] = process.argv.slice(2), stop = (m) => { console.error(m); process.exit(1); };
if (!file) stop("node tools/send-script.mjs <page.json> [email]");
if (email && !/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)) stop("That email looks wrong");
const floy = resolve(dirname(fileURLToPath(import.meta.url)), "../../floy"), from = (p) => import(pathToFileURL(join(floy, p)).href);
const { createClients } = await from("server/clients.mjs"), { readScript } = await from("server/ideas.mjs"), { makeLink } = await from("server/phone.mjs"), { shotsOf, whyOf } = await from("shared/shots.mjs");
const dataDir = process.env.FLOY_DATA || join(process.env.APPDATA, "Floy"), p = JSON.parse(await fs.readFile(file, "utf8")), c = await createClients(dataDir).get(p.client);
const s = await readScript(c, p.no, null);
if (!s?.approved || s.approved !== s.version) stop("Approve the newest script in Floy first");
const { link, connected } = await makeLink(c, dataDir, { no: p.no, title: p.title, why: whyOf(s.pain), ...shotsOf(s, { name: p.name.split(" ")[0] }) });
if (!connected) stop("Google Drive isn't connected in Floy yet, so the clips could not come back. Connect it, then run this again.");
const picture = p.picture ? `data:image/jpeg;base64,${(await fs.readFile(join(dirname(file), p.picture))).toString("base64")}` : "";
const q = (x) => `'${String(x).replace(/'/g, "''")}'`;
const script = JSON.stringify({ lines: p.lines, length: p.length, how: p.how, height: p.height, note: p.note, picture, link, caption: s.caption });
const sql = `-- ${p.title}. Private: this holds the client's filming link, so don't share or commit it.
do $$
declare v_client uuid; v_batch uuid; v_user uuid; v_topic uuid;
begin
${email ? `  select id into v_user from auth.users where lower(email) = lower(${q(email)});
  if v_user is null then raise exception 'No user with that email yet. Add them under Authentication > Users first.'; end if;
  insert into public.clients (slug, name, accent) values (${q(p.slug)}, ${q(p.name)}, ${q(p.accent)})
    on conflict (slug) do update set name = excluded.name, accent = excluded.accent;
  insert into public.members (user_id, client_id) select v_user, id from public.clients where slug = ${q(p.slug)} on conflict do nothing;
` : ""}  select id into v_client from public.clients where slug = ${q(p.slug)};
  if v_client is null then raise exception 'That client is not on the site yet.'; end if;
  select id into v_batch from public.batches where client_id = v_client and film_by = ${q(p.film_by)} limit 1;
  if v_batch is null then insert into public.batches (client_id, film_by) values (v_client, ${q(p.film_by)}) returning id into v_batch; end if;
  select id into v_topic from public.topics where client_id = v_client and (floy_no = ${Number(p.no)} or (floy_no is null and title = ${q(p.title)})) order by floy_no nulls last limit 1;
  if v_topic is null then insert into public.topics (client_id, batch_id, title) values (v_client, v_batch, ${q(p.title)}) returning id into v_topic; end if;
  update public.topics set batch_id = v_batch, floy_no = ${Number(p.no)}, title = ${q(p.title)}, stage = 'film', script = ${q(script)}::jsonb where id = v_topic;
end $$;
`;
const out = file.replace(/\.json$/i, ".sql");
await fs.writeFile(out, sql);
console.log(out);
