import { readFile } from "node:fs/promises";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { createWorker } from "../src/index.ts";
import { ensureCapacity, manuscriptIssue } from "../src/manuscript.ts";
import type { Manuscript, ManuscriptBucket, RateLimiter } from "../src/manuscript.ts";
import type { Env } from "../src/types.ts";
import type { DiagnosticLogger } from "../src/diagnostics.ts";

type LocalBucket = ManuscriptBucket & { get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; customMetadata?: Record<string, string>; httpMetadata?: { contentType?: string } } | null> };
let nativeLimiter: RateLimiter;
let bucket: LocalBucket, dispose: () => Promise<void>;
before(async () => {
  const proxy = await getPlatformProxy<{ MANUSCRIPTS: LocalBucket; MANUSCRIPT_RATE_LIMITER: RateLimiter }>({ configPath: fileURLToPath(new URL("./wrangler.test.jsonc", import.meta.url)), envFiles: [], persist: false, remoteBindings: false });
  bucket = proxy.env.MANUSCRIPTS; nativeLimiter = proxy.env.MANUSCRIPT_RATE_LIMITER; dispose = proxy.dispose;
});
after(async () => { if (dispose) await dispose(); });
beforeEach(async () => { for (const object of (await bucket.list({ limit: 1000 })).objects) await bucket.delete(object.key); });
const endpoint = "http://127.0.0.1:8787/api/submit-manuscript";
const email = "synthetic-contact@example.test";
const defaults: Record<string, string> = { schemaVersion: "1", title: "Synthetic manuscript", author: "Synthetic Writer", originalLanguage: "sv-SE", description: "A synthetic scene.\nSecond line.", contactEmail: email, licence: "CC-BY-4.0", licenceConfirmed: "true", turnstileToken: "synthetic-turnstile-token" };
function form(values: Record<string, string | undefined> = {}, name = "synthetic.md", content: string | Uint8Array = "# A synthetic scene\nDialogue.", mime = "application/octet-stream"): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...defaults, ...values })) if (value !== undefined) data.append(key, value);
  data.append("file", new Blob([typeof content === "string" ? content : new Uint8Array(content).buffer], { type: mime }), name);
  return data;
}
function request(data = form()): Request { return new Request(endpoint, { method: "POST", body: data, headers: { Origin: "http://localhost:8080" } }); }
function harness(options: { verification?: boolean; issueStatus?: number; failAt?: "metadata" | "post"; storage?: ManuscriptBucket; rate?: boolean; config?: Partial<Env> } = {}) {
  const calls: { url: string; method?: string; body?: string }[] = [], logs: unknown[] = [];
  const env: Env = { GITHUB_TOKEN: "synthetic-github-secret", TURNSTILE_SECRET_KEY: "synthetic-turnstile-secret", TURNSTILE_EXPECTED_HOSTNAME: "actaslife.org", GITHUB_OWNER: "Act-As-Life", GITHUB_REPO: "submissions", ALLOWED_ORIGINS: "http://localhost:8080", MANUSCRIPT_SUBMISSIONS_ENABLED: "true", MANUSCRIPTS: options.storage || bucket, MANUSCRIPT_RATE_LIMITER: { limit: async () => ({ success: options.rate !== false }) }, ...options.config };
  const worker = createWorker(async (input, init) => {
    const url = String(input); calls.push({ url, method: init?.method, body: init?.body as string | undefined });
    if (url.includes("challenges.cloudflare.com")) return Response.json({ success: options.verification !== false, hostname: "actaslife.org" });
    if (init?.method === "GET") { if (options.failAt === "metadata") throw Error(email); return Response.json({ private: true, visibility: "private", has_issues: true }); }
    if (options.failAt === "post") throw new TypeError(email);
    return Response.json({ message: email }, { status: options.issueStatus || 201 });
  }, (event => { logs.push(event); }) as DiagnosticLogger);
  return { env, calls, logs, send: (data = form()) => worker.fetch(request(data), env), worker };
}
const stored = () => bucket.list({ limit: 1000 });

test("successful manuscript submission stores a private file and creates a labelled issue with separated contact data", async () => {
  const h = harness(), response = await h.send(); assert.equal(response.status, 201);
  const receipt = await response.json() as { submissionId: string };
  assert.deepEqual(Object.keys(receipt), ["submissionId"]); assert.match(receipt.submissionId, /^aal-submission-[0-9a-f-]{36}$/);
  const objects = (await stored()).objects; assert.equal(objects.length, 1);
  assert.equal(objects[0]!.key, "manuscripts/" + receipt.submissionId + ".md");
  const object = (await bucket.get(objects[0]!.key))!;
  assert.equal(new TextDecoder().decode(await object.arrayBuffer()), "# A synthetic scene\nDialogue."); assert.deepEqual(object.customMetadata || {}, {});
  const issue = JSON.parse(h.calls.at(-1)!.body!) as { title: string; body: string; labels: string[] };
  assert.equal(issue.title, "[Manuscript] Synthetic manuscript"); assert.deepEqual(issue.labels, ["manuscript"]);
  assert.ok(issue.body.includes("Private contact — do not publish")); assert.ok(!issue.body.includes(defaults.turnstileToken!));
  const json = JSON.parse(issue.body.split("Structured JSON (manuscript schemaVersion 1)\n\n")[1]!.split("\n").slice(1, -1).join("\n"));
  assert.equal(json.privateContact.email, email); assert.equal(json.submission.submissionId, receipt.submissionId); assert.equal(json.submission.file.objectKey, objects[0]!.key);
  assert.equal(json.manuscript.licence.name, "CC BY 4.0"); assert.equal(json.manuscript.originalLanguage, "sv-SE");
  assert.ok(!JSON.stringify(json.manuscript).includes(email)); assert.ok(!JSON.stringify(h.logs).includes(email)); assert.ok(!JSON.stringify(receipt).includes(email));
  assert.ok(!JSON.stringify(object.customMetadata).includes(email));
});

test("all four formats are accepted by content, not the browser MIME type; both licences work", async () => {
  for (const licence of ["CC-BY-4.0", "CC0-1.0"]) for (const extension of ["pdf", "fountain", "md", "txt"]) {
    const h = harness(); const response = await h.send(form({ licence, description: "" }, "synthetic." + extension, extension === "pdf" ? "%PDF-1.7\nSynthetic test PDF\n%%EOF" : "Title: Synthetic\n\nSome readable text.", "application/msword"));
    assert.equal(response.status, 201); const issue = JSON.parse(h.calls.at(-1)!.body!); assert.ok(issue.body.includes(licence === "CC0-1.0" ? "CC0 1.0" : "CC BY 4.0"));
  }
});

test("Word, false extensions, binary text, malformed UTF-8, blank files and truncated PDFs are rejected", async () => {
  for (const [name, content] of [["a.doc", "Readable text"], ["a.docx", "Readable text"], ["a.exe", "Readable text"], ["a.pdf", "Not a PDF"], ["a.pdf", "%PDF-1.7\nNo end marker"], ["a.txt", "%PDF-1.7\n%%EOF"], ["a.md", "\u0000binary"], ["a.txt", new Uint8Array([0xff, 0xfe, 0x00])], ["a.fountain", "  \n\t"], ["a.txt", "{\\rtf1 Synthetic}"], ["a.md", ""]] as const) {
    const h = harness(); assert.equal((await h.send(form({}, name, content))).status, 422); assert.equal(h.calls.length, 0);
  }
  assert.equal((await stored()).objects.length, 0);
});

test("mandatory fields, email, language, licence and explicit confirmation are validated before external calls", async () => {
  for (const key of ["title", "author", "originalLanguage", "contactEmail", "licence", "licenceConfirmed", "turnstileToken"]) {
    for (const value of [undefined, ""]) { const h = harness(); assert.equal((await h.send(form({ [key]: value }))).status, 422); assert.equal(h.calls.length, 0); }
  }
  for (const values of [{ contactEmail: "invalid" }, { contactEmail: "a@example.test\nBcc: other@example.test" }, { originalLanguage: "not_a_language" }, { licence: "CC-BY-SA-4.0" }, { licenceConfirmed: "false" }, { licenceConfirmed: "on" }, { description: "x".repeat(1001) }, { title: "x".repeat(201) }]) {
    const h = harness(); assert.equal((await h.send(form(values))).status, 422); assert.equal(h.calls.length, 0);
  }
  for (const mutate of [(data: FormData) => data.delete("file"), (data: FormData) => data.append("title", "Duplicate"), (data: FormData) => data.append("privateContact", "unexpected")]) {
    const data = form(); mutate(data); const h = harness(); assert.equal((await h.send(data)).status, 422); assert.equal(h.calls.length, 0);
  }
});

test("file and full request sizes are bounded, including chunked requests before multipart parsing", async () => {
  const h = harness({ config: { MANUSCRIPT_MAX_FILE_BYTES: "32" } }); assert.equal((await h.send(form({}, "a.txt", "x".repeat(33)))).status, 413); assert.equal(h.calls.length, 0);
  const large = request(); large.headers.set("Content-Length", "6000000"); assert.equal((await h.worker.fetch(large, h.env)).status, 413);
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(new Uint8Array(70_000)); }, cancel() { cancelled = true; } });
  const chunked = new Request(endpoint, { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=synthetic" }, body: stream, duplex: "half" } as RequestInit);
  assert.equal((await h.worker.fetch(chunked, h.env)).status, 413); assert.equal(cancelled, true);
});

test("R2 list pagination counts every stored manuscript and fails safely on invalid cursors", async () => {
  let pages = 0;
  const storage: ManuscriptBucket = { put: bucket.put.bind(bucket), delete: bucket.delete.bind(bucket), list: async options => { pages++; if (!options.cursor) return { objects: [{ key: "one" }], truncated: true, cursor: "next" }; assert.equal(options.cursor, "next"); return { objects: [{ key: "two" }], truncated: false }; } };
  await assert.rejects(ensureCapacity(storage, 2), error => error instanceof Error && error.message === "manuscript_capacity"); assert.equal(pages, 2);
  pages = 0; await ensureCapacity(storage, 3); assert.equal(pages, 2);
  await assert.rejects(ensureCapacity({ ...storage, list: async () => ({ objects: [], truncated: true }) }, 100));
  await assert.rejects(ensureCapacity({ ...storage, list: async () => ({ objects: [], truncated: true, cursor: "same" }) }, 100));
});

test("a full emulated bucket rejects the next upload without creating an issue or deleting existing files", async () => {
  await bucket.put("existing", new TextEncoder().encode("Kept").buffer, { httpMetadata: { contentType: "text/plain" } });
  const h = harness({ config: { MANUSCRIPT_MAX_STORED: "1" } }), response = await h.send(); assert.equal(response.status, 503);
  assert.equal((await response.json() as { error: { code: string } }).error.code, "manuscript_capacity"); assert.equal(h.calls.length, 1); assert.equal((await stored()).objects.length, 1);
});

test("rate limiting and the disabled flag reject attempts before body parsing or external services", async () => {
  const limited = harness({ rate: false }); assert.equal((await limited.send()).status, 429); assert.equal(limited.calls.length, 0);
  const disabled = harness({ config: { MANUSCRIPT_SUBMISSIONS_ENABLED: "false" } }); const response = await disabled.send(); assert.equal(response.status, 503); assert.equal(disabled.calls.length, 0);
  for (const config of [{ MANUSCRIPTS: undefined }, { MANUSCRIPT_RATE_LIMITER: undefined }, { MANUSCRIPT_MAX_STORED: "NaN" }, { MANUSCRIPT_MAX_FILE_BYTES: "0" }]) assert.equal((await harness({ config }).send()).status, 503);
});

test("failed Turnstile verification never stores files or calls GitHub", async () => {
  const h = harness({ verification: false }); assert.equal((await h.send()).status, 403); assert.equal(h.calls.length, 1); assert.equal((await stored()).objects.length, 0);
});

test("R2 list and put failures never create issues, and uncertain put results are cleaned up", async () => {
  const storage: ManuscriptBucket = { list: bucket.list.bind(bucket), delete: bucket.delete.bind(bucket), put: async (key, bytes, options) => { await bucket.put(key, bytes, options); throw Error(email); } };
  const h = harness({ storage }); assert.equal((await h.send()).status, 503); assert.equal(h.calls.length, 1); assert.equal((await stored()).objects.length, 0); assert.ok(!JSON.stringify(h.logs).includes(email));
  const failedList = harness({ storage: { ...storage, list: async () => { throw Error(email); } } }); assert.equal((await failedList.send()).status, 503); assert.equal(failedList.calls.length, 1);
});

test("definite GitHub failures remove only the newly uploaded file", async () => {
  await bucket.put("existing", new TextEncoder().encode("Kept").buffer, { httpMetadata: { contentType: "text/plain" } });
  for (const options of [{ issueStatus: 422 }, { failAt: "metadata" as const }, { config: { GITHUB_TOKEN: "" } }]) {
    const h = harness(options), response = await h.send(); assert.ok(response.status >= 500); assert.deepEqual((await stored()).objects.map(item => item.key), ["existing"]); assert.ok(!JSON.stringify(h.logs).includes(email));
  }
});

test("timeouts and GitHub 5xx keep files for possibly created issues and return an unconfirmed submission ID", async () => {
  for (const options of [{ issueStatus: 500 }, { failAt: "post" as const }]) {
    const h = harness(options), response = await h.send(); assert.equal(response.status, 503);
    const receipt = await response.json() as { submissionId: string; error: { code: string } }; assert.equal(receipt.error.code, "submission_unconfirmed");
    assert.ok((await stored()).objects.some(item => item.key.includes(receipt.submissionId)));
    assert.ok(!JSON.stringify(h.logs).includes(email));
  }
});

test("cleanup failure retains a reconciliation ID and never reports success", async () => {
  const h = harness({ issueStatus: 422, storage: { list: bucket.list.bind(bucket), put: bucket.put.bind(bucket), delete: async () => { throw Error(email); } } });
  const response = await h.send(); assert.equal(response.status, 503); const data = await response.json() as { submissionId: string }; assert.ok(data.submissionId); assert.equal((await stored()).objects.length, 1);
});

test("issue formatting uses explicit nested allowlists and dynamic fences without public contact data", () => {
  const value: Manuscript = { title: "Synthetic", author: "Writer", originalLanguage: "en", description: "```\n@everyone <script>", licence: "CC0-1.0", licenceConfirmed: true, contactEmail: email, originalName: "original.md", format: "md", size: 12 };
  const issue = manuscriptIssue(Object.assign(value, { token: "never-export-this", nested: { email } }), "aal-submission-synthetic", "manuscripts/generated.md");
  assert.ok(!issue.body.includes("never-export-this")); assert.ok(issue.body.includes("````"));
  assert.ok(!issue.body.split("## Private contact")[0]!.includes(email)); assert.ok(!issue.body.includes("Ready-to-publish"));
});

test("submitted contact address cannot enter public manuscript fields even through free text",async()=>{
  for(const key of ["title","author","description"]){const h=harness(),response=await h.send(form({[key]:"Do not publish "+email.toUpperCase()}));assert.equal(response.status,422);assert.equal(h.calls.length,0);assert.ok(!(await response.text()).includes(email));}
});

test("the actual locally emulated Cloudflare rate binding denies attempt six in its supported minute window", async () => {
  for(let i=0;i<5;i++) assert.equal((await nativeLimiter.limit({key:"synthetic-rate-check"})).success,true);
  assert.equal((await nativeLimiter.limit({key:"synthetic-rate-check"})).success,false);
});

test("the actual five-megabyte boundary succeeds in local R2 and the next byte is rejected",async()=>{
  const content="x".repeat(5000000),accepted=harness();
  assert.equal((await accepted.send(form({},"boundary.txt",content))).status,201);
  const objects=(await stored()).objects;assert.equal(objects.length,1);
  const object=(await bucket.get(objects[0]!.key))!;assert.equal((await object.arrayBuffer()).byteLength,5000000);
  const rejected=harness();assert.equal((await rejected.send(form({},"too-large.txt",content+"x"))).status,413);assert.equal(rejected.calls.length,0);assert.equal((await stored()).objects.length,1);
});

test("production binds the private EU bucket and keeps manuscript activation separate from local development",async()=>{
  const production=JSON.parse(await readFile(new URL("../wrangler.jsonc",import.meta.url),"utf8"));
  const local=JSON.parse(await readFile(new URL("../wrangler.dev.jsonc",import.meta.url),"utf8"));
  assert.deepEqual(production.r2_buckets,[{binding:"MANUSCRIPTS",bucket_name:"actaslife-manuscripts",jurisdiction:"eu"}]);
  assert.ok(["true","false"].includes(production.vars.MANUSCRIPT_SUBMISSIONS_ENABLED));assert.equal(local.vars.MANUSCRIPT_SUBMISSIONS_ENABLED,"true");
  assert.equal(production.vars.MANUSCRIPT_MAX_FILE_BYTES,"5000000");assert.equal(production.vars.MANUSCRIPT_MAX_STORED,"100");
  assert.deepEqual(production.ratelimits[0].simple,{limit:5,period:60});assert.equal(production.vars.ALLOWED_ORIGINS,"https://actaslife.org");
  assert.equal(production.vars.TURNSTILE_EXPECTED_HOSTNAME,"actaslife.org");assert.equal(production.vars.TURNSTILE_TEST_MODE,undefined);
  assert.equal(local.r2_buckets[0].jurisdiction,undefined);
});
