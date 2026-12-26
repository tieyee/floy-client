// Serves the site with a stand-in for Supabase, so every screen can be tried with no account and no real email.
// node test/serve.mjs, then open http://localhost:3190/?c=demo (demo@example.com is the one known email)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const PICS = Array.from({ length: 6 }, (_, i) => `/pic/${i}.svg`);
export function serve(port = 0, pics = {}) {
  const calls = []; const state = { fail: "", used: new Set(), topics: null, script: null, recordBy: false };
  const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const T = (id, title, stage, position, ago = 0, still = null) => ({ id, batch_id: "b1", title, stage, position, ask: stage === "voice" ? { questions: [{ q: "Who asks you this most?", guess: "HDB owners moving to a condo." }, { q: "What goes wrong if they buy first?", guess: "They pay extra stamp duty, then sell in a rush." }, { q: "What would you tell a friend?", guess: "Sell first, unless you have cash to spare." }] } : null, stage_at: new Date(Date.now() - ago * 864e5).toISOString(), still });
  const sample = [T("t1", "Building isn't the hard part", "check", 1, 0, "demo/0.jpg"), T("t2", "Why editing took longer than building", "check", 2, 1, "demo/1.jpg"), T("t3", "What I would tell myself a year ago", "voice", 3), T("t4", "The tool I stopped using", "voice", 4), T("t5", "One question I ask every client", "film", 5), T("t6", "My whole setup in 30 seconds", "editing", 6)];
  const cards = { demo: { id: "c1", slug: "demo", name: "Demo Client", accent: "#D0572B", pictures: pics.demo || PICS }, fresh: { id: "c2", slug: "fresh", name: "Fresh Client", accent: "#FFD400", pictures: [] } };
  const jwt = () => ["e30", Buffer.from(JSON.stringify({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated" })).toString("base64url"), "x"].join(".");
  const session = () => ({ access_token: jwt(), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: { id: "u1", email: "demo@example.com", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } });
  const server = http.createServer(async (q, r) => {
    const u = new URL(q.url, "http://x"); let body = ""; for await (const c of q) body += c;
    const json = (code, o) => { r.writeHead(code, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" }); r.end(JSON.stringify(o)); };
    if (/^\/(auth|rest|storage)\//.test(u.pathname)) {
      if (u.pathname.startsWith("/storage/v1/object/voice/")) {   // a file coming in
        calls.push({ path: u.pathname, size: body.length, type: q.headers["content-type"], auth: q.headers.authorization });
        if (state.fail === "noupload") return q.socket.destroy();
        if (state.fail === "closed") return json(400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
        return calls.filter((c) => c.path === u.pathname && c.size).length > 1 ? json(400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" }) : json(200, { Key: u.pathname });
      }
      const sent = body ? JSON.parse(body) : {}; calls.push({ path: u.pathname, query: u.search, sent, auth: q.headers.authorization });
      if (state.fail === "down" && u.pathname !== "/rest/v1/rpc/client_card") return q.socket.destroy();
      if (u.pathname === "/auth/v1/otp") {
        if (state.fail === "many") return json(429, { code: "over_email_send_rate_limit", message: "email rate limit exceeded" });
        if (state.fail === "broken") return json(500, { code: "unexpected_failure", message: "Error sending email" });
        return sent.email === "demo@example.com" ? json(200, {}) : json(422, { code: "otp_disabled", message: "Signups not allowed for otp" });
      }
      if (u.pathname === "/auth/v1/verify") { if (sent.token_hash !== "good" || state.used.has("good")) return json(403, { code: "otp_expired", message: "Email link is invalid or has expired" }); state.used.add("good"); return json(200, session()); }
      if (u.pathname === "/auth/v1/user") return json(200, session().user);
      if (u.pathname === "/auth/v1/logout") { r.writeHead(204); return r.end(); }
      if (u.pathname === "/rest/v1/rpc/client_card") { const c = cards[sent.wanted]; return json(200, c ? { name: c.name, accent: c.accent, pictures: c.pictures } : null); }
      if (u.pathname === "/rest/v1/rpc/send_recording") {
        if (state.fail === "norecord") return json(500, { message: "x" });
        state.topics = (state.topics || sample).map((t) => (t.id === sent.for_topic ? { ...t, stage: "writing" } : t)); r.writeHead(204); return r.end();
      }
      if (u.pathname === "/rest/v1/clients") return state.fail === "norow" ? json(200, []) : json(200, [cards.demo]);
      if (u.pathname === "/rest/v1/topics" && u.searchParams.get("select") === "script") return state.fail === "noscript" ? json(500, { message: "x" }) : json(200, { script: state.script });
      if (u.pathname === "/rest/v1/topics") return state.fail === "norows" ? json(500, { message: "x" }) : json(200, state.topics || sample);
      if (u.pathname === "/rest/v1/batches") return json(200, [{ id: "b1", film_by: state.recordBy ? null : day(14), record_by: state.recordBy ? day(5) : null }]);
      if (u.pathname === "/storage/v1/object/sign/private") return json(200, sent.paths.map((p) => ({ path: p, error: null, signedURL: `/object/sign/private/${p}?token=t` })));
      const got = /^\/storage\/v1\/object\/sign\/private\/demo\/(\d)\.jpg$/.exec(u.pathname);
      if (got) { const f = (pics.demo || PICS)[got[1]]; r.writeHead(302, { location: f }); return r.end(); }
      return json(404, {});
    }
    const pic = /^\/pic\/(\d)\.svg$/.exec(u.pathname);
    if (pic) { r.writeHead(200, { "content-type": "image/svg+xml" }); return r.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 16"><rect width="9" height="16" fill="hsl(${pic[1] * 55} 30% 60%)"/></svg>`); }
    if (pics.dir && u.pathname.startsWith("/real/")) { r.writeHead(200, { "content-type": "image/jpeg" }); return r.end(fs.readFileSync(path.join(pics.dir, path.basename(u.pathname)))); }
    if (u.pathname === "/config.js") { r.writeHead(200, { "content-type": "text/javascript" }); return r.end(`window.FLOY={url:location.origin,key:"sb_publishable_test"};`); }
    const file = path.join(SITE, u.pathname === "/" ? "index.html" : path.normalize(u.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }); r.end(fs.readFileSync(file));
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ base: `http://localhost:${server.address().port}`, calls, state, T, close: () => { server.closeAllConnections(); server.close(); } })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(3190)).base + "/?c=demo");
