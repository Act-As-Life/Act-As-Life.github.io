(() => {
  "use strict";
  const key = "act-as-life-language";
  const links = Array.from(document.querySelectorAll("a[data-language]"));
  const supported = links.map(link => link.dataset.language);
  for (const link of links) {
    // Keep the query and anchor when switching to the same page in another language.
    link.href += window.location.search + window.location.hash;
    link.addEventListener("click", () => {
      try { window.localStorage.setItem(key, link.dataset.language); } catch { /* Links still work if storage is unavailable. */ }
    });
  }
  // Only the root chooses automatically. A direct language URL is always respected.
  if (window.location.pathname !== "/") return;
  let saved;
  try { saved = window.localStorage.getItem(key); } catch { /* Use the browser preference. */ }
  const preferred = (navigator.languages?.[0] || navigator.language || "en").toLowerCase().split("-")[0];
  const language = supported.includes(saved) ? saved : (supported.includes(preferred) ? preferred : "en");
  window.location.replace("/" + language + "/" + window.location.search + window.location.hash);
})();
