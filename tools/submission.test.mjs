import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { submissionConfig, LOCAL_ENDPOINT } from "./submission-config.mjs";
import { submitInterpretation, SubmissionError } from "../src/assets/interpretations/submission.js";
import { createSubmissionController } from "../src/assets/interpretations/submission-controller.js";
const id = "aal-interpretation-b48d37c0-61a6-4c0e-afdc-7a41d9b03624";
const payload = { schemaVersion: 2, scriptId: "aal-script-0001", url: "https://video.example.test/1", turnstileToken: "private-test-token" };
const reply = (status, data) => Response.json(data, { status });
const rejectsKey = (promise, key) => assert.rejects(promise, error => error instanceof SubmissionError && error.key === key);
test("endpoint defaults locally only for development; unconfigured production stays blocked", () => {
  assert.equal(submissionConfig({}).endpoint, "");
  assert.equal(submissionConfig({ ELEVENTY_RUN_MODE: "serve" }).endpoint, LOCAL_ENDPOINT);
  assert.equal(submissionConfig({ ELEVENTY_RUN_MODE: "serve", INTERPRETATION_API_ENDPOINT: "" }).endpoint, "");
  assert.equal(submissionConfig({ INTERPRETATION_API_ENDPOINT: "https://api.example.test/api/submit-interpretation" }).local, false);
  for (const endpoint of [LOCAL_ENDPOINT, "http://api.example.test/api/submit-interpretation", "https://api.example.test/wrong", "https://api.example.test/api/submit-interpretation?token=secret"]) assert.throws(() => submissionConfig({ INTERPRETATION_API_ENDPOINT: endpoint }));
});
test("transport POSTs the unmasked token without cookies or redirects and accepts only a confirmed interpretation ID", async () => {
  assert.equal(await submitInterpretation(LOCAL_ENDPOINT, payload, { fetcher: async (url, options) => {
    assert.equal(url, LOCAL_ENDPOINT); assert.equal(options.method, "POST"); assert.equal(options.credentials, "omit"); assert.equal(options.mode, "cors"); assert.equal(options.redirect, "error");
    assert.equal(options.headers["Content-Type"], "application/json"); assert.deepEqual(JSON.parse(options.body), payload); return reply(201, { interpretationId: id });
  } }), id);
  for (const response of [reply(200,{interpretationId:id}),reply(201,{submissionId:"old-id"}),reply(201,{interpretationId:"unsafe"}),new Response("broken",{status:201})]) await rejectsKey(submitInterpretation(LOCAL_ENDPOINT,payload,{fetcher:async()=>response}),"unconfirmed");
});
test("HTTP and network errors map to safe translated messages without automatic retries", async () => {
  for (const [status, code, key] of [[409,"unsupported_schema","outdated"],[422,"validation_failed","validation"],[413,"payload_too_large","tooLarge"],[403,"turnstile_failed","turnstile"],[403,"origin_not_allowed","origin"],[503,"service_not_configured","unavailable"],[502,"turnstile_unavailable","verificationUnavailable"],[502,"github_unavailable","unconfirmed"],[504,"github_timeout","unconfirmed"]]) await rejectsKey(submitInterpretation(LOCAL_ENDPOINT,payload,{fetcher:async()=>reply(status,{error:{code,message:"Never display raw error"}})}),key);
  let calls=0; await rejectsKey(submitInterpretation(LOCAL_ENDPOINT,payload,{fetcher:async()=>{calls++;throw Error("Private technical detail");}}),"unconfirmed"); assert.equal(calls,1);
  await rejectsKey(submitInterpretation(LOCAL_ENDPOINT,payload,{timeout:1,fetcher:async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener("abort",()=>reject(Error("timeout")),{once:true}))}),"unconfirmed");
});
function flow(send) {
  let token="first-token",resets=0;const draft={url:payload.url,description:"Optional synthetic text",contactEmail:"synthetic-contact@example.test"},events=[],sent=[];
  const options={endpoint:LOCAL_ENDPOINT,script:{id:payload.scriptId},readDraft:()=>structuredClone(draft),
    challenge:{getToken:()=>token,takeToken:()=>{const current=token;token="";return current;},reset:()=>{token="";resets++;}},
    onValidation:errors=>events.push(["validation",errors]),onPending:pending=>events.push(["pending",pending]),onSuccess:id=>events.push(["success",id]),onError:key=>events.push(["error",key]),
    send:async(url,body)=>{sent.push(body);return send(url,body);}};
  return {options,controller:createSubmissionController(options),draft,events,sent,resets:()=>resets,token:value=>{token=value;}};
}
test("pending submissions ignore repeated clicks and finish only after confirmation", async () => {
  let finish;const f=flow(()=>new Promise(resolve=>{finish=resolve;}));const pending=f.controller.submit();await f.controller.submit();assert.equal(f.sent.length,1);assert.equal(f.controller.pending,true);finish(id);await pending;
  assert.equal(f.controller.pending,false);assert.equal(f.resets(),1);assert.deepEqual(f.events.at(-1),["success",id]);
});
test("failure retains form data and a fresh Turnstile token is required for a manual retry", async () => {
  let calls=0;const f=flow(async()=>{if(++calls===1)throw new SubmissionError("turnstile");return id;});const before=structuredClone(f.draft);
  await f.controller.submit();assert.deepEqual(f.draft,before);await f.controller.submit();assert.equal(f.sent.length,1);f.token("fresh-token");await f.controller.submit();assert.equal(f.sent[1].turnstileToken,"fresh-token");assert.deepEqual(f.events.at(-1),["success",id]);
});
test("invalid input and missing endpoint make no POST or token consumption", async () => {
  const f=flow(async()=>assert.fail("Must not send"));f.draft.url="http://video.example.test/1";await f.controller.submit();assert.equal(f.sent.length,0);assert.equal(f.resets(),0);
  await createSubmissionController({...f.options,endpoint:""}).submit();assert.deepEqual(f.events.at(-1),["error","notConfigured"]);
});
test("both languages describe optional recommended text, editorial editing and an interpretation-ID receipt", async () => {
  for(const locale of ["sv","en"]){const form=JSON.parse(await readFile(new URL("../src/_data/translations/"+locale+".json",import.meta.url))).form;assert.ok(form.messages.success.includes("{interpretationId}"));assert.ok(form.messages.submissionErrors.outdated);assert.match(form.description,/rekommenderad|recommended/);assert.match(form.descriptionHint,/redigera|edit/);assert.ok(form.contactEmail);assert.match(form.contactEmailHint,/private|privata/);}
  for(const file of ["form.js","data.js","submission.js","submission-controller.js"])assert.doesNotMatch(await readFile(new URL("../src/assets/interpretations/"+file,import.meta.url),"utf8"),/console\s*\./);
});
