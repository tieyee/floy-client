// Pictures of every screen, for looking at. node test/shots.mjs <folder of jpgs>
import fs from "node:fs"; import puppeteer from "puppeteer-core"; import { serve } from "./serve.mjs";
const dir = process.argv[2], s = await serve(0, { dir, demo: fs.readdirSync(dir).filter((f) => /\.jpg$/.test(f)).map((f) => `/real/${f}`) });
fs.mkdirSync("test/shots", { recursive: true });
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
const one = async (name, path, size, theme, act) => { const c = await b.createBrowserContext(), p = await c.newPage(); await p.setViewport({ width: size[0], height: size[1] }); await p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]); await p.goto(s.base + path, { waitUntil: "networkidle0" }); await p.evaluate(() => document.fonts.ready); if (act) { await act(p); await new Promise((r) => setTimeout(r, 400)); } await p.screenshot({ path: `test/shots/${name}.png` }); await c.close(); };
const P = [390, 844], C = [1280, 800], mail = (m) => async (p) => { await p.type("#email", m); await p.keyboard.press("Enter"); };
await Promise.all([one("p1", "/?c=demo", P, "light"), one("p2", "/?c=demo", P, "light", mail("name@")), one("p3", "/?c=demo", P, "light", mail("demo@example.com")), one("p4", "/?c=demo&token_hash=good", P, "dark"), one("p5", "/?c=demo#error=x", P, "dark"), one("p6", "/?c=fresh", P, "light"),
  one("c1", "/?c=demo", C, "light"), one("c2", "/?c=demo", C, "dark", mail("demo@example.com")), one("c3", "/?c=fresh", C, "light")]);
await b.close(); s.close();
