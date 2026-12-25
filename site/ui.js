// Small helpers every page uses.
export const $ = (s, from = document) => from.querySelector(s);
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null && k !== false)); return n; };
export const button = (words, kind, act) => el("button", { type: "button", className: kind, textContent: words, onclick: act });
export const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const PATHS = {
  next: '<path d="M9 5l7 7-7 7"/>', back: '<path d="M15 5l-7 7 7 7"/>',
};
export function arrow(name) { const s = el("span", { className: "arrow" }); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<svg viewBox="0 0 24 24">${PATHS[name]}</svg>`; return s; }   // our own fixed shapes only, never data
