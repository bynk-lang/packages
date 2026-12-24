// Applies the reader's theme before first paint (loaded blocking in <head>,
// external so the CSP needs no inline script). Dark is the default; a choice
// made with the header's switch is remembered in this browser only.
(() => {
  const key = "bynk-theme";
  const root = document.documentElement;
  let saved = null;
  try { saved = localStorage.getItem(key); } catch {}
  root.dataset.theme = saved === "light" ? "light" : "dark";

  document.addEventListener("DOMContentLoaded", () => {
    const button = document.querySelector("[data-theme-switch]");
    if (!button) return;
    const sync = () => {
      // The button names the theme it switches to.
      const light = root.dataset.theme === "light";
      button.querySelector("[data-theme-label]").textContent = light ? "Dark theme" : "Light theme";
    };
    sync();
    button.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
      try { localStorage.setItem(key, root.dataset.theme); } catch {}
      sync();
    });
  });
})();
