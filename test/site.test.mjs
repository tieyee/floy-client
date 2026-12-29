// The sign-in, walked in a real browser against the stand-in.
import { test, before, after } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import puppeteer from "puppeteer-core"; import { serve } from "./serve.mjs"; import { read } from "../site/film.js";
const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(fs.existsSync);
let s, browser; before(async () => { s = await serve(); browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }); }); after(async () => { await browser?.close(); s.close(); });
const fresh = async (path, size = [390, 844]) => { s.state.fail = ""; s.state.topics = null; const ctx = await browser.createBrowserContext(), p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(e.message)); p.on("console", (m) => /Content Security/.test(m.text()) && p.errors.push(m.text())); await p.setViewport({ width: size[0], height: size[1] }); await p.goto(s.base + path); await p.waitForSelector("h1"); return p; };
const h1 = (p) => p.$eval("h1", (e) => e.textContent), says = (p, t) => p.waitForFunction((t) => document.querySelector("#panel").innerText.includes(t), { timeout: 4000 }, t);
const home = (p, t) => p.waitForFunction((t) => !document.querySelector("#app").hidden && document.querySelector("#main")?.innerText.includes(t), { timeout: 4000 }, t);
const tap = (p, words) => p.evaluate((w) => [...document.querySelectorAll("button")].find((b) => b.textContent === w).click(), words);
const ask = async (p, mail) => { await p.$eval("#email", (e) => (e.value = "")); await p.type("#email", mail); await p.keyboard.press("Enter"); };

test("their name, then the link is asked for with no new accounts", async () => { const p = await fresh("/?c=demo"); assert.equal(await h1(p), "Demo Client"); s.calls.length = 0; await ask(p, " Demo@Example.com "); await says(p, "Check your email"); const c = s.calls.find((x) => x.path.endsWith("/otp")); assert.equal(c.sent.email, "demo@example.com"); assert.equal(c.sent.create_user, false); assert.match(decodeURIComponent(c.query), /redirect_to=http.*\?c=demo/); assert.deepEqual(p.errors, []); });
test("an unknown email looks exactly the same", async () => { const text = async (m) => { const p = await fresh("/?c=demo"); await ask(p, m); await says(p, "Check your email"); return (await p.$eval("#panel", (e) => e.innerText)).replace(m, "X").replace(/in \d+/, "in N"); }; assert.equal(await text("demo@example.com"), await text("nobody@example.com")); });
test("typing mistakes and trouble are explained, and the email is kept", async () => { const p = await fresh("/?c=demo"); await ask(p, " "); await says(p, "Type your email first"); await ask(p, "name@"); await says(p, "looks incomplete"); for (const [f, t] of [["many", "Too many tries"], ["broken", "didn't send"], ["down", "can't reach"]]) { s.state.fail = f; await ask(p, "demo@example.com"); await says(p, t); assert.equal(await p.$eval("#email", (e) => e.value), "demo@example.com"); assert.equal(await p.$eval("form .main", (e) => e.disabled), false); } });
test("opening the link does not spend it; tapping does, once", async () => { const p = await fresh("/?c=demo&token_hash=good"); s.calls.length = 0; await new Promise((r) => setTimeout(r, 300)); assert.equal(s.calls.some((c) => c.path.endsWith("/verify")), false); await tap(p, "Sign in"); await home(p, "Film by"); assert.equal(new URL(p.url()).search, "?c=demo"); await p.reload(); await home(p, "Film by"); await tap(p, "Sign out"); await p.waitForSelector("#email"); await p.goto(s.base + "/?c=demo&token_hash=good"); await says(p, "Your link works"); await tap(p, "Sign in"); await says(p, "That link has expired"); assert.doesNotMatch(p.url(), /token_hash/); });
test("Supabase's own expired link lands on the same screen", async () => { const p = await fresh("/?c=demo#error=access_denied&error_code=otp_expired&error_description=x"); assert.equal(await h1(p), "That link has expired"); });
test("signed in but not set up", async () => { const p = await fresh("/?c=demo"); s.state.used.clear(); s.state.fail = "norow"; await p.goto(s.base + "/?c=demo&token_hash=good"); await says(p, "Your link works"); await tap(p, "Sign in"); await says(p, "Not set up yet"); });
test("a new client gets blank frames, a pale colour stays readable, a wrong link names nobody", async () => { let p = await fresh("/?c=fresh"); await says(p, "Let's get started"); assert.match(await p.$eval(".row", (e) => e.innerText), /Your first video/); const c = await p.$eval(".main", (e) => getComputedStyle(e).backgroundColor); const [r, g, b] = c.match(/\d+/g).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); assert.ok(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5); p = await fresh("/?c=whoever"); assert.equal(await h1(p), "Sign in"); });
test("light and dark is remembered", async () => { const p = await fresh("/?c=demo"); const t = () => p.evaluate(() => document.documentElement.dataset.theme); const was = await t(); await p.click("#theme"); assert.notEqual(await t(), was); await p.reload(); await p.waitForSelector("h1"); assert.notEqual(await t(), was); });
test("nothing spills sideways, and the button is on screen", async () => { for (const size of [[320, 568], [390, 844], [768, 1024], [1280, 800], [1707, 900]]) { const p = await fresh("/?c=demo", size); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size + " spills"); assert.ok(await p.$eval(".main", (e) => e.getBoundingClientRect().bottom <= innerHeight), size + " button below the fold"); await p.close(); } });

const into = async (size) => { s.state.used.clear(); const p = await fresh("/?c=demo&token_hash=good", size); await tap(p, "Sign in"); await p.waitForFunction(() => document.querySelector("#main h1")); return p; };
test("Home: what is left, one next step, and every row opens its own page", async () => {
  const p = await into(); const text = await p.$eval("#main", (e) => e.innerText);
  assert.match(text, /5 things left/); assert.match(text, /Taiyi is working on one more video/); assert.doesNotMatch(text, /My whole setup/);
  assert.equal(await p.$eval(".go", (e) => e.getAttribute("href")), "#/check/t1"); assert.deepEqual(p.errors, []);
  await p.click('a[href="#/voice/t4"]'); await home(p, "The tool I stopped using"); await p.click(".back"); await home(p, "Film by");
  await p.reload(); await home(p, "Film by");
});
test("Home: a page that fails to load says so, and Try again works", async () => { const p = await into(); s.state.fail = "norows"; await p.reload(); await home(p, "didn't load"); s.state.fail = ""; await tap(p, "Try again"); await home(p, "Film by"); });
test("Home: a link opened on an inner page stays there, and signing out clears the screen", async () => { const p = await into(); await p.goto(s.base + "/?c=demo#/look"); await p.reload(); await home(p, "Your look"); await p.goto(s.base + "/?c=demo#/"); await home(p, "Film by"); await tap(p, "Sign out"); await p.waitForSelector("#email"); assert.equal(await p.$eval("#app", (e) => e.innerText.trim()), ""); assert.ok(await p.$eval("#theme", (e) => e.getBoundingClientRect().width > 0)); });
test("Home fits every screen", async () => { for (const size of [[320, 568], [390, 844], [900, 700], [1280, 800], [1707, 900]]) { const p = await into(size); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size + " spills"); assert.ok(await p.$eval(".go", (e) => { const b = e.getBoundingClientRect(), t = document.querySelector(".tabs").getBoundingClientRect(); return b.top >= 0 && b.bottom <= (t.height ? t.top : 1e9); }), size + " main button hidden"); await p.close(); } });
test("the covers move, on the phone and the computer", async () => { for (const [size, sel] of [[[390, 844], ".strip"], [[1280, 800], ".lane"]]) { const p = await fresh("/?c=demo", size); const at = () => p.$eval(sel, (e) => getComputedStyle(e).transform); const a = await at(); await new Promise((r) => setTimeout(r, 300)); assert.notEqual(await at(), a); } });

const S = { lines: ["Read your laptop.", "Lift your kopi and drink."], length: "About 10 seconds", how: "Sitting, phone propped up", height: "Phone at eye level", note: "No talking in this one.", link: "https://tieyee.github.io/floy-film/film.html#1." + "a".repeat(420) };
test("only our own camera page is ever opened", () => { assert.equal(read({ ...S, link: "https://evil.example/#1.x" }), null); assert.equal(read({ ...S, link: "javascript:alert(1)" }), null); assert.equal(read({ ...S, lines: [] }), null); assert.equal(read(null), null); assert.equal(read({ ...S, picture: "https://x.example/a.jpg" }).picture, ""); assert.equal(read(S).lines.length, 2); });
test("Script: words, how to film, and the camera; a code instead on a computer", async () => {
  for (const [size, phone] of [[[320, 568], true], [[390, 844], true], [[900, 700], false], [[1280, 800], false]]) {
    s.state.script = S; const p = await into(size); await p.click('a[href="#/film/t5"]'); await home(p, "Lift your kopi"); assert.equal(await p.evaluate(() => document.title), "One question I ask every client, Demo Client");
    const seen = (q) => p.$eval(q, (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.top >= 0 && b.bottom <= innerHeight; }).catch(() => false);
    assert.equal(await seen("a.go"), phone, size + " button"); assert.equal(await p.$eval(".code", (e) => e.getBoundingClientRect().width > 0), !phone); assert.equal(await p.$eval("a.go", (e) => e.href), S.link);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size + " spills"); assert.deepEqual(p.errors, []);
    await p.click(".back"); await home(p, "Film by"); assert.equal(await p.$eval("#app", (e) => e.classList.contains("filming")), false); await p.close();
  }
});
test("Script: the drawings of what to film, a line under each, on the phone and the computer", async () => {
  const src = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  assert.deepEqual(read({ ...S, pictures: [{ src: "https://x.example/a.png", does: "no" }, { src, does: "Stands" }] }).pictures, [{ src, does: "Stands" }]);
  s.state.script = { ...S, picture: src, pictures: ["Start: stands by the boxes", "Then: carries one out", "Closes the door"].map((does) => ({ src, does })) };
  for (const size of [[320, 568], [390, 844], [900, 700], [1280, 800]]) {
    const p = await into(size); await p.click('a[href="#/film/t5"]'); await home(p, "carries one out"); assert.equal(await p.$$eval(".drawn img", (x) => x.length), 3); assert.equal(await p.$(".how"), null);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size + " spills"); assert.deepEqual(p.errors, []); await p.close();
  }
  s.state.script = S;
});
test("Script: the caption is shown whole and one tap copies it", async () => {
  s.state.script = { ...S, caption: "Three things to check 👇\nYour loan.\nYour cash." };
  for (const size of [[320, 568], [1280, 800]]) {
    const p = await into(size); await p.click('a[href="#/film/t5"]'); await home(p, "Your cash.");
    await p.evaluate(() => { window.got = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => (window.got = t) }, configurable: true }); });
    await tap(p, "Copy"); await home(p, "Copied"); assert.equal(await p.evaluate(() => window.got), s.state.script.caption);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size + " spills"); assert.deepEqual(p.errors, []); await p.close();
  }
  s.state.script = S; const p = await into(); await p.click('a[href="#/film/t5"]'); await home(p, "Lift your kopi"); assert.equal(await p.$(".cap"), null); await p.close();
});
test("Script: not ready, and failing to load, both say so", async () => {
  s.state.script = null; const p = await into(); await p.click('a[href="#/film/t5"]'); await home(p, "still getting this script ready"); await p.click(".backlink"); await home(p, "Film by");
  s.state.fail = "noscript"; await p.click('a[href="#/film/t5"]'); await home(p, "The script didn't load"); s.state.fail = ""; s.state.script = S; await tap(p, "Try again"); await home(p, "Lift your kopi");
});

// ---- voice notes, with Edge's pretend microphone ----
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), ups = () => s.calls.filter((c) => c.size), hand = () => s.calls.filter((c) => c.path.endsWith("/send_recording"));
const toVoice = async (size, id = "t3") => { const p = await into(size); s.calls.length = 0; await p.click(`a[href="#/voice/${id}"]`); await home(p, "Start recording"); return p; };
const record = async (p, ms = 1600) => { await tap(p, "Start recording"); await home(p, "Done"); await wait(ms); await tap(p, "Done"); await home(p, "Listen back"); };
test("Voice: record, pause, listen back, send, then straight on to the next one", async () => {
  const p = await toVoice(); const text = await p.$eval("#main", (e) => e.innerText); assert.match(text, /Say what is wrong/); assert.match(text, /HDB owners moving/); assert.match(text, /Voice note 3 of 6/);
  await tap(p, "Start recording"); await home(p, "Done"); await wait(1300); await tap(p, "Pause"); await home(p, "Paused"); const t = () => p.$eval(".time", (e) => e.textContent), was = await t(); await wait(1200); assert.equal(await t(), was); assert.match(was, /^0:01/);
  assert.ok(await p.$$eval(".bars i", (b) => b.some((x) => parseFloat(x.style.height) > 5)), "the bars move");
  await tap(p, "Continue"); await wait(1200); await tap(p, "Done"); await home(p, "Listen back"); await p.click(".play"); await p.waitForFunction(() => document.querySelector(".play").ariaLabel === "Pause"); await wait(500); assert.deepEqual(p.errors, []);
  await tap(p, "Send to Taiyi"); await home(p, "Sent to Taiyi"); assert.equal(ups().length, 1); assert.ok(ups()[0].size > 1000); assert.match(ups()[0].type, /^audio\//); assert.match(ups()[0].path, /voice\/demo\/t3\/[\w-]+\.(m4a|webm)$/); assert.match(ups()[0].auth, /^Bearer /);
  assert.equal(hand()[0].sent.for_topic, "t3"); assert.ok(ups()[0].path.endsWith(hand()[0].sent.file)); assert.ok(hand()[0].sent.secs >= 2);
  await home(p, "One voice note left"); await p.click('a[href="#/voice/t4"]'); await home(p, "Start recording"); assert.equal(await h1(p), "The tool I stopped using"); await p.click(".back"); await home(p, "4 things left"); assert.deepEqual(p.errors, []);
});
test("Voice: a failed send keeps the recording, through a reload too, and the retry sends the same file", async () => {
  for (const f of ["noupload", "norecord"]) { const p = await toVoice(); await record(p); s.state.fail = f; await tap(p, "Send to Taiyi"); await home(p, "It didn't send"); s.state.fail = ""; await p.reload(); await home(p, "Listen back"); await tap(p, "Send to Taiyi"); await home(p, "Sent to Taiyi"); assert.equal(new Set(ups().map((c) => c.path)).size, 1); await p.close(); }
});
test("Voice: leaving part-way keeps it; recording again asks first; signing out clears it", async () => {
  const p = await toVoice(); await tap(p, "Start recording"); await home(p, "Done"); await wait(1600); await p.click(".back"); await home(p, "Film by"); await wait(300); await p.click('a[href="#/voice/t3"]'); await home(p, "Listen back");
  await tap(p, "Record again"); await home(p, "will be gone"); await tap(p, "Keep it"); assert.match(await p.$eval("#main", (e) => e.innerText), /Listen back/); await p.click(".back"); await home(p, "not sent yet"); await tap(p, "Sign out"); await home(p, "isn't sent yet"); await tap(p, "Sign out and delete it"); await p.waitForSelector("#email");
  s.state.used.clear(); await p.goto(s.base + "/?c=demo&token_hash=good"); await says(p, "Your link works"); await tap(p, "Sign in"); await home(p, "Film by"); await p.click('a[href="#/voice/t3"]'); await home(p, "Start recording");
});
test("Voice: an uploaded file and photos go too; the wrong kind is refused", async () => {
  const p = await toVoice(); fs.mkdirSync("test/tmp", { recursive: true }); fs.writeFileSync("test/tmp/New Recording 12.m4a", Buffer.alloc(5000, 1)); fs.writeFileSync("test/tmp/a.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")); fs.writeFileSync("test/tmp/x.pdf", "x");
  const choose = async (words, f) => { const [c] = await Promise.all([p.waitForFileChooser(), tap(p, words)]); await c.accept([f]); };
  await choose("Upload a recording", "test/tmp/x.pdf"); await home(p, "isn't a sound recording"); await choose("Upload a recording", "test/tmp/New Recording 12.m4a"); await home(p, "New Recording 12"); await choose("Add photos", "test/tmp/a.png"); await home(p, "Remove"); await tap(p, "Send to Taiyi"); await home(p, "Sent to Taiyi");
  assert.deepEqual(ups().map((c) => c.type), ["audio/mp4", "image/png"]); assert.equal(hand()[0].sent.pics.length, 1); fs.rmSync("test/tmp", { recursive: true }); assert.deepEqual(p.errors, []);
});
test("Voice: a blocked microphone says what to do", async () => { const p = await toVoice(); await p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }; }); await tap(p, "Start recording"); await home(p, "Your microphone is blocked"); });
test("Voice fits every screen, with the buttons in reach", async () => {
  for (const size of [[320, 568], [390, 844], [900, 700], [1280, 800]]) { const p = await toVoice(size); const ok = async (n) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size} ${n} spills`); assert.ok(await p.$eval("#main .main", (e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }), `${size} ${n} button hidden`); }; await ok("before"); await tap(p, "Start recording"); await home(p, "Done"); await ok("recording"); await wait(1300); await tap(p, "Done"); await home(p, "Listen back"); if (size[0] < 900) await ok("listen"); await p.close(); }
});
test("Home says Record by when that is the date", async () => { s.state.recordBy = true; const p = await into(); await home(p, "Record by"); s.state.recordBy = false; });

test("Voice: a microphone that dies part-way keeps what was said", async () => { const p = await toVoice(); await p.evaluate(() => { const R = MediaRecorder; window.MediaRecorder = class extends R { constructor(...a) { super(...a); window.rec = this; } }; window.MediaRecorder.isTypeSupported = R.isTypeSupported.bind(R); }); await tap(p, "Start recording"); await home(p, "Done"); await wait(1700); await p.evaluate(() => window.rec.stop()); await home(p, "Listen back"); assert.match(await p.$eval(".ends", (e) => e.innerText), /0:01/); });
test("Voice: a recorder that won't start says so and can be tried again", async () => { const p = await toVoice(); await p.evaluate(() => { MediaRecorder.prototype.start = () => { throw new DOMException("no", "NotSupportedError"); }; }); await tap(p, "Start recording"); await home(p, "didn't start"); assert.equal(await p.$eval("#main .main", (b) => b.disabled), false); });
test("Voice: something added later can still be sent after leaving; a closed video says so", async () => {
  const p = await toVoice(); await record(p); await tap(p, "Send to Taiyi"); await home(p, "Sent to Taiyi"); await tap(p, "Add something you forgot"); await record(p); s.state.fail = "closed"; await tap(p, "Send to Taiyi"); await home(p, "already started on this video"); s.state.fail = "";
  await p.click(".back"); await home(p, "Recorded, not sent yet"); await p.click('a[href="#/voice/t3"]'); await home(p, "Listen back"); await tap(p, "Send to Taiyi"); await home(p, "Sent to Taiyi");
});
test("Voice: pressing Back while it opens stays on Home; an unsaved recording says to keep the page open", async () => {
  const p = await into(); await p.evaluate(() => { location.hash = "#/voice/t3"; setTimeout(() => { location.hash = "#/"; }, 0); }); await wait(500); assert.match(await p.$eval("#main", (e) => e.innerText), /Film by/); await p.close();
  const q = await toVoice(); await q.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new Error("full"); }; }); await record(q); s.state.fail = "noupload"; await tap(q, "Send to Taiyi"); await home(q, "Keep this page open, or"); s.state.fail = "";
});
