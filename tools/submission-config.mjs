export const LOCAL_ENDPOINT = "http://127.0.0.1:8787/api/submit-interpretation";

export function submissionConfig(env = process.env, kind = "interpretation") {
  const path = "/api/submit-" + kind;
  const development = env.ELEVENTY_RUN_MODE === "serve";
  const configured = kind === "manuscript" ? (env.MANUSCRIPT_API_ENDPOINT ?? env.INTERPRETATION_API_ENDPOINT?.replace(/\/api\/submit-interpretation$/, path)) : env.INTERPRETATION_API_ENDPOINT;
  const endpoint = (configured ?? (development ? "http://127.0.0.1:8787" + path : "")).trim();
  if (!endpoint) return { endpoint: "", local: false };
  let url;
  try { url = new URL(endpoint); } catch { throw Error("Invalid interpretation API endpoint"); }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== path ||
      !["http:", "https:"].includes(url.protocol) || (url.protocol === "http:" && !local) ||
      (local && !development && env.TURNSTILE_MODE !== "test")) throw Error("Unsafe interpretation API endpoint configuration");
  return { endpoint: url.href, local };
}
