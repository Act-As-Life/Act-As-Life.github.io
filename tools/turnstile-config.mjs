export const PASS_SITE_KEY = "1x00000000000000000000AA";
export const TEST_SITE_KEYS = [PASS_SITE_KEY, "2x00000000000000000000AB", "1x00000000000000000000BB", "2x00000000000000000000BB", "3x00000000000000000000FF"];

export function turnstileConfig(env = process.env) {
  const test = env.ELEVENTY_RUN_MODE === "serve" || env.TURNSTILE_MODE === "test";
  const siteKey = (test ? (env.TURNSTILE_TEST_SITE_KEY || PASS_SITE_KEY) : (env.TURNSTILE_SITE_KEY || "")).trim();
  if (test && !TEST_SITE_KEYS.includes(siteKey)) throw Error("Local development must use an official Turnstile test site key");
  if (!test && TEST_SITE_KEYS.includes(siteKey)) throw Error("Turnstile test keys must not be used in a production build");
  if (siteKey && !/^[A-Za-z0-9_-]+$/.test(siteKey)) throw Error("Invalid Turnstile site key format");
  return { siteKey, mode: test ? "test" : "production" };
}
