import test from "node:test";
import assert from "node:assert/strict";
import { createWorker } from "../src/index.ts";
import { issueBody } from "../src/github.ts";
import type { Fetcher } from "../src/github.ts";
import { validateSubmission } from "../src/validation.ts";
import { canonicalLanguageTag } from "../src/languages.ts";
import type { Env, ReceivedSubmission } from "../src/types.ts";
import { MAX_REQUEST_BYTES } from "../src/types.ts";
import fixture from "../examples/submission.json" with { type: "json" };

const env: Env = { GITHUB_TOKEN: "test-only-token", GITHUB_OWNER: "Act-As-Life", GITHUB_REPO: "submissions", ALLOWED_ORIGINS: "https://actaslife.org,http://localhost:8080,http://127.0.0.1:8080" };
const endpoint = "http://localhost:8787/api/submit-interpretation";
const json = (body: unknown, status = 200) => Response.json(body, { status });
function request(body: unknown = fixture, headers: HeadersInit = {}): Request {
  return new Request(endpoint, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}
function changed(path: string, value: unknown): unknown {
  const copy = structuredClone(fixture) as unknown as Record<string, unknown>;
  const parts = path.split(".");
  let node = copy;
  for (const part of parts.slice(0, -1)) node = node[part] as Record<string, unknown>;
  const key = parts.at(-1)!;
  if (value === undefined) delete node[key]; else node[key] = value;
  return copy;
}
function github(options: { metadataStatus?: number; issueStatus?: number; metadata?: unknown; throwNetwork?: boolean } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher: Fetcher = async (input, init) => {
    calls.push({ url: String(input), init });
    if (options.throwNetwork) throw Error("Sensitive internal error test@example.test test-only-token");
    if (init?.method !== "POST") return json(options.metadata ?? { private: true, visibility: "private", has_issues: true }, options.metadataStatus ?? 200);
    return json({ id: 123, html_url: "https://github.com/private/issue", message: "Internal test@example.test test-only-token" }, options.issueStatus ?? 201);
  };
  return { calls, worker: createWorker(fetcher) };
}

test("valid schemaVersion 1 creates one private GitHub issue with UUID, UTC date and complete JSON", async () => {
  const { worker, calls } = github();
  const response = await worker.fetch(request(fixture, { Origin: "https://actaslife.org" }), env);
  assert.equal(response.status, 201);
  const result = await response.json() as { submissionId: string };
  assert.deepEqual(Object.keys(result), ["submissionId"]);
  assert.match(result.submissionId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://actaslife.org");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.url, "https://api.github.com/repos/Act-As-Life/submissions");
  assert.equal(calls[1]!.url, "https://api.github.com/repos/Act-As-Life/submissions/issues");
  assert.equal(calls[1]!.init?.redirect, "error");
  assert.equal(new Headers(calls[1]!.init?.headers).get("Authorization"), "Bearer test-only-token");
  const issue = JSON.parse(String(calls[1]!.init?.body)) as { title: string; body: string };
  assert.ok(issue.title.includes(fixture.interpretation.title));
  assert.ok(issue.body.includes("Private contact — do not publish"));
  assert.ok(issue.body.includes(fixture.privateContact.email));
  const structured = JSON.parse(issue.body.split("Complete structured JSON (schemaVersion 1)\n\n")[1]!.split("\n").slice(1, -1).join("\n")) as ReceivedSubmission;
  assert.equal(structured.submissionId, result.submissionId);
  assert.match(structured.submittedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(Math.abs(Date.now() - Date.parse(structured.submittedAt)) < 5000);
  const { submissionId, submittedAt, ...original } = structured;
  assert.deepEqual(original, fixture);
});

test("each required field is checked, including strict types and required nested objects", async () => {
  for (const path of ["script", "script.id", "script.originalLanguage", "interfaceLanguage", "interpretation", "interpretation.title", "interpretation.videoUrl", "interpretation.languages", "interpretation.credits", "privateContact", "privateContact.email", "consent"]) {
    const { worker, calls } = github();
    const response = await worker.fetch(request(changed(path, undefined)), env);
    assert.equal(response.status, 422, path);
    assert.equal(calls.length, 0, path);
  }
  for (const value of [null, [], "test", 1]) assert.equal((await github().worker.fetch(request(value), env)).status, 422);
  assert.equal((await github().worker.fetch(request(changed("interpretation.title", 42)), env)).status, 422);
});

test("invalid video schemes, relative URLs and embedded credentials never reach GitHub", async () => {
  for (const url of ["javascript:alert(1)", "data:text/html,test", "/scene", "https:example.test", "ftp://example.test/scene", "https://user:password@video.example.test/"]) {
    const { worker, calls } = github();
    assert.equal((await worker.fetch(request(changed("interpretation.videoUrl", url)), env)).status, 422, url);
    assert.equal(calls.length, 0);
  }
});

test("both permissions must be present and boolean true", async () => {
  for (const path of ["consent.shareRecording", "consent.publishCredits"]) for (const value of [undefined, false, "true", 1]) {
    const { worker, calls } = github();
    assert.equal((await worker.fetch(request(changed(path, value)), env)).status, 422);
    assert.equal(calls.length, 0);
  }
});

test("unsupported or missing schemaVersion is rejected", async () => {
  for (const version of [undefined, 0, 2, "1", null]) assert.equal((await github().worker.fetch(request(changed("schemaVersion", version)), env)).status, 422);
});

test("script ID is allowlisted and original language must match the catalog", async () => {
  for (const [path, value] of [["script.id", "aal-script-unknown"], ["script.id", "__proto__"], ["script.originalLanguage", "sv"]]) assert.equal((await github().worker.fetch(request(changed(path as string, value)), env)).status, 422);
});

test("BCP 47 language tags are normalized and invalid combinations rejected", async () => {
  const normalized = validateSubmission(changed("interpretation.languages", ["SV-se", "en-GB", "sv-SE"]));
  assert.ok(normalized.ok);
  if (normalized.ok) assert.deepEqual(normalized.value.interpretation.languages, ["sv-SE", "en-GB"]);
  for (const tags of [[], ["sv_SE"], ["en--GB"], ["zxx", "en"], [null], Array(17).fill("en")]) assert.equal((await github().worker.fetch(request(changed("interpretation.languages", tags)), env)).status, 422);
  assert.equal((await github().worker.fetch(request(changed("interpretation.languages", ["zxx"])), env)).status, 201);
  for (const tag of ["x-stage", "i-klingon", "sr-Latn", "en-GB-u-ca-gregory"]) assert.doesNotThrow(() => canonicalLanguageTag(tag));
});

test("credits are structured, known roles are required, optional actor character and other details work", async () => {
  const cases: unknown[] = [[], ["Name, director"], [{ name: "Test", role: "Regissör" }], [{ name: "", role: "actor" }], [{ name: "Test", role: "other" }], [{ name: "Test", role: "director", character: "A" }], Array(51).fill({ name: "Test", role: "actor" })];
  for (const credits of cases) assert.equal((await github().worker.fetch(request(changed("interpretation.credits", credits)), env)).status, 422);
  const accepted = [{ name: "Test", role: "actor" }, { name: "Test", role: "other", roleDetails: "Movement" }];
  assert.equal((await github().worker.fetch(request(changed("interpretation.credits", accepted)), env)).status, 201);
});

test("malformed email, overlong fields and unknown data are rejected without echoing values", async () => {
  for (const [path, value] of [["privateContact.email", "not-email"], ["interpretation.title", "a".repeat(201)], ["interpretation.description", "a".repeat(5001)], ["interpretation.languages", "sv"], ["privateContact.phone", "secret-phone-number"]]) {
    const response = await github().worker.fetch(request(changed(path as string, value)), env);
    assert.equal(response.status, 422);
    assert.ok(!(await response.text()).includes(String(value)));
  }
});

test("oversized declared body is rejected before any GitHub call", async () => {
  const { worker, calls } = github();
  const response = await worker.fetch(request(fixture, { "Content-Length": String(MAX_REQUEST_BYTES + 1) }), env);
  assert.equal(response.status, 413);
  assert.equal(calls.length, 0);
});

test("streamed size limit is enforced even with a false Content-Length and cancels reading", async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(MAX_REQUEST_BYTES + 1)); }, cancel() { cancelled = true; } });
  const init: RequestInit & { duplex: "half" } = { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "1" }, body: stream, duplex: "half" };
  const { worker, calls } = github();
  assert.equal((await worker.fetch(new Request(endpoint, init), env)).status, 413);
  assert.equal(cancelled, true);
  assert.equal(calls.length, 0);
});

test("byte limit counts UTF-8 bytes rather than characters", async () => {
  const body = JSON.stringify("å".repeat(MAX_REQUEST_BYTES / 2));
  assert.ok(body.length < MAX_REQUEST_BYTES);
  assert.equal((await github().worker.fetch(new Request(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body }), env)).status, 413);
});

test("bad JSON and unsupported content types return suitable status codes", async () => {
  const worker = github().worker;
  assert.equal((await worker.fetch(new Request(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" }), env)).status, 400);
  assert.equal((await worker.fetch(new Request(endpoint, { method: "POST", body: "test" }), env)).status, 415);
  assert.equal((await worker.fetch(request(fixture, { "Content-Encoding": "gzip" }), env)).status, 415);
});

test("GitHub errors and network exceptions are sanitized, not logged or returned", async () => {
  for (const options of [{ metadataStatus: 401 }, { issueStatus: 403 }, { issueStatus: 422 }, { issueStatus: 500 }, { throwNetwork: true }]) {
    const { worker } = github(options);
    const response = await worker.fetch(request(), env);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: { code: "github_unavailable" } });
  }
});

test("public, internal, unknown or issues-disabled repositories never receive private contact", async () => {
  for (const metadata of [{ private: false, visibility: "public", has_issues: true }, { private: true, visibility: "internal", has_issues: true }, {}, { private: true, visibility: "private", has_issues: false }]) {
    const { worker, calls } = github({ metadata });
    assert.equal((await worker.fetch(request(), env)).status, 503);
    assert.equal(calls.length, 1);
    assert.ok(!calls[0]!.init?.body);
  }
});

test("CORS permits only configured origins, methods and headers", async () => {
  const { worker, calls } = github();
  for (const origin of ["https://actaslife.org", "http://localhost:8080", "http://127.0.0.1:8080"]) {
    const response = await worker.fetch(new Request(endpoint, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" } }), env);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
  }
  const denied = await worker.fetch(request(fixture, { Origin: "https://actaslife.org.attacker.test" }), env);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
  const badPreflight = await worker.fetch(new Request(endpoint, { method: "OPTIONS", headers: { Origin: "https://actaslife.org", "Access-Control-Request-Method": "DELETE" } }), env);
  assert.equal(badPreflight.status, 403);
  assert.equal(calls.length, 0);
});

test("wrong paths/methods and missing secret do not call GitHub", async () => {
  const { worker, calls } = github();
  assert.equal((await worker.fetch(new Request(endpoint.replace("submit-interpretation", "unknown")), env)).status, 404);
  const get = await worker.fetch(new Request(endpoint), env);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Allow"), "POST, OPTIONS");
  assert.equal((await worker.fetch(request(), { ...env, GITHUB_TOKEN: undefined })).status, 503);
  assert.equal(calls.length, 0);
});

test("user Markdown, HTML and mention-like text stays inside sized code fences", () => {
  const parsed = validateSubmission(changed("interpretation.description", "Line one\n\x60\x60\x60\n@someone <script>test</script>\n\x60\x60\x60"));
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const body = issueBody({ ...parsed.value, submissionId: crypto.randomUUID(), submittedAt: new Date().toISOString() });
  assert.ok(body.includes("\x60\x60\x60\x60text\nLine one"));
  assert.ok(body.includes("\x60\x60\x60\x60json\n"));
});

test("each accepted submission receives a fresh UUID", async () => {
  const { worker } = github();
  const first = await (await worker.fetch(request(), env)).json() as { submissionId: string };
  const second = await (await worker.fetch(request(), env)).json() as { submissionId: string };
  assert.notEqual(first.submissionId, second.submissionId);
});
