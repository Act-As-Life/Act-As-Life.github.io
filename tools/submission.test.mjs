import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { submissionConfig, LOCAL_ENDPOINT } from "./submission-config.mjs";
import { submitInterpretation, SubmissionError } from "../src/assets/interpretations/submission.js";
import { createSubmissionController } from "../src/assets/interpretations/submission-controller.js";

const id = "b48d37c0-61a6-4c0e-afdc-7a41d9b03624";
const payload = { schemaVersion: 1, turnstileToken: "actual-unmasked-test-token", privateContact: { email: "test@example.test" } };
const reply = (status, data) => new Response(JSON.stringify(data), { status });
const rejectsKey = (promise, key) => assert.rejects(promise, error => error instanceof SubmissionError && error.key === key);

test("endpoint defaults to the local Worker only in serve mode; production remains blocked", () => {
  assert.deepEqual(submissionConfig({}), { endpoint: "", local: false });
  assert.deepEqual(submissionConfig({ ELEVENTY_RUN_MODE: "serve" }), { endpoint: LOCAL_ENDPOINT, local: true });
  assert.equal(submissionConfig({ ELEVENTY_RUN_MODE: "serve", INTERPRETATION_API_ENDPOINT: "" }).endpoint, "");
  assert.equal(submissionConfig({ INTERPRETATION_API_ENDPOINT: "https://api.example.test/api/submit-interpretation" }).local, false);
  assert.equal(submissionConfig({ TURNSTILE_MODE: "test", INTERPRETATION_API_ENDPOINT: LOCAL_ENDPOINT }).endpoint, LOCAL_ENDPOINT);
  for (const endpoint of [LOCAL_ENDPOINT, "http://api.example.test/api/submit-interpretation", "javascript:alert(1)", "https://user:password@api.example.test/api/submit-interpretation", "https://api.example.test/wrong", "https://api.example.test/api/submit-interpretation?token=secret", "https://api.example.test/api/submit-interpretation#fragment"]) assert.throws(() => submissionConfig({ INTERPRETATION_API_ENDPOINT: endpoint }));
});

test("transport POSTs the complete unmasked payload with browser CORS and no credentials", async () => {
  let count = 0;
  const result = await submitInterpretation(LOCAL_ENDPOINT, payload, { fetcher: async (url, options) => {
    count++;
    assert.equal(url, LOCAL_ENDPOINT);
    assert.equal(options.method, "POST");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.equal(options.mode, "cors"); assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error"); assert.equal(options.cache, "no-store");
    assert.deepEqual(JSON.parse(options.body), payload);
    assert.ok(options.signal instanceof AbortSignal);
    return reply(201, { submissionId: id });
  } });
  assert.equal(result, id); assert.equal(count, 1);
});

test("only a confirmed 201 and a valid submission UUID count as success", async () => {
  for (const response of [reply(200, { submissionId: id }), reply(201, {}), reply(201, { submissionId: "<unsafe>" }), new Response("broken", { status: 201 })]) {
    await rejectsKey(submitInterpretation(LOCAL_ENDPOINT, payload, { fetcher: async () => response }), "unconfirmed");
  }
});

test("API failures map to safe translation keys without exposing upstream text or form data", async () => {
  for (const [status, code, key] of [[422,"validation_failed","validation"],[413,"payload_too_large","tooLarge"],[403,"turnstile_failed","turnstile"],[403,"origin_not_allowed","origin"],[503,"service_not_configured","unavailable"],[502,"turnstile_unavailable","verificationUnavailable"],[502,"github_unavailable","unconfirmed"],[504,"github_timeout","unconfirmed"],[500,"internal_error","unconfirmed"]]) {
    await rejectsKey(submitInterpretation(LOCAL_ENDPOINT, payload, { fetcher: async () => reply(status, { error: { code, message: "private upstream details" } }) }), key);
  }
});

test("network failures, CORS errors and timeout never automatically retry or claim rejection", async () => {
  let calls = 0;
  await rejectsKey(submitInterpretation(LOCAL_ENDPOINT, payload, { fetcher: async () => { calls++; throw Error("sensitive network text"); } }), "unconfirmed");
  assert.equal(calls, 1);
  await rejectsKey(submitInterpretation(LOCAL_ENDPOINT, payload, { timeout: 1, fetcher: async (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(Error("timeout")), { once: true })) }), "unconfirmed");
  await rejectsKey(submitInterpretation("", payload, { fetcher: async () => assert.fail("No endpoint must make no request") }), "notConfigured");
});

function flow(send) {
  let token = "first-token", resets = 0;
  const draft = { title: "A reading", videoUrl: "https://video.example.test/1", languageTags: "sv, en", noDialogue: false, credits: [{ rowId: "1", name: "Test", role: "actor", character: "A" }], description: "Test description", email: "test@example.test", shareRecording: true, publishCredits: true };
  const events = [], sent = [];
  const options = { endpoint: LOCAL_ENDPOINT, script: { id: "aal-script-0001", originalLanguage: "en", interfaceLanguage: "sv" },
    challenge: { getToken: () => token, takeToken: () => { const current = token; token = ""; return current; }, reset: () => { token = ""; resets++; } },
    readDraft: () => structuredClone(draft), onValidation: errors => events.push(["validation", errors]), onPending: pending => events.push(["pending", pending]),
    onSuccess: value => events.push(["success", value]), onError: key => events.push(["error", key]),
    send: async (url, body) => { sent.push({ url, body }); return send(url, body); }
  };
  return { options, draft, events, sent, resets: () => resets, token: value => { token = value; }, controller: createSubmissionController(options) };
}

test("duplicate submit events while pending send exactly once and succeed only after confirmation", async () => {
  let finish;
  const f = flow(() => new Promise(resolve => { finish = resolve; }));
  const first = f.controller.submit();
  assert.equal(f.controller.pending, true);
  await f.controller.submit();
  assert.equal(f.sent.length, 1); assert.equal(f.sent[0].body.turnstileToken, "first-token");
  assert.ok(!f.events.some(([name]) => name === "success"));
  finish(id); await first;
  assert.equal(f.controller.pending, false); assert.equal(f.resets(), 1);
  assert.deepEqual(f.events.slice(-2), [["pending", false], ["success", id]]);
});

test("failed submission preserves the draft and requires a fresh token before a manual retry", async () => {
  let calls = 0;
  const f = flow(async () => { if (++calls === 1) throw new SubmissionError("turnstile"); return id; });
  const before = structuredClone(f.draft);
  await f.controller.submit();
  assert.equal(f.controller.pending, false); assert.deepEqual(f.draft, before); assert.equal(f.resets(), 1);
  assert.ok(f.events.some(([name,key]) => name === "error" && key === "turnstile"));
  await f.controller.submit(); assert.equal(f.sent.length, 1);
  f.token("fresh-token"); await f.controller.submit();
  assert.equal(f.sent.length, 2); assert.equal(f.sent[1].body.turnstileToken, "fresh-token");
  assert.deepEqual(f.events.at(-1), ["success", id]);
});

test("existing form validation and missing endpoint prevent token consumption and all API calls", async () => {
  const f = flow(async () => assert.fail("Invalid form must not send"));
  f.draft.email = "invalid"; await f.controller.submit();
  assert.equal(f.sent.length, 0); assert.equal(f.resets(), 0);
  assert.ok(f.events[0][1].some(error => error.key === "email"));
  const blocked = createSubmissionController({ ...f.options, endpoint: "" }); await blocked.submit();
  assert.deepEqual(f.events.at(-1), ["error", "notConfigured"]);
});

test("both translations cover every transport error and the form has no console logging", async () => {
  for (const locale of ["sv", "en"]) {
    const text = JSON.parse(await readFile(new URL("../src/_data/translations/" + locale + ".json", import.meta.url))).form;
    for (const key of ["notConfigured", "validation", "tooLarge", "turnstile", "origin", "unavailable", "verificationUnavailable", "unconfirmed"]) assert.ok(text.messages.submissionErrors[key]?.trim());
    assert.ok(text.messages.success.includes("{submissionId}"));
    assert.equal(text.check, locale === "sv" ? "Skicka in tolkning" : "Submit interpretation");
  }
  for (const file of ["form.js", "submission.js", "submission-controller.js", "data.js"]) assert.doesNotMatch(await readFile(new URL("../src/assets/interpretations/" + file, import.meta.url), "utf8"), /consoles*./);
});
