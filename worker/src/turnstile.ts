import type { Env } from "./types.ts";
import type { Fetcher } from "./github.ts";
import { ApiError } from "./errors.ts";

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const testSecrets = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA"
]);

export async function verifyTurnstile(token: string, requestUrl: string, env: Env, fetcher: Fetcher): Promise<void> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) throw new ApiError(503, "turnstile_not_configured");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(requestUrl).hostname);
  const localTest = loopback && env.TURNSTILE_TEST_MODE === "true" && testSecrets.has(secret);
  if (testSecrets.has(secret) && !localTest) throw new ApiError(503, "turnstile_not_configured");
  const expectedHostname = localTest ? "example.com" : env.TURNSTILE_EXPECTED_HOSTNAME?.trim().toLowerCase();
  if (!expectedHostname || !/^[a-z0-9.-]+$/.test(expectedHostname)) throw new ApiError(503, "turnstile_not_configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetcher(SITEVERIFY_URL, {
      method: "POST", redirect: "manual", signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token })
    });
    if (response.status !== 200) throw new ApiError(502, "turnstile_unavailable");
    const result: unknown = await response.json();
    if (typeof result !== "object" || result === null || !("success" in result) || typeof result.success !== "boolean") throw new ApiError(502, "turnstile_unavailable");
    if (result.success !== true || !("hostname" in result) || typeof result.hostname !== "string" || result.hostname.toLowerCase() !== expectedHostname) throw new ApiError(403, "turnstile_failed");
  } catch (error) {
    // Neither token, secret, upstream error body nor exception text may enter diagnostics.
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, "turnstile_unavailable");
  } finally { clearTimeout(timer); }
}
