// Home and the pages behind it, once someone is signed in. Home answers one question: what is mine to do next?
import { $, el, button, arrow } from "./ui.js";
import { read, scriptPage } from "./film.js";
import { voicePage, forgetNotes, unsent } from "./voice.js";
const ICONS = {   // Phosphor
  home: "M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z",
  brand: "M200,112a8,8,0,0,1-8,8H152a8,8,0,0,1,0-16h40A8,8,0,0,1,200,112Zm-8,24H152a8,8,0,0,0,0,16h40a8,8,0,0,0,0-16Zm40-80V200a16,16,0,0,1-16,16H40a16,16,0,0,1-16-16V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56ZM216,200V56H40V200H216Zm-80.26-34a8,8,0,1,1-15.5,4c-2.63-10.26-13.06-18-24.25-18s-21.61,7.74-24.25,18a8,8,0,1,1-15.5-4,39.84,39.84,0,0,1,17.19-23.34,32,32,0,1,1,45.12,0A39.76,39.76,0,0,1,135.75,166ZM96,136a16,16,0,1,0-16-16A16,16,0,0,0,96,136Z",
  look: "M200.77,53.89A103.27,103.27,0,0,0,128,24h-1.07A104,104,0,0,0,24,128c0,43,26.58,79.06,69.36,94.17A32,32,0,0,0,136,192a16,16,0,0,1,16-16h46.21a31.81,31.81,0,0,0,31.2-24.88,104.43,104.43,0,0,0,2.59-24A103.28,103.28,0,0,0,200.77,53.89Zm13,93.71A15.89,15.89,0,0,1,198.21,160H152a32,32,0,0,0-32,32,16,16,0,0,1-21.31,15.07C62.49,194.3,40,164,40,128a88,88,0,0,1,87.09-88h.9a88.35,88.35,0,0,1,88,87.25A88.86,88.86,0,0,1,213.81,147.6ZM140,76a12,12,0,1,1-12-12A12,12,0,0,1,140,76ZM96,100A12,12,0,1,1,84,88,12,12,0,0,1,96,100Zm0,56a12,12,0,1,1-12-12A12,12,0,0,1,96,156Zm88-56a12,12,0,1,1-12-12A12,12,0,0,1,184,100Z",
};
const icon = (n) => { const s = el("span", { className: "ic" }); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<svg viewBox="0 0 256 256"><path d="${ICONS[n]}"/></svg>`; return s; };
const MENU = [["Home", "#/", "home"], ["Your brand", "#/brand", "brand"], ["Your look", "#/look", "look"]];
const DAY = 864e5;

// ---- dates, always in the reader's own day ----
const local = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const daysTo = (date, now = new Date()) => Math.round((midnight(date) - midnight(now)) / DAY);
const said = (d, now = new Date()) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() && Math.abs(daysTo(d, now)) > 180 && { year: "numeric" }) });
export const since = (iso, now = new Date()) => { const n = -daysTo(new Date(iso), now); return n <= 0 ? "Ready since today" : n === 1 ? "Ready since yesterday" : `Ready since ${said(new Date(iso), now)}`; };
const things = (n) => `${n} ${n === 1 ? "thing" : "things"} left`;

// What Home says, worked out from the rows alone.
export function plan(topics, batches, now = new Date()) {
  const by = (s) => topics.filter((t) => t.stage === s).sort((a, b) => a.position - b.position);
  const waits = (t) => t.stage === "writing" && t.unsent;   // something they added later and never sent
  const check = by("check"), post = by("post"), voice = topics.filter((t) => t.stage === "voice" || waits(t)).sort((a, b) => a.position - b.position), film = by("film"), with_ = topics.filter((t) => (t.stage === "writing" && !waits(t)) || t.stage === "editing").length;
  const left = check.length + post.length + voice.length + film.length;
  const dayOf = (t, what) => batches.find((b) => b.id === t.batch_id)?.[what];
  // the nearest date wins; a batch that only has "film by" uses it for its voice notes too
  const dates = [...voice.map((t) => (dayOf(t, "record_by") ? [dayOf(t, "record_by"), "Record"] : [dayOf(t, "film_by"), "Film"])), ...film.map((t) => [dayOf(t, "film_by"), "Film"])].filter((x) => x[0]).sort((a, b) => a[0].localeCompare(b[0]));
  const due = dates[0] ? local(dates[0][0]) : null, n = due ? daysTo(due, now) : null;
  const waiting = with_ ? `Taiyi is working on ${with_ === 1 ? "one more video" : `${with_} more videos`}.` : "";
  let title, line;
  if (!topics.length) { title = "Nothing to do yet"; line = "Taiyi is picking your first topics, and will message you when they are here."; }
  else if (!left) { title = "You are all done"; line = with_ ? `Taiyi is working on ${with_ === 1 ? "one video" : `${with_} videos`}, and will message you when there is something for you.` : "Taiyi will message you when there is something new."; }
  else if (due) { title = `${dates[0][1]} by ${said(due, now)}`; line = things(left) + (n < 0 ? `. The date was ${n === -1 ? "yesterday" : `${-n} days ago`}.` : n === 0 ? ". That is today." : n === 1 ? ". That is tomorrow." : ""); }
  else if (!check.length && !post.length) { title = voice.length ? (voice.length === 1 ? "One voice note to record" : `${voice.length} voice notes to record`) : film.length === 1 ? "One video to film" : `${film.length} videos to film`; line = voice.length && film.length ? things(left) : ""; }
  else { title = check.length ? (check.length === 1 ? "One video to check" : `${check.length} videos to check`) : (post.length === 1 ? "One video to post" : `${post.length} videos to post`); line = check.length && post.length ? things(left) : ""; }
  const [first, to, words] = check[0] ? [check[0], "check", check.length > 1 ? "Check the first video" : "Check the video"] : post[0] ? [post[0], "check", "Post the video"] : voice[0] ? [voice[0], "voice", voice.length > 1 ? "Record the first one" : "Record the voice note"] : film[0] ? [film[0], "film", "Start filming"] : [];
  return { title, line, check, post, voice, film, waiting: left ? waiting : "", next: first && { href: `#/${to}/${first.id}`, words } };
}

const link = (href, className, ...kids) => el("a", { href, className }, ...kids);
const picture = (t, cls) => (t.url ? el("img", { className: `${cls} pic`, src: t.url, alt: "", decoding: "async", onerror() { this.replaceWith(el("span", { className: `${cls} pic` })); } }) : el("span", { className: `${cls} pic` }));
const line = (t, to, under, pic) => el("li", {}, link(`#/${to}/${t.id}`, "line", pic && picture(t, "thumb"), el("span", { className: "words" }, el("span", { className: "t", textContent: t.title }), el("span", { className: "soft s", textContent: under })), arrow("next")));
const group = (name, rows, cls = "") => (rows.length ? el("section", { className: `group ${cls}` }, el("h2", { textContent: name }), el("ul", {}, ...rows)) : null);

export function startHome({ db, client, themeButton, signOut }) {
  const app = $("#app"), main = el("main", { id: "main", tabIndex: -1 });
  const menu = (cls) => { const n = el("nav", { className: cls }, ...MENU.map(([words, href, ic]) => link(href, "", icon(ic), el("span", { textContent: words })))); n.setAttribute("aria-label", "Pages"); return n; };
  app.replaceChildren(el("header", {}, link("#/", "name", client.name), menu("menu"), themeButton), main, menu("tabs"));
  let data = null, at = 0, turn = 0, open = null;   // open: the voice note page, while it is up

  async function load() {
    const [t, b] = await Promise.all([
      db.from("topics").select("id,batch_id,title,stage,stage_at,position,still,ask").eq("client_id", client.id).neq("stage", "posted"),
      db.from("batches").select("id,film_by,record_by").eq("client_id", client.id)]);
    if (t.error || b.error) throw t.error || b.error;
    const shown = t.data.filter((x) => x.still && (x.stage === "check" || x.stage === "post"));
    if (shown.length) {
      const { data: urls } = await db.storage.from("private").createSignedUrls(shown.map((x) => x.still), 3600);
      for (const x of shown) x.url = urls?.find((u) => u.path === x.still)?.signedUrl;
    }
    data = { topics: t.data, batches: b.data }; at = Date.now();
  }

  // nothing they said stays behind on a shared device, but it never goes without asking
  const leave = async (e) => {
    const n = (await unsent()).size, b = e.currentTarget || $(".quiet", main);
    if (!n) return signOut();
    const gone = button("Sign out and delete it", "quiet", async () => { await forgetNotes(); signOut(); });
    b.replaceWith(el("p", { className: "bad", textContent: n === 1 ? "One voice note on this device isn't sent yet." : `${n} voice notes on this device aren't sent yet.` }), gone); gone.focus();
  };
  const skeleton = () => { const s = el("div", { className: "wait" }, el("p", { className: "sr", textContent: "Loading" }), el("i", { className: "w1" }), el("i", { className: "w2" }), ...[1, 2, 3].map(() => el("i", { className: "w3" }))); s.setAttribute("role", "status"); return s; };
  const title = (words, under) => el("div", { className: "head" }, el("h1", { textContent: words, tabIndex: -1 }), under ? el("p", { className: "soft", textContent: under }) : null);

  function home() {
    const p = plan(data.topics, data.batches), videos = [...p.check, ...p.post];
    const under = (t) => (t.stage === "post" ? "Ready to post" : since(t.stage_at));
    const show = videos.length ? el("section", { className: "videos" }, el("h2", { textContent: p.check.length ? "Check the finished video" : "Post the video" }),
      el("ul", {}, ...videos.map((t) => el("li", {}, link(`#/check/${t.id}`, "card", picture(t, "big"), el("span", { className: "words" }, el("span", { className: "t", textContent: t.title }), el("span", { className: "soft s", textContent: under(t) })), arrow("next")))))) : null;
    const lists = [group("Record a voice note", p.voice.map((t) => line(t, "voice", t.unsent ? "Recorded, not sent yet" : "About 2 minutes"))), group("Film", p.film.map((t) => line(t, "film", "Script is ready")))].filter(Boolean);
    const next = p.next && link(p.next.href, "main go", p.next.words);
    main.className = `home${videos.length ? " has-videos" : ""}${lists.length ? " has-lists" : ""}`;
    main.replaceChildren(...[title(p.title, p.line), show, lists.length ? el("div", { className: "lists" }, ...lists) : null, p.waiting ? el("p", { className: "soft waiting", textContent: p.waiting }) : null, next, button("Sign out", "quiet", leave)].filter(Boolean));
  }

  // The pages behind Home are built one by one. Until then each says so, and names what was tapped.
  function later(words, under) {
    main.className = "later";
    main.replaceChildren(link("#/", "backlink", arrow("back"), "Home"), title(words, under));
  }

  async function voice(t, mine) {
    const batch = data.topics.filter((x) => x.batch_id === t.batch_id).sort((a, b) => a.position - b.position), todo = plan(data.topics, data.batches).voice;
    app.classList.add("filming");
    const page = await voicePage({ db, client, main, topic: t, place: `Voice note ${batch.indexOf(t) + 1} of ${batch.length}`, next: todo.filter((x) => x.id !== t.id), sent: () => { data = null; }, signIn: signOut, still: () => mine === turn });
    if (mine !== turn) { page.close(); return false; }
    open = page; return true;
  }

  // The script is asked for each time, so they always film the newest one.
  async function film(t, mine) {
    main.className = "home"; main.replaceChildren(skeleton());
    let got; try { got = await db.from("topics").select("script").eq("id", t.id).single(); } catch (e) { got = { error: e }; }
    if (mine !== turn) return false;
    if (got.error) { trouble(got.error, "The script didn't load"); return true; }
    const s = read(got.data.script);
    if (!s) { later(t.title, "Taiyi is still getting this script ready. Check back soon."); return true; }
    main.className = "film"; app.classList.add("filming"); main.replaceChildren(...scriptPage(t.title, s));
    return true;
  }

  function trouble(e, words = "Your page didn't load") {
    console.error("home:", e.code || e.name, e.message);
    main.className = "later";
    main.replaceChildren(title(words, "Check your internet, then try again."), button("Try again", "main go", () => { data = null; route(); }), button("Sign out", "quiet", leave));
  }

  async function route(moved) {
    const mine = ++turn, [, page = "", id = ""] = location.hash.split("/");
    open?.close(); open = null;
    const on = page === "brand" || page === "look" ? `#/${page}` : "#/";
    for (const a of app.querySelectorAll("nav a")) if (a.getAttribute("href") === on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    app.classList.remove("filming");
    if (!data) { main.className = "home"; main.replaceChildren(skeleton()); try { await load(); } catch (e) { return mine === turn && trouble(e); } if (mine !== turn) return; }
    const waiting = await unsent(); if (mine !== turn || !data) return;
    for (const x of data.topics) x.unsent = waiting.has(x.id);
    const t = id && data.topics.find((x) => x.id === id);
    if (page === "brand") later("Your brand", "This page is not ready yet.");
    else if (page === "look") later("Your look", "This page is not ready yet.");
    else if (page === "film" && t) { if (!(await film(t, mine))) return; }
    else if (page === "voice" && (t?.stage === "voice" || (t?.stage === "writing" && t.unsent))) { if (!(await voice(t, mine))) return; }
    else if (page === "voice" && t) later(t.title, "Taiyi has your voice note for this one.");
    else if (page && t) later(t.title, page === "check" ? "Checking videos here is not ready yet." : "This page is not ready yet.");
    else home();
    document.title = `${$("h1", main).textContent}, ${client.name}`;
    if (moved) { scrollTo(0, 0); $("h1", main).focus({ preventScroll: true }); }
  }
  const moved = () => route(true);
  // back from another app after a while: look again, quietly, and keep what is on screen if that fails
  const woke = async () => { if (document.hidden || open || !data || Date.now() - at < 6e4) return; try { await load(); if (!open) route(); } catch { /* offline: what is on screen still holds */ } };
  addEventListener("hashchange", moved); document.addEventListener("visibilitychange", woke);
  route();
  return () => { removeEventListener("hashchange", moved); document.removeEventListener("visibilitychange", woke); turn++; open?.close(); app.replaceChildren(); };
}
