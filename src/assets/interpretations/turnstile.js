let apiPromise;
export function loadTurnstileApi() {
  if (globalThis.turnstile?.render && globalThis.turnstile?.reset) return Promise.resolve(globalThis.turnstile);
  if (!apiPromise) apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    const fail = () => { clearTimeout(timer); script.remove(); reject(new Error("Turnstile unavailable")); };
    const timer = setTimeout(fail, 15000);
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      if (globalThis.turnstile?.render && globalThis.turnstile?.reset) resolve(globalThis.turnstile);
      else fail();
    };
    document.head.append(script);
  }).catch(error => { apiPromise = undefined; throw error; });
  return apiPromise;
}

export function createTurnstileChallenge({ container, siteKey, language, onState, load = loadTurnstileApi, now = Date.now }) {
  let token = "";
  let expiresAt = 0;
  let api;
  let widgetId = null;
  let initializing = false;
  const clear = state => { token = ""; expiresAt = 0; onState(state); };
  async function initialize() {
    if (!siteKey) { clear("unconfigured"); return; }
    if (initializing) return;
    initializing = true;
    clear("loading");
    try {
      api = await load();
      widgetId = api.render(container, {
        sitekey: siteKey, language, theme: "light", size: "compact", "response-field": false,
        retry: "never", "refresh-expired": "manual", "refresh-timeout": "manual",
        callback: value => {
          if (typeof value !== "string" || !value || value.length > 2048) { clear("failed"); return; }
          token = value;
          expiresAt = now() + 300000;
          onState("verified");
        },
        "expired-callback": () => clear("expired"),
        "error-callback": () => { clear("failed"); return true; },
        "timeout-callback": () => clear("expired"),
        "unsupported-callback": () => clear("failed")
      });
      if (widgetId === undefined || widgetId === null) { widgetId = null; clear("failed"); }
    } catch { clear("failed"); }
    finally { initializing = false; }
  }
  function getToken() {
    if (token && now() >= expiresAt) clear("expired");
    return token;
  }
  function reset() {
    clear("loading");
    if (api && widgetId !== null) {
      try { api.reset(widgetId); } catch { clear("failed"); }
    } else void initialize();
  }
  const ready = initialize();
  return {
    ready, getToken, reset,
    takeToken() { const value = getToken(); if (value) clear("loading"); return value; }
  };
}
