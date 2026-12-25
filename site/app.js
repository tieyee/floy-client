// The client website's front door. A client opens their own link (?c=their-name), types their email, and gets a link that
// signs them in. No password. Nothing here decides who may see what: the rules in supabase/setup.sql do.
import { $, el, button, store } from "./ui.js";
import { startHome } from "./home.js";

const here = new URL(location.href), hash = new URLSearchParams(here.hash.slice(1));
const asked = here.searchParams.get("c");
const slug = /^[a-z0-9-]{1,40}$/.test(asked || "") ? asked : (asked === null && store.get("floy-client")) || "";
const token = here.searchParams.get("token_hash");
const linkFailed = hash.has("error") || here.searchParams.has("error");
const WAIT = 60;   // seconds Supabase makes a person wait between two links

// a used link must not stay in the address bar or the history. The library reads its own "#access_token" first.
const tidy = () => history.replaceState(null, "", slug ? `?c=${slug}` : location.pathname);

const { url, key } = window.FLOY || {};
let db = null, card = null, closeHome = null, email = store.get("floy-email") || "", sentAt = 0, clock = 0;

// ---- colours ----
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const readable = (hex) => {   // the client's own colour, darkened until white words on it are easy to read
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return null;
  let c = hex;
  for (let i = 0; i < 40 && 1.05 / (lum(c) + 0.05) < 4.6; i++) c = `#${[1, 3, 5].map((k) => Math.round(parseInt(c.slice(k, k + 2), 16) * 0.96).toString(16).padStart(2, "0")).join("")}`;
  return c;
};
function paint() {
  const root = document.documentElement, dark = root.dataset.theme === "dark", brand = readable(card?.accent);
  if (brand) { root.style.setProperty("--brand", brand); root.classList.add("branded"); }
  themeButton.setAttribute("aria-label", dark ? "Switch to light" : "Switch to dark");
  $('meta[name="theme-color"]').content = dark ? "#151514" : "#ffffff";
}
const themeButton = $("#theme");
themeButton.onclick = () => { const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = next; store.set("floy-theme", next); paint(); };

// ---- pictures: their posted videos, or blank frames that fill up ----
const pictures = () => (card?.pictures || []).filter((u) => typeof u === "string").map((u) => (u.startsWith("stills/") ? `${url}/storage/v1/object/public/${u.split("/").map(encodeURIComponent).join("/")}` : u)).filter((u) => /^(https:\/\/|\/|http:\/\/localhost)/.test(u));
const MOVES = 3;   // fewer than this and a moving row only repeats itself
const frame = (src, words) => {
  if (!src) return el("div", { className: "shot", textContent: words || "" });
  const img = el("img", { className: "shot", src, alt: "", decoding: "async" });
  img.onerror = () => img.replaceWith(el("div", { className: "shot" }));
  return img;
};
const fill = (n, first) => { const p = pictures(); return Array.from({ length: Math.max(n, p.length) }, (_, i) => frame(p[i], !p.length && i === first ? "Your first video goes here" : "")); };
// phone: the row drifts sideways. The second half is a copy of the first, so the loop has no seam.
const row = () => {
  if (!card) return null;
  const all = pictures(), r = el("div", { className: "row" }); r.setAttribute("aria-hidden", "true");
  if (all.length < MOVES) { r.append(el("div", { className: "strip still" }, ...fill(4, 1).slice(0, 4))); return r; }
  const mine = [...all]; while (mine.length < 4) mine.push(...all);
  const s = el("div", { className: "strip moves" }, ...[...mine, ...mine].map((p, i) => { const f = frame(p); f.dataset.step = (i % mine.length) % 4; return f; }));
  s.style.setProperty("--time", `${mine.length * 9}s`); r.append(s); return r;
};
function wall() {
  const w = $("#wall"); w.replaceChildren();
  const all = pictures(), moves = all.length >= MOVES;
  for (let lane = 0; lane < 2; lane++) {
    const mine = moves ? all.filter((_, i) => i % 2 === lane) : [];
    while (moves && mine.length < 3) mine.push(...mine);
    const shots = moves ? [...mine, ...mine].map((s) => frame(s)) : fill(6, 0).filter((_, i) => i % 2 === lane);
    const l = el("div", { className: `lane${moves ? " moves" : ""}` }, ...shots);
    if (moves) l.style.setProperty("--time", `${mine.length * 14}s`); else if (lane) l.style.marginTop = "-120px";
    w.append(l);
  }
}

// ---- the screens ----
const head = (title, ...line) => el("div", { className: "head" }, Object.assign(el("h1", { textContent: title }), { tabIndex: -1 }), line.length ? el("p", { className: "soft" }, ...line) : null);
const show = (title, ...parts) => { clearInterval(clock); if (closeHome) { closeHome(); closeHome = null; } $("#app").hidden = true; $("#page").hidden = false; $(".side").prepend(themeButton); $("#panel").replaceChildren(...parts.filter(Boolean)); if (!$("#wall").children.length) wall(); document.title = card?.name ? `${title}, ${card.name}` : title; };
const focusHead = () => $("#panel h1")?.focus({ preventScroll: true });

function askEmail({ expired = false, problem = "" } = {}) {
  const input = el("input", { id: "email", type: "email", name: "email", autocomplete: "email", inputMode: "email", required: true, value: email, placeholder: "you@example.com" });
  input.setAttribute("autocapitalize", "none"); input.setAttribute("spellcheck", "false"); input.setAttribute("aria-describedby", "note");
  const bad = el("p", { id: "note", className: "bad", hidden: !problem, textContent: problem });
  const go = el("button", { type: "submit", className: "main", textContent: expired ? "Email me a new link" : "Email me a link" });
  const form = el("form", { noValidate: true }, el("label", { htmlFor: "email", textContent: "Email" }), input, bad, go, expired ? null : el("p", { className: "soft small", textContent: "No password. We send you a link to open." }));
  const complain = (words, field) => { bad.textContent = words; bad.hidden = false; if (field) { input.setAttribute("aria-invalid", "true"); input.focus(); } };
  input.oninput = () => { input.removeAttribute("aria-invalid"); bad.hidden = true; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const typed = input.value.trim().toLowerCase();
    if (!typed) return complain("Type your email first.", true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) return complain("That email looks incomplete. Check it and try again.", true);
    const words = go.textContent; go.disabled = true; go.textContent = "Sending";
    const wrong = await send(typed);
    if (!wrong) return checkEmail();
    go.disabled = false; go.textContent = words; complain(wrong);
  };
  const isNew = card && !pictures().length;
  show(expired ? "That link has expired" : "Sign in",
    expired ? head("That link has expired", "Each link works once, for one hour. Get a new one here.")
      : head(card?.name || "Sign in", card ? (isNew ? "Let's get started. Sign in to record your first voice note." : "Sign in to see your videos.") : "Use the email Taiyi has for you."),
    row(), form);
}

// -> "" when sent, else what to tell them
async function send(to) {
  const back = new URL(location.pathname, location.origin); back.searchParams.set("c", slug);
  let error;
  try { ({ error } = await db.auth.signInWithOtp({ email: to, options: { shouldCreateUser: false, emailRedirectTo: back.href } })); } catch (e) { error = e; }
  if (error) {
    // an email we don't know gets the same screen as one we do, so nobody can use this page to find out who the clients are
    const stranger = error.code === "otp_disabled" || error.code === "user_not_found" || /signups not allowed/i.test(error.message || "");
    if (!stranger) {
      console.error("sign-in email:", error.code || error.name, error.message);
      if (error.status === 429) return "Too many tries just now. Wait a few minutes, then try again.";
      if (error.code === "email_address_invalid" || error.code === "validation_failed") return "That email doesn't work. Check it and try again.";
      if (!error.status) return "We can't reach the site right now. Check your internet and try again.";
      return "The link didn't send. Try again, or message Taiyi.";
    }
  }
  email = to; store.set("floy-email", to); sentAt = Date.now();
  return "";
}

function checkEmail() {
  const bad = el("p", { className: "bad", hidden: true }); bad.setAttribute("role", "alert");
  const again = button("", "plain", async () => {
    again.disabled = true; again.textContent = "Sending"; clearInterval(clock);
    const wrong = await send(email);
    if (!wrong) { again.textContent = "Sent"; setTimeout(tick, 1500); } else { bad.textContent = wrong; bad.hidden = false; again.textContent = "Send it again"; again.disabled = false; }
  });
  const count = () => { const left = Math.ceil(WAIT - (Date.now() - sentAt) / 1000); again.disabled = left > 0; again.textContent = left > 0 ? `Send it again in ${left}` : "Send it again"; if (left <= 0) clearInterval(clock); };
  const tick = () => { if (!again.isConnected) return; clearInterval(clock); count(); clock = setInterval(count, 1000); };
  show("Check your email", head("Check your email", "If ", el("b", { textContent: email }), " is the email Taiyi has for you, a link is on its way."), row(),
    el("div", { className: "acts" }, el("p", { className: "soft small", textContent: "Nothing after a minute? Check your spam folder." }), bad, again, button("Use a different email", "plain", () => { askEmail(); $("#email").focus(); })));
  tick(); focusHead();
}

// Some email apps open every link to scan it, which would use it up. So the link is only spent when a person taps.
function confirmPerson() {
  const bad = el("p", { className: "bad", hidden: true }); bad.setAttribute("role", "alert");
  const go = button("Sign in", "main", async () => {
    go.disabled = true; go.textContent = "Signing in"; bad.hidden = true;
    let error;
    try { ({ error } = await db.auth.verifyOtp({ token_hash: token, type: "email" })); } catch (e) { error = e; }
    if (!error) { tidy(); return inside(); }
    if (!error.status || error.status === 429 || error.status >= 500) { bad.textContent = error.status === 429 ? "Too many tries just now. Wait a few minutes, then tap again." : error.status ? "That didn't work on our side. Wait a minute, then tap again." : "We can't reach the site right now. Check your internet and tap again."; bad.hidden = false; go.disabled = false; go.textContent = "Sign in"; return; }
    tidy(); askEmail({ expired: true }); focusHead();
  });
  show("Sign in", head(card?.name || "Welcome", "Your link works. Tap to go in."), row(), el("div", { className: "acts" }, bad, go));
}

// Signed in: find which client this is, then hand over to Home.
async function inside() {
  const signOut = async () => { await db.auth.signOut({ scope: "local" }); tidy(); askEmail(); focusHead(); };
  const { data, error } = await db.from("clients").select("id,slug,name,accent").order("name");
  if (error) {
    console.error("reading the client:", error.code, error.message);
    show("Something went wrong", head("You are signed in", "But your page didn't load. Check your internet and try again."), row(), el("div", { className: "acts" }, button("Try again", "main", inside), button("Sign out", "plain", signOut)));
    return focusHead();
  }
  const mine = data.find((c) => c.slug === slug) || data[0];
  if (!mine) { show("Not set up yet", head("Not set up yet", "You are signed in, but Taiyi hasn't set up your page yet. Message Taiyi to finish it."), row(), el("div", { className: "acts" }, button("Sign out", "plain", signOut))); return focusHead(); }
  card = { ...card, ...mine }; store.set("floy-client", mine.slug); paint();
  $("#page").hidden = true; $("#app").hidden = false; $("#panel").replaceChildren(); $("#wall").replaceChildren();
  closeHome = startHome({ db, client: mine, themeButton, signOut });
}

// ---- start ----
async function start() {
  paint();
  if (!url || !key) return show("Not connected yet", head("Not connected yet", "This site still needs its Supabase address and key in config.js."));
  db = window.supabase.createClient(url, key, { auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } });
  const [{ data: found, error }, { data: who }] = await Promise.all([
    slug ? db.rpc("client_card", { wanted: slug }) : { data: null },
    db.auth.getSession(),
  ]);
  if (error) console.error("client card:", error.code, error.message);
  card = found || null; paint();
  if (card) store.set("floy-client", slug);
  // a new link wins over an old session, so opening one always does what the email said
  if (token) return confirmPerson();
  if (linkFailed) { tidy(); return askEmail({ expired: true }); }
  if (here.hash && !here.hash.startsWith("#/")) tidy();
  if (who?.session) { $("#page").hidden = true; return inside(); }
  askEmail();
}
start().catch((e) => { console.error(e); show("Something went wrong", head("This page didn't load", "Check your internet, then try again."), el("div", { className: "acts" }, button("Try again", "main", () => location.reload()))); });
