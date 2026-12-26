// Pictures of the voice note page, for looking at. node test/shots-voice.mjs
import puppeteer from "puppeteer-core"; import { serve } from "./serve.mjs";
const s = await serve(), b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const tap = (p, w) => p.evaluate((w) => [...document.querySelectorAll("button")].find((b) => b.textContent === w).click(), w), has = (p, w) => p.waitForFunction((w) => document.querySelector("#main")?.innerText.includes(w), { timeout: 5000 }, w), wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const [name, size, theme] of [["p", [390, 844], "light"], ["d", [390, 844], "dark"], ["c", [1280, 800], "light"]]) {
  s.state.used.clear(); s.state.topics = null;
  const c = await b.createBrowserContext(), p = await c.newPage(); await p.setViewport({ width: size[0], height: size[1] }); await p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
  const shot = (n) => p.screenshot({ path: `test/shots/voice-${name}-${n}.png` });
  await p.goto(s.base + "/?c=demo&token_hash=good"); await p.waitForSelector("h1"); await tap(p, "Sign in"); await p.waitForSelector("#main h1"); await p.evaluate(() => { location.hash = "#/voice/t3"; });
  await has(p, "Start recording"); await wait(300); await shot("1-before"); await tap(p, "Start recording"); await has(p, "Done"); await wait(5500); await shot("2-recording"); await tap(p, "Done"); await has(p, "Listen back"); await wait(300); await shot("3-listen"); await tap(p, "Send to Taiyi"); await has(p, "Sent to Taiyi"); await wait(300); await shot("4-sent"); await c.close();
}
await b.close(); s.close();
