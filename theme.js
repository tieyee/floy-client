// Runs before the page is drawn, so it never flashes the wrong colours. First visit follows the phone; after that, their pick.
(() => {
  let pick = null;
  try { pick = localStorage.getItem("floy-theme"); } catch { /* private window: follow the phone */ }
  const dark = pick ? pick === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
