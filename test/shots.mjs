// Pictures of every screen, for looking at. node test/shots.mjs <folder of jpgs>
import fs from "node:fs"; import puppeteer from "puppeteer-core"; import { serve } from "./serve.mjs";
const dir = process.argv[2], s = await serve(0, { dir, demo: fs.readdirSync(dir).filter((f) => /\.jpg$/.test(f)).map((f) => `/real/${f}`) });
fs.mkdirSync("test/shots", { recursive: true });
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
const one = async (name, path, size, theme, act) => { const c = await b.createBrowserContext(), p = await c.newPage(); await p.setViewport({ width: size[0], height: size[1] }); await p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]); await p.goto(s.base + path, { waitUntil: "networkidle0" }); await p.evaluate(() => document.fonts.ready); if (act) { await act(p); await new Promise((r) => setTimeout(r, 400)); } await p.screenshot({ path: `test/shots/${name}.png` }); await c.close(); };
const P = [390, 844], C = [1280, 800], go = (hash = "") => async (p) => { s.state.used.clear(); await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Sign in").click()); await p.waitForSelector("#main h1"); if (hash) await p.evaluate((h) => { location.hash = h; }, hash); await new Promise((r) => setTimeout(r, 500)); };
const T = "/?c=demo&token_hash=good";
await one("p1", "/?c=demo", P, "light"); await one("p2", T, P, "light", go()); await one("p3", T, P, "dark", go()); await one("p4", T, P, "light", go("#/voice/t3")); await one("c1", T, C, "light", go()); await one("c2", T, C, "dark", go());
s.state.topics = [s.T("v", "The tool I stopped using", "voice", 1), s.T("e", "x", "editing", 2)]; await one("c3", T, C, "light", go()); await one("p5", T, P, "light", go());
s.state.topics = [s.T("e", "x", "editing", 2)]; await one("p6", T, P, "light", go());
await b.close(); s.close();
