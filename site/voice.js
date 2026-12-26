// The voice note page: Taiyi's guesses, one button, then listen back and send (approved 25 Dec 2026, "Just talk").
// A recording is also kept in this browser until it is sent, so a closed page or a lost connection never loses it.
import { $, el, button, arrow } from "./ui.js";

const BARS = 48, LONGEST = 30 * 60, PICS = 6, MB = 1048576;
const words = (x) => (typeof x === "string" ? x.trim() : "");
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const asked = (a) => (Array.isArray(a?.questions) ? a.questions : []).map((x) => ({ q: words(x?.q), guess: words(x?.guess) })).filter((x) => x.q).slice(0, 5);
// What a sound file is called and sent as. Phones disagree about types, so the name's ending counts too.
const KINDS = { m4a: "audio/mp4", mp4: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg", webm: "audio/webm" };
export function soundKind(type, name = "") {
  const end = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase(), t = String(type).split(";")[0].toLowerCase();
  const ext = KINDS[end] ? end : t.includes("webm") ? "webm" : t.includes("mpeg") ? "mp3" : t.includes("wav") ? "wav" : t.includes("ogg") ? "ogg" : t.includes("aac") ? "aac" : /mp4|m4a/.test(t) ? "m4a" : "";
  return ext && { ext, type: KINDS[ext] };
}
const squeeze = (all, n) => Array.from({ length: n }, (_, i) => { const part = all.slice(Math.floor(i * all.length / n), Math.max(Math.floor(i * all.length / n) + 1, Math.floor((i + 1) * all.length / n))); return part.length ? Math.max(...part) : 0; });

// ---- kept in this browser until sent ----
const shelf = (mode, act) => new Promise((ok) => {
  try {
    const open = indexedDB.open("floy-voice", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("notes");
    open.onerror = () => ok(null);
    open.onsuccess = () => { const d = open.result; try { const tx = d.transaction("notes", mode), r = act(tx.objectStore("notes")); tx.oncomplete = () => { d.close(); ok(r.result ?? null); }; tx.onabort = tx.onerror = () => { d.close(); ok(null); }; } catch { d.close(); ok(null); } };
  } catch { ok(null); }   // a private window: it still records, it just can't be kept
});
const keep = (id, note) => shelf("readwrite", (s) => s.put(note, id)), kept = (id) => shelf("readonly", (s) => s.get(id)), drop = (id) => shelf("readwrite", (s) => s.delete(id));
export const unsent = async () => new Set((await shelf("readonly", (s) => s.getAllKeys())) || []);   // the topics with a recording still waiting here
export const forgetNotes = () => shelf("readwrite", (s) => s.clear());

// One file up, with how far it is. A file that is already there (its answer got lost) counts as sent.
function upload(token, path, blob, type, onPart, signal) {
  return new Promise((ok, no) => {
    const { url, key } = window.FLOY, x = new XMLHttpRequest();
    x.open("POST", `${url}/storage/v1/object/voice/${path}`);
    for (const [k, v] of [["authorization", `Bearer ${token}`], ["apikey", key], ["content-type", type], ["x-upsert", "false"]]) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => onPart(e.loaded);
    x.onload = () => {   // the real answer is often inside a 400
      let b = {}; try { b = JSON.parse(x.responseText); } catch { /* not ours */ }
      const status = Number(b.statusCode) || x.status, why = `${b.error || ""} ${b.message || ""}`;
      if (x.status < 300 || status === 409) return ok();
      no(Object.assign(new Error(why.trim() || `${x.status}`), { status, closed: /row-level security/i.test(why), out: x.status === 401 || /jwt|exp/i.test(why) }));
    };
    x.onerror = () => no(new Error("offline")); x.onabort = () => no(Object.assign(new Error("stopped"), { stopped: true }));
    signal.addEventListener("abort", () => x.abort(), { once: true });
    if (signal.aborted) return no(Object.assign(new Error("stopped"), { stopped: true }));
    x.send(blob);
  });
}

// main: where to draw · topic: { id, title, ask } · place: "Voice note 1 of 2" · next: the topics still to record after this one
export async function voicePage({ db, client, main, topic, place, next, sent, signIn, still }) {
  let safe = false, note = null, live = null, urls = [], photos = [], sending = null, closed = false, player = null;
  const questions = asked(topic.ask);
  const save = async (n) => { safe = Boolean(await keep(topic.id, n)); };
  const url = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const bar = () => el("div", { className: "bar" }, el("a", { href: "#/", className: "back" }, arrow("back"), "Home"), el("span", { className: "soft s", textContent: place }));
  const h1 = (t) => el("h1", { textContent: t, tabIndex: -1 }), soft = (t) => el("p", { className: "soft", textContent: t });
  const guesses = () => questions.length && el("section", { className: "guesses" }, el("h2", { textContent: questions.some((x) => x.guess) ? "Taiyi's guesses. Say what is wrong." : "Talk about these" }), ...questions.map((x) => el("div", {}, el("p", { className: "soft q", textContent: x.q }), x.guess && el("p", { textContent: x.guess }))));
  const bars = (levels) => { const w = el("div", { className: "bars" }, ...levels.map((v) => { const i = el("i"); i.style.height = `${Math.max(5, Math.round(v * 100))}%`; return i; })); w.setAttribute("aria-hidden", "true"); return w; };
  const alertLine = (t) => { const p = el("p", { className: "bad", textContent: t }); p.setAttribute("role", "alert"); return p; };
  const acts = (...b) => el("div", { className: "acts" }, ...b);
  function draw(state, left, right) {
    if (closed) return;
    player?.pause(); player = null;
    main.className = `voice ${state}`;
    main.replaceChildren(bar(), el("div", { className: "two" }, el("div", { className: "one" }, ...left.filter(Boolean)), right || ""));
    scrollTo(0, 0); $("h1", main).focus({ preventScroll: true });
  }
  const pick = (accept, many, got) => { const i = el("input", { type: "file", accept, multiple: many, hidden: true }); i.onchange = () => { got([...i.files]); i.remove(); }; main.append(i); i.click(); };

  // 1. before
  function before(problem = "") {
    draw("before", [h1(topic.title), soft("Talk for about 2 minutes, like you would to a client. Mistakes are fine."), problem && alertLine(problem), acts(button("Start recording", "main", start), button("Upload a recording", "plain", choose))], guesses());
  }
  function choose() {
    pick("audio/*,.m4a,.mp3,.wav,.aac,.ogg,.opus", false, async ([f]) => {
      if (!f) return;
      const k = soundKind(f.type, f.name);
      if (!k) return before("That isn't a sound recording. Pick an audio file.");
      if (!f.size) return before("That file is empty. Pick another one.");
      if (f.size > 50 * MB) return before("That recording is too big. Keep it under 50 MB.");
      note = { id: crypto.randomUUID(), blob: f, ...k, secs: 0, levels: null, name: f.name.replace(/\.[^.]+$/, "") };
      await save(note); listen();
    });
  }
  function blocked(e) {
    const none = e?.name === "NotFoundError";
    draw("blocked", [h1(none ? "No microphone found" : "Your microphone is blocked"), soft(none ? "Plug one in, or use your phone instead." : "This page needs your permission before it can record."),
      !none && el("ol", {}, ...["Tap the icon beside the web address.", "Open the settings for this website.", "Set Microphone to Allow."].map((t) => el("li", { textContent: t }))),
      acts(button("Try again", "main", start), button("Upload a recording", "plain", choose))]);
  }

  // 2. recording
  async function start(e) {
    if (live) return;
    const b = e?.currentTarget; if (b) { b.disabled = true; b.textContent = "Starting"; }
    let ears = null, stream;
    try { ears = new (window.AudioContext || window.webkitAudioContext)(); ears.resume(); } catch { /* no moving bars */ }   // iPhone only allows this inside the tap itself
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error("old browser"), { old: true });
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      ears?.close(); console.error("microphone:", err.name, err.message);
      if (closed) return;
      if (err.old) return before("This browser can't record. Use Upload a recording instead.");
      return err.name === "NotAllowedError" || err.name === "SecurityError" || err.name === "NotFoundError" ? blocked(err) : before("The microphone didn't start. Close other apps that use it, then try again.");
    }
    if (closed) { stream.getTracks().forEach((t) => t.stop()); ears?.close(); return; }
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    let rec;
    const failed = (err) => { console.error("recorder:", err?.name, err?.message); clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); ears?.close().catch(() => {}); live = null; before("The recording didn't start. Try again, or upload a recording instead."); };
    let tick = 0;
    try { rec = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 64000 }); } catch (err) { return failed(err); }
    const chunks = [], levels = [], id = crypto.randomUUID();
    let ran = 0, last = 0, from = performance.now(), saved = 0, lock = null;
    const secs = () => ran + (rec.state === "recording" ? (performance.now() - from) / 1000 : 0);
    const whole = () => { const k = soundKind(rec.mimeType || type || "audio/mp4"); return { id, blob: new Blob(chunks, { type: k.type }), ...k, secs: secs(), levels: squeeze(levels, BARS), name: "" }; };
    const time = el("p", { className: "time", textContent: "0:00" }), said = el("p", { className: "paused" }), row = bars(Array(BARS).fill(0)), hold = button("Pause", "plain", () => (rec.state === "recording" ? pause() : go()));
    said.setAttribute("role", "status");
    const look = () => { const on = rec.state === "recording"; said.textContent = on ? "" : "Paused"; hold.textContent = on ? "Pause" : "Continue"; row.classList.toggle("off", !on); };
    const pause = () => { if (rec.state !== "recording") return; ran = secs(); rec.pause(); look(); };
    const go = () => { if (rec.state !== "paused") return; ears?.resume(); from = performance.now(); rec.resume(); look(); };
    const awake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* the phone may sleep */ } };
    let meter = null, buf = null;
    try { if (ears) { meter = ears.createAnalyser(); meter.fftSize = 1024; buf = new Float32Array(1024); ears.createMediaStreamSource(stream).connect(meter); } } catch { meter = null; }
    tick = setInterval(() => {
      if (rec.state !== "recording") return;
      last = secs();
      let v = 0; if (meter) { meter.getFloatTimeDomainData(buf); v = Math.min(1, Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length) * 5); }
      levels.push(v);
      [...row.children].forEach((b, i) => { b.style.height = `${Math.max(5, Math.round((levels[levels.length - BARS + i] || 0) * 100))}%`; });
      time.textContent = clock(secs());
      if (secs() >= LONGEST) live?.stop();
    }, 100);
    const ended = new Promise((ok) => { rec.onstop = () => { ok(); live?.stop(); }; });   // it can also stop by itself, when a microphone is unplugged
    rec.onerror = () => live?.stop();
    rec.ondataavailable = (d) => { if (d.data.size) chunks.push(d.data); if (chunks.length && secs() - saved > 8) { saved = secs(); save(whole()); } };
    // a phone call or another app takes the microphone: wait, instead of recording silence
    stream.getAudioTracks()[0].onmute = pause; stream.getAudioTracks()[0].onended = () => live?.stop();
    const seen = () => { if (!document.hidden) awake(); }; document.addEventListener("visibilitychange", seen);
    live = { async stop() {
      const mine = live; if (!mine || mine.over) return; mine.over = true;
      ran = Math.max(secs(), last); if (rec.state !== "inactive") rec.stop(); await ended;
      clearInterval(tick); document.removeEventListener("visibilitychange", seen); lock?.release().catch(() => {}); stream.getTracks().forEach((t) => t.stop()); ears?.close().catch(() => {});
      live = null;
      if (!chunks.length || ran < 1) { await drop(topic.id); return before("That was too short. Try again."); }
      note = whole(); await save(note); listen();
    } };
    try { rec.start(1000); } catch (err) { document.removeEventListener("visibilitychange", seen); return failed(err); }
    awake();
    draw("recording", [h1(topic.title), el("div", { className: "clock" }, time, said), row, el("div", { className: "acts pair" }, hold, button("Done", "main", () => live?.stop()))], guesses());
  }

  // 3. listen back, photos, send
  function listen(problem = "", out = false) {
    const sound = new Audio(url(note.blob)), row = note.levels && bars(note.levels), at = el("span", { textContent: "0:00" }), all = el("span", { className: "soft", textContent: note.secs ? clock(note.secs) : "" });
    const play = button("", "play", () => (sound.paused ? sound.play().catch(() => { play.disabled = true; all.textContent = "This browser can't play it, but it can still be sent"; }) : sound.pause()));
    const long = () => note.secs || (Number.isFinite(sound.duration) ? sound.duration : 0);
    const face = () => { play.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${sound.paused ? "M7 4.5v15l12-7.5z" : "M6 5h4v14H6zM14 5h4v14h-4z"}"/></svg>`; play.setAttribute("aria-label", sound.paused ? "Play recording" : "Pause"); };
    const move = () => { at.textContent = clock(sound.currentTime); const n = long() ? sound.currentTime / long() * BARS : 0; if (row) [...row.children].forEach((b, i) => b.classList.toggle("done", i < n)); };
    sound.onplay = sound.onpause = face; sound.ontimeupdate = move; sound.onended = () => { sound.currentTime = 0; face(); move(); };
    sound.onloadedmetadata = () => { if (!note.secs && long()) { note.secs = long(); all.textContent = clock(note.secs); } };
    if (row) row.onclick = (e) => { const r = row.getBoundingClientRect(); if (long()) { sound.currentTime = (e.clientX - r.left) / r.width * long(); move(); } };
    face();
    const again = el("div", { className: "again" });
    const ask = () => { again.replaceChildren(el("p", { textContent: "This one will be gone. Record again?" }), button("Yes, record again", "text", async () => { await drop(topic.id); note = null; before(); }), button("Keep it", "text", rest)); again.children[2].focus(); };
    const rest = () => again.replaceChildren(button(note.levels ? "Record again" : "Use another recording", "text", ask));
    rest();
    const grid = el("div", { className: "photos" });
    const fill = () => grid.replaceChildren(...photos.map((p, i) => { const b = button("", "photo", () => { photos.splice(i, 1); fill(); }); b.setAttribute("aria-label", `Remove photo ${i + 1}`); b.append(el("img", { src: p.url, alt: "", onerror() { this.remove(); } }), el("span", { textContent: "Remove" })); return b; }),
      photos.length < PICS ? button(photos.length ? "Add more" : "Add photos", "add", () => pick("image/*", true, (files) => { const big = files.some((f) => f.size > 15 * MB); photos.push(...files.filter((f) => f.type.startsWith("image/") && f.size && f.size <= 15 * MB).slice(0, PICS - photos.length).map((f) => ({ id: crypto.randomUUID(), file: f, url: url(f) }))); fill(); if (big) grid.append(alertLine("A photo over 15 MB was left out.")); })) : "");
    fill();
    draw("listen", [h1("Listen back"), soft(topic.title),
      el("div", { className: "player" }, el("div", { className: "row" }, play, row || el("p", { textContent: note.name || "Your recording" })), el("div", { className: "ends" }, at, all)), again,
      el("section", { className: "add-photos" }, el("h2", { textContent: "Photos" }), soft("Only if they help explain it."), grid), problem && alertLine(problem),
      acts(out && button("Sign in again", "main", signIn), button("Send to Taiyi", out ? "plain" : "main", send))]);
    player = sound;
  }

  // 4. sending, then sent
  async function send() {
    if (sending) return;
    sending = new AbortController();
    const signal = sending.signal, files = [{ blob: note.blob, type: note.type, path: `${client.slug}/${topic.id}/${note.id}.${note.ext}` }, ...photos.map((p) => ({ blob: p.file, type: p.file.type, path: `${client.slug}/${topic.id}/${p.id}.${/\/(png|webp|heic|heif|gif)/.exec(p.file.type)?.[1] || "jpg"}` }))];
    const total = files.reduce((s, f) => s + f.blob.size, 0), fillBar = el("i"), track = el("div", { className: "track" }, fillBar), pct = el("p", { className: "soft", textContent: "0% done" });
    track.setAttribute("role", "progressbar"); track.setAttribute("aria-label", "Sending"); track.setAttribute("aria-valuemin", "0"); track.setAttribute("aria-valuemax", "100");
    const show = (n) => { const v = Math.min(100, Math.round(n / total * 100)); fillBar.style.width = `${v}%`; track.setAttribute("aria-valuenow", v); pct.textContent = `${v}% done`; };
    draw("sending", [h1("Sending your recording"), soft(topic.title), el("div", { className: "player" }, track, pct), soft("Keep this page open until it finishes."), acts(button("Cancel", "plain", () => sending?.abort()))]);
    try {
      let gone = 0;
      const { data, error: lost } = await db.auth.getSession();
      if (!data?.session) throw Object.assign(new Error("no session"), { out: !lost && navigator.onLine });   // offline, the sign-in only looks lost
      for (const f of files) { await upload(data.session.access_token, f.path, f.blob, f.type, (n) => show(gone + Math.min(n, f.blob.size)), signal); gone += f.blob.size; show(gone); }
      const { error } = await db.rpc("send_recording", { for_topic: topic.id, file: files[0].path, secs: Math.round(note.secs || 0), pics: files.slice(1).map((f) => f.path) });
      if (error) throw error;
    } catch (e) {
      sending = null;
      if (closed) return;
      if (!e.stopped) console.error("voice note:", e.status || e.code || e.name, e.message);
      const where = safe ? "Your recording is kept on this device." : "Keep this page open, or the recording is lost.";
      if (e.stopped) return listen();
      if (e.closed || /not open/.test(e.message)) return listen("Taiyi has already started on this video. Message Taiyi to add something.");
      return e.out && safe ? listen(`You were signed out. ${where} Sign in again, then send it.`, true) : listen(`It didn't send. ${where} Check your internet, then try again.`);
    }
    sending = null; await drop(topic.id); note = null; photos = []; sent();
    const n = next[0];
    draw("sent", [h1("Sent to Taiyi"), soft("Taiyi writes the script from this, and will message you when it is ready to film."), button("Add something you forgot", "text", () => before()),
      n && el("section", { className: "left" }, el("h2", { textContent: next.length === 1 ? "One voice note left" : `${next.length} voice notes left` }), el("p", { textContent: n.title })),
      n ? acts(el("a", { className: "main go", href: `#/voice/${n.id}`, textContent: "Record the next one" }), el("a", { className: "plain go", href: "#/", textContent: "Back to Home" })) : acts(el("a", { className: "main go", href: "#/", textContent: "Back to Home" }))]);
  }

  const warn = (e) => { if (live || sending || (note && !safe)) e.preventDefault(); };
  addEventListener("beforeunload", warn);
  const old = await kept(topic.id);
  if (!still()) closed = true;   // they went somewhere else while this was opening
  else if (old?.blob?.size && old.ext) { note = old; safe = true; listen(); } else before();
  // leaving part-way keeps what was said, for next time
  return { close() { closed = true; removeEventListener("beforeunload", warn); live?.stop(); sending?.abort(); player?.pause(); urls.forEach((u) => URL.revokeObjectURL(u)); } };
}
