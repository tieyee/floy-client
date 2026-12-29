// The script page: what to say or do, the drawings of what to film (or one picture), then the camera page (../floy-film).
// On a computer there is a code to scan instead, because filming happens on the phone.
import { el, arrow } from "./ui.js";
import qrcode from "./vendor/qrcode.js";
const PAGE = "https://tieyee.github.io/floy-film/film.html#1.";
const words = (x) => (typeof x === "string" ? x.trim() : "");

// The row's script, or null when there is nothing to film from yet. Only our own camera page is ever opened.
export function read(s) {
  const lines = (Array.isArray(s?.lines) ? s.lines : []).map(words).filter(Boolean), link = words(s?.link);
  if (!lines.length || !link.startsWith(PAGE)) return null;
  const pictures = (Array.isArray(s.pictures) ? s.pictures : []).slice(0, 12).map((p) => ({ src: words(p?.src), does: words(p?.does) })).filter((p) => /^data:image\/(jpeg|png|webp);base64,/.test(p.src));
  const picture = /^data:image\/(jpeg|png|webp);base64,/.test(words(s.picture)) ? s.picture : "";
  return { lines, link, picture, pictures, length: words(s.length), how: words(s.how), height: words(s.height), note: words(s.note), caption: words(s.caption) };
}

function code(link) {
  const q = qrcode(0, "L"); q.addData(link); q.make();
  const n = q.getModuleCount(), ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  let d = ""; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  svg.setAttribute("viewBox", `0 0 ${n} ${n}`); svg.setAttribute("shape-rendering", "crispEdges"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Code that opens the filming page");
  path.setAttribute("d", d); path.setAttribute("fill", "#111"); svg.append(path);
  return el("div", { className: "code" }, svg);
}

// The words that go under the post, with one tap to take them to Instagram
function captionBox(text) {
  const copy = el("button", { type: "button", className: "copy", textContent: "Copy" });
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(text); copy.textContent = "Copied"; setTimeout(() => (copy.textContent = "Copy"), 2000); }
    catch { copy.textContent = "Press and hold the words to copy"; }
  };
  return el("section", { className: "cap" }, el("div", {}, el("h2", { textContent: "Caption" }), copy), el("p", { textContent: text }));
}

export function scriptPage(title, s) {
  return [
    el("div", { className: "bar" }, el("a", { href: "#/", className: "back" }, arrow("back"), "Home"), s.length && el("span", { className: "soft s", textContent: s.length })),
    el("h1", { className: "sr", textContent: title, tabIndex: -1 }),
    el("div", { className: "script" },
      el("div", { className: "say" }, ...s.lines.map((t) => el("p", { textContent: t })), s.note && el("p", { className: "note", textContent: s.note }), s.caption && captionBox(s.caption)),
      el("aside", {},
        s.pictures.length ? el("section", { className: "shots" }, el("p", { className: "soft", textContent: "Film it like this" }),
          el("div", { className: "drawn", tabIndex: 0, role: "group", ariaLabel: "Drawings of what to film" }, ...s.pictures.map((p) => el("figure", {}, el("img", { src: p.src, alt: "" }), el("figcaption", { textContent: p.does }))))) :
        (s.picture || s.how) && el("div", { className: "how" }, s.picture && el("img", { src: s.picture, alt: "How it should look" }),
          el("div", {}, el("p", { className: "soft", textContent: "Film it like this" }), s.how && el("p", { className: "way", textContent: s.how }), s.height && el("p", { textContent: s.height }))),
        el("section", { className: "scan" }, el("h2", { textContent: "Film on your phone" }), code(s.link), el("p", { className: "soft", textContent: "Point your phone camera at this. The script opens beside the lens." })))),
    el("a", { href: s.link, className: "main go", textContent: "Start filming" }),
  ];
}
