import test from "node:test";
import assert from "node:assert/strict";
import { createTurnstileChallenge } from "../src/assets/interpretations/turnstile.js";
import { buildInterpretationData, previewInterpretationData } from "../src/assets/interpretations/data.js";
import { turnstileConfig, PASS_SITE_KEY } from "./turnstile-config.mjs";

function widget(overrides = {}) {
  const states = [];
  let options;
  let resets = 0;
  let clock = 0;
  const api = { render(_container, config) { options = config; return "widget-id"; }, reset(id) { assert.equal(id, "widget-id"); resets++; } };
  const challenge = createTurnstileChallenge({ container: {}, siteKey: PASS_SITE_KEY, language: "sv", onState: state => states.push(state), load: async () => api, now: () => clock, ...overrides });
  return { challenge, states, options: () => options, resets: () => resets, time: value => { clock = value; } };
}

test("local development uses official public test keys and production has no test fallback", () => {
  assert.deepEqual(turnstileConfig({ ELEVENTY_RUN_MODE: "serve" }), { mode: "test", siteKey: PASS_SITE_KEY });
  assert.equal(turnstileConfig({ ELEVENTY_RUN_MODE: "serve", TURNSTILE_SITE_KEY: "production-key" }).siteKey, PASS_SITE_KEY);
  assert.equal(turnstileConfig({}).siteKey, "");
  assert.equal(turnstileConfig({ TURNSTILE_SITE_KEY: "public-production-key" }).siteKey, "public-production-key");
  assert.throws(() => turnstileConfig({ TURNSTILE_SITE_KEY: PASS_SITE_KEY }));
  assert.throws(() => turnstileConfig({ TURNSTILE_MODE: "test", TURNSTILE_TEST_SITE_KEY: "real-production-key" }));
});

test("widget language, appearance and token storage match the form", async () => {
  const w = widget(); await w.challenge.ready;
  assert.equal(w.options().language, "sv");
  assert.equal(w.options().theme, "light");
  assert.equal(w.options().size, "compact");
  assert.equal(w.options()["response-field"], false);
  assert.equal(w.challenge.getToken(), "");
  w.options().callback("private-test-token");
  assert.equal(w.challenge.getToken(), "private-test-token");
  assert.equal(w.states.at(-1), "verified");
  assert.ok(!JSON.stringify(w.states).includes("private-test-token"));
});

test("tokens are discarded on vendor expiry and on local age checks", async () => {
  const w = widget(); await w.challenge.ready;
  w.options().callback("old-token");
  w.options()["expired-callback"]();
  assert.equal(w.challenge.getToken(), "");
  assert.equal(w.states.at(-1), "expired");
  w.options().callback("another-token");
  w.time(300000);
  assert.equal(w.challenge.getToken(), "");
});

test("failed verification and interactive timeout discard the token and permit a fresh attempt", async () => {
  const w = widget(); await w.challenge.ready;
  w.options().callback("old-token");
  w.options()["error-callback"]("opaque-error-code");
  assert.equal(w.challenge.getToken(), "");
  assert.equal(w.states.at(-1), "failed");
  w.challenge.reset();
  assert.equal(w.resets(), 1);
  w.options().callback("new-token");
  assert.equal(w.challenge.takeToken(), "new-token");
  assert.equal(w.challenge.takeToken(), "");
  w.options()["timeout-callback"]();
  assert.equal(w.states.at(-1), "expired");
});

test("missing configuration and failed API loading cannot mint a token", async () => {
  const missing = widget({ siteKey: "" }); await missing.challenge.ready;
  assert.equal(missing.states.at(-1), "unconfigured");
  assert.equal(missing.challenge.getToken(), "");
  const failed = widget({ load: async () => { throw Error("No network"); } }); await failed.challenge.ready;
  assert.equal(failed.states.at(-1), "failed");
  assert.equal(failed.challenge.getToken(), "");
});

test("schemaVersion 1 carries a separate token but console preview never contains it", () => {
  const script = { id: "aal-script-0001", originalLanguage: "en", interfaceLanguage: "sv" };
  const draft = { title: "A reading", videoUrl: "https://video.example.test/1", languageTags: "en", noDialogue: false, credits: [{ name: "Test", role: "actor", character: "A" }], description: "", email: "test@example.test", shareRecording: true, publishCredits: true };
  const payload = buildInterpretationData(draft, script, "private-turnstile-token");
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.turnstileToken, "private-turnstile-token");
  assert.equal(previewInterpretationData(payload).turnstileToken, "[REDACTED]");
  assert.ok(!JSON.stringify(previewInterpretationData(payload)).includes("private-turnstile-token"));
  assert.throws(() => buildInterpretationData(draft, script, ""));
});
