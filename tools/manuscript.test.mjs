import manuscriptForm from "../src/_data/manuscriptForm.js";
import { validateScript } from "./validate.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateManuscript, buildManuscriptData } from "../src/assets/manuscripts/schema.js";
import { submitManuscript } from "../src/assets/manuscripts/submission.js";
import { submissionConfig } from "./submission-config.mjs";
const id = "aal-submission-04f7ed88-64ee-494b-bf6b-bc5cae972a7a";
const draft = () => ({ title: "Synthetic script", author: "Synthetic Writer", originalLanguage: "sv-se", description: "", contactEmail: "synthetic-contact@example.test", licence: "CC-BY-4.0", licenceConfirmed: true, file: new File(["A scene."], "synthetic.md") });
test("manuscript validation requires the editorial essentials, either licence, a permitted file and confirmation", () => {
  for (const licence of ["CC-BY-4.0", "CC0-1.0"]) assert.deepEqual(validateManuscript({ ...draft(), licence }), []);
  for (const values of [{ title: "Do not publish synthetic-contact@example.test" }, { title: "" }, { author: "" }, { originalLanguage: "invalid_language" }, { contactEmail: "" }, { contactEmail: "bad" }, { description: "x".repeat(1001) }, { licence: "" }, { licenceConfirmed: false }, { file: undefined }, { file: new File(["text"], "a.docx") }, { file: new File([""], "empty.txt") }]) assert.ok(validateManuscript({ ...draft(), ...values }).length);
  assert.ok(validateManuscript(draft(), 2).some(error => error.key === "fileSize"));
});
test("multipart data uses explicit fields, canonical language and an unmasked token without copying unknown draft fields", () => {
  const data = buildManuscriptData({ ...draft(), description: "  Short text.  ", personId: "never-copy", nested: { email: "ignored@example.test" } }, "synthetic-token");
  assert.deepEqual([...data.keys()].sort(), ["author", "contactEmail", "description", "file", "licence", "licenceConfirmed", "originalLanguage", "schemaVersion", "title", "turnstileToken"]);
  assert.equal(data.get("originalLanguage"), "sv-SE"); assert.equal(data.get("description"), "Short text."); assert.equal(data.get("turnstileToken"), "synthetic-token");
  assert.equal(buildManuscriptData(draft(), "token").has("description"), false);
});
test("manuscript endpoint defaults locally, derives from the existing production API and can be separately configured", () => {
  assert.equal(submissionConfig({}, "manuscript").endpoint, "");
  assert.equal(submissionConfig({ ELEVENTY_RUN_MODE: "serve" }, "manuscript").endpoint, "http://127.0.0.1:8787/api/submit-manuscript");
  assert.equal(submissionConfig({ INTERPRETATION_API_ENDPOINT: "https://api.actaslife.org/api/submit-interpretation" }, "manuscript").endpoint, "https://api.actaslife.org/api/submit-manuscript");
  assert.equal(submissionConfig({ MANUSCRIPT_API_ENDPOINT: "" }, "manuscript").endpoint, "");
  assert.throws(() => submissionConfig({ MANUSCRIPT_API_ENDPOINT: "http://attacker.example.test/api/submit-manuscript" }, "manuscript"));
});
test("multipart transport lets the browser set the boundary and confirms only HTTP 201 with a valid ID", async () => {
  const data = buildManuscriptData(draft(), "synthetic-token");
  const result = await submitManuscript("https://api.example.test/api/submit-manuscript", data, { fetcher: async (_url, init) => {
    assert.equal(init.body, data); assert.equal(init.headers, undefined); assert.equal(init.method, "POST"); assert.equal(init.redirect, "error"); assert.equal(init.credentials, "omit"); return Response.json({ submissionId: id }, { status: 201 });
  } }); assert.equal(result, id);
  for (const response of [Response.json({ submissionId: id }, { status: 200 }), Response.json({ submissionId: "invalid" }, { status: 201 }), new Response("broken", { status: 201 })]) await assert.rejects(submitManuscript("endpoint", data, { fetcher: async () => response }), error => error.key === "unconfirmed");
});
test("capacity, disabled, rate, file and uncertain errors use translated keys and preserve only a validated reference", async () => {
  for (const [status, code, key] of [[429, "manuscript_rate_limited", "rateLimited"], [503, "manuscripts_disabled", "disabled"], [503, "manuscript_capacity", "capacity"], [422, "invalid_file", "file"], [413, "file_too_large", "tooLarge"], [403, "turnstile_failed", "turnstile"], [503, "submission_unconfirmed", "unconfirmed"], [502, "turnstile_unavailable", "verificationUnavailable"]]) {
    await assert.rejects(submitManuscript("endpoint", new FormData(), { fetcher: async () => Response.json({ error: { code, message: "Never display raw input" }, submissionId: id }, { status }) }), error => error.key === key && (key !== "unconfirmed" || error.submissionId === id));
  }
  let calls = 0; await assert.rejects(submitManuscript("endpoint", new FormData(), { fetcher: async () => { calls++; throw Error("Private detail"); } })); assert.equal(calls, 1);
});
test("both language versions explain private contact, optional description, both licences and no automatic email", async () => {
  for (const locale of ["sv", "en"]) {
    const text = JSON.parse(await readFile(new URL("../src/_data/translations/" + locale + ".json", import.meta.url))).manuscript;
    assert.match(text.emailHint, /publiceras inte|not published/); assert.match(text.emailHint, /automatiskt|automatic/); assert.ok(text.messages.success.includes("{submissionId}"));
    for (const key of ["disabled", "capacity", "rateLimited", "unconfirmed"]) assert.ok(text.messages.submissionErrors[key]);
  }
  for (const file of ["form.js", "schema.js", "submission.js"]) assert.doesNotMatch(await readFile(new URL("../src/assets/manuscripts/" + file, import.meta.url), "utf8"), /console\s*\.|localStorage/);
});

test("public script builds reject copied private submission fields without exposing their values",()=>{
  for(const key of ["contactEmail","privateContact","email","turnstileToken","licenceConfirmed","submissionId","submission","objectKey"]) assert.throws(()=>validateScript({page:{inputPath:"synthetic-fixture"},[key]:"synthetic-private-value"}),error=>/Private submission fields/.test(error.message)&&!error.message.includes("synthetic-private-value"));
});

test("the public build endpoint configuration is not mistaken for private submission metadata",()=>{
  assert.throws(()=>validateScript({page:{inputPath:"synthetic-fixture"},submission:{endpoint:"",local:false}}),/permanent/);
  assert.throws(()=>validateScript({page:{inputPath:"synthetic-fixture"},submission:{submissionId:"private",file:{objectKey:"private"}}}),/Private submission fields/);
});

test("the frontend file limit is build-configurable with the same default and range as the Worker",()=>{
  const old=process.env.MANUSCRIPT_MAX_FILE_BYTES;
  try { process.env.MANUSCRIPT_MAX_FILE_BYTES="";assert.equal(manuscriptForm().fileBytes,5000000);process.env.MANUSCRIPT_MAX_FILE_BYTES="2000000";assert.equal(manuscriptForm().fileBytes,2000000);for(const value of ["0","invalid","10000001"]){process.env.MANUSCRIPT_MAX_FILE_BYTES=value;assert.throws(()=>manuscriptForm());} }
  finally { if(old===undefined)delete process.env.MANUSCRIPT_MAX_FILE_BYTES;else process.env.MANUSCRIPT_MAX_FILE_BYTES=old; }
});
