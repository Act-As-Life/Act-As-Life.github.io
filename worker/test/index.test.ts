import catalog from "../src/script-catalog.json" with { type: "json" };
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createWorker } from "../src/index.ts";
import { validateSubmission } from "../src/validation.ts";
import { issueBody, interpretationYaml } from "../src/github.ts";
import { SITEVERIFY_URL } from "../src/turnstile.ts";
import { safeException, safeGitHubMessage, readGitHubErrorMessage } from "../src/diagnostics.ts";
import type { GitHubDiagnostic } from "../src/diagnostics.ts";
import type { Env, ReceivedSubmission } from "../src/types.ts";
import type { Fetcher } from "../src/github.ts";
import { MAX_REQUEST_BYTES } from "../src/types.ts";
import fixture from "../examples/submission.json" with { type: "json" };

const env: Env = { GITHUB_TOKEN: "test-only-token", TURNSTILE_SECRET_KEY: "test-only-turnstile-secret", TURNSTILE_EXPECTED_HOSTNAME: "actaslife.org", GITHUB_OWNER: "Act-As-Life", GITHUB_REPO: "submissions", ALLOWED_ORIGINS: "https://actaslife.org,http://localhost:8080,http://127.0.0.1:8080" };
const endpoint="http://127.0.0.1:8787/api/submit-interpretation";
const json=(value:unknown,status=200)=>Response.json(value,{status});
const request=(body:unknown=fixture,headers:Record<string,string>={})=>new Request(endpoint,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
type Options={verification?:unknown;verificationStatus?:number;metadata?:unknown;metadataStatus?:number;issueStatus?:number;failAt?:"turnstile"|"github";redirectAt?:"metadata"|"issue"};
function harness(options:Options={}) {
  const calls:{url:string;init?:RequestInit}[]=[],logs:GitHubDiagnostic[]=[];
  const fetcher:Fetcher=async(input,init)=>{
    const url=String(input);calls.push({url,init});
    if(url===SITEVERIFY_URL){if(options.failAt==="turnstile")throw Error("Never log "+fixture.turnstileToken);return json(options.verification??{success:true,hostname:"actaslife.org"},options.verificationStatus??200);}
    if(options.failAt==="github")throw new TypeError("Private text "+fixture.description+" "+env.GITHUB_TOKEN);
    if(init?.method==="GET")return options.redirectAt==="metadata"?new Response(null,{status:302,headers:{Location:"https://other.example.test/"}}):json(options.metadata??{private:true,visibility:"private",has_issues:true},options.metadataStatus??200);
    return options.redirectAt==="issue"?new Response(null,{status:307,headers:{Location:"https://other.example.test/"}}):json({id:1,message:fixture.description},options.issueStatus??201);
  };
  return {worker:createWorker(fetcher,event=>{logs.push(event);}),calls,logs};
}
const githubCalls=(calls:{url:string}[])=>calls.filter(call=>call.url!==SITEVERIFY_URL);

test("schema 2 verifies Turnstile then creates a private issue and returns the same permanent interpretation ID",async()=>{
  const h=harness(),response=await h.worker.fetch(request(),env);assert.equal(response.status,201);
  const receipt=await response.json() as {interpretationId:string};assert.deepEqual(Object.keys(receipt),["interpretationId"]);
  assert.match(receipt.interpretationId,/^aal-interpretation-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(h.calls[0]!.url,SITEVERIFY_URL);assert.equal(h.calls.length,3);
  const issue=JSON.parse(String(h.calls[2]!.init?.body)) as {title:string;body:string;labels:string[]};
  assert.deepEqual(issue.labels,["interpretation"]);assert.equal(issue.title,"[Interpretation] "+catalog[fixture.scriptId as keyof typeof catalog].title);assert.ok(issue.body.includes(receipt.interpretationId));assert.ok(issue.body.includes(fixture.scriptId));assert.ok(!issue.body.includes(fixture.turnstileToken));
  const saved=JSON.parse(issue.body.split("Structured JSON (schemaVersion 2)\n\n")[1]!.split("\n").slice(1,-1).join("\n"));
  assert.deepEqual(saved,{schemaVersion:2,interpretationId:receipt.interpretationId,scriptId:fixture.scriptId,url:fixture.url,description:fixture.description});
  assert.equal(response.headers.get("Cache-Control"),"no-store");assert.ok(h.calls.every(call=>call.url!==fixture.url));
});

test("a link-only submission is accepted and blank optional text is omitted",async()=>{
  for(const description of [undefined,"","  "]){const h=harness();const response=await h.worker.fetch(request({...fixture,description}),env);assert.equal(response.status,201);const result=validateSubmission({...fixture,description});assert.ok(result.ok);if(result.ok)assert.equal(Object.hasOwn(result.value,"description"),false);}
});

test("text is limited to 1000 characters and mandatory scalar values are validated",async()=>{
  assert.ok(validateSubmission({...fixture,description:"a".repeat(1000)}).ok);
  for(const [field,values]of Object.entries({scriptId:[undefined,"unknown",{},"__proto__"],url:[undefined,null,42],description:[null,{},"a".repeat(1001)],turnstileToken:[undefined,"",{},"x".repeat(2049),"bad token"]}))for(const value of values){const h=harness();assert.equal((await h.worker.fetch(request({...fixture,[field]:value}),env)).status,422);assert.equal(h.calls.length,0);}
});

test("legacy schema is rejected before verification or GitHub and never echoed",async()=>{
  const h=harness();const response=await h.worker.fetch(request({schemaVersion:1,privateContact:{email:"synthetic-contact@example.test"},credits:[{name:"Test"}]}),env);
  assert.equal(response.status,409);assert.deepEqual(await response.json(),{error:{code:"unsupported_schema"}});assert.equal(h.calls.length,0);assert.equal(h.logs.length,0);
  for(const version of [0,3,"2",null]){assert.equal((await harness().worker.fetch(request({...fixture,schemaVersion:version}),env)).status,409);}
});

test("unknown and nested fields, including personal and client-generated identity data, are rejected",async()=>{
  for(const key of ["email","name","privateContact","credits","title","languages","published","consent","submissionId","submittedAt","interpretationId","id"]){const h=harness();const response=await h.worker.fetch(request({...fixture,[key]:{nested:"synthetic-contact@example.test"}}),env);assert.equal(response.status,422);assert.equal(h.calls.length,0);assert.ok(!(await response.text()).includes("synthetic-contact@example.test"));}
  const h=harness();assert.equal((await h.worker.fetch(request({...fixture,description:{email:"synthetic-contact@example.test"}}),env)).status,422);assert.equal(h.calls.length,0);
});

test("public recording URL must be HTTPS, absolute and free of embedded credentials",async()=>{
  for(const url of ["http://video.example.test/1","javascript:alert(1)","/video","https://user:password@video.example.test/1","https://video.example.test/"+"a".repeat(2048)]){const h=harness();assert.equal((await h.worker.fetch(request({...fixture,url}),env)).status,422);assert.equal(h.calls.length,0);}
});

test("wrong, expired and reused Turnstile tokens and wrong hostnames stop before GitHub",async()=>{
  for(const verification of [{success:false,"error-codes":["invalid-input-response"]},{success:false,"error-codes":["timeout-or-duplicate"]},{success:true,hostname:"other.example.test"},{success:true,hostname:"actaslife.org.other.test"},{success:true}]){const h=harness({verification});assert.equal((await h.worker.fetch(request(),env)).status,403);assert.equal(githubCalls(h.calls).length,0);}
});

test("Siteverify failures, malformed results, redirects and missing secrets never bypass verification",async()=>{
  for(const options of [{failAt:"turnstile" as const},{verificationStatus:500},{verificationStatus:302},{verification:{bad:true}}]){const h=harness(options);assert.equal((await h.worker.fetch(request(),env)).status,502);assert.equal(githubCalls(h.calls).length,0);assert.equal(h.logs.length,0);}
  for(const config of [{...env,TURNSTILE_SECRET_KEY:""},{...env,TURNSTILE_EXPECTED_HOSTNAME:""}]){const h=harness();assert.equal((await h.worker.fetch(request(),config)).status,503);assert.equal(h.calls.length,0);}
  const worker=createWorker(async()=>new Response("not JSON"),()=>{});assert.equal((await worker.fetch(request(),env)).status,502);
});

test("official Turnstile test keys work only with explicit loopback development mode",async()=>{
  const config={...env,TURNSTILE_SECRET_KEY:"1x0000000000000000000000000000000AA",TURNSTILE_TEST_MODE:"true"};
  const h=harness({verification:{success:true,hostname:"example.com"}});assert.equal((await h.worker.fetch(request(),config)).status,201);
  const publicRequest=new Request("https://api.actaslife.org/api/submit-interpretation",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(fixture)});
  assert.equal((await harness().worker.fetch(publicRequest,config)).status,503);assert.equal((await harness().worker.fetch(request(),{...config,TURNSTILE_TEST_MODE:undefined})).status,503);
});

test("public, internal, unknown and issues-disabled repositories never receive submissions",async()=>{
  for(const metadata of [{private:false,visibility:"public",has_issues:true},{private:true,visibility:"internal",has_issues:true},{private:true,visibility:"private",has_issues:false},{}]){const h=harness({metadata});assert.equal((await h.worker.fetch(request(),env)).status,503);assert.equal(githubCalls(h.calls).length,1);}
});

test("GitHub failures keep generic errors and private text and tokens out of diagnostics",async()=>{
  for(const options of [{metadataStatus:401},{issueStatus:500},{failAt:"github" as const}]){const h=harness(options);const response=await h.worker.fetch(request(),env);assert.equal(response.status,502);const text=JSON.stringify(h.logs)+await response.text();for(const secret of [fixture.description,fixture.turnstileToken,env.GITHUB_TOKEN!,env.TURNSTILE_SECRET_KEY!])assert.ok(!text.includes(secret));}
});

test("GitHub construction preserves manual redirects, headers, injected fetch and no GET body",async()=>{
  const h=harness();await h.worker.fetch(request(),env);
  const calls=githubCalls(h.calls) as typeof h.calls;assert.deepEqual(calls.map(call=>call.init?.method),["GET","POST"]);
  for(const call of calls){assert.equal(call.init?.redirect,"manual");assert.equal(new Headers(call.init?.headers).get("Authorization"),"Bearer "+env.GITHUB_TOKEN);}
  assert.equal(calls[0]!.init?.body,undefined);
  for(const redirectAt of ["metadata","issue"] as const){const redirected=harness({redirectAt});assert.equal((await redirected.worker.fetch(request(),env)).status,502);assert.ok(redirected.calls.every(call=>!call.url.includes("other.example.test")));}
});

test("issue formatter explicitly selects stored schema fields and protects free-text Markdown",()=>{
  const value:ReceivedSubmission={schemaVersion:2,interpretationId:"aal-interpretation-04f7ed88-64ee-494b-bf6b-bc5cae972a7a",scriptId:fixture.scriptId,url:fixture.url,description:"<script>@everyone</script>\n"+String.fromCharCode(96).repeat(5)};
  const body=issueBody(Object.assign(value,{privateContact:{email:"synthetic-contact@example.test"},turnstileToken:"never-store-this"}));
  assert.ok(!body.includes("synthetic-contact@example.test"));assert.ok(!body.includes("never-store-this"));assert.ok(body.includes(String.fromCharCode(96).repeat(6)));assert.ok(!body.includes("Submitted at"));
});

test("requests are size-bounded before JSON processing, including streamed and UTF-8 data",async()=>{
  const header=harness();assert.equal((await header.worker.fetch(request(fixture,{"Content-Length":String(MAX_REQUEST_BYTES+1)}),env)).status,413);assert.equal(header.calls.length,0);
  const utf=harness();assert.equal((await utf.worker.fetch(request({...fixture,description:"å".repeat(MAX_REQUEST_BYTES)}, {"Content-Length":"1"}),env)).status,413);assert.equal(utf.calls.length,0);
  let cancelled=false;const stream=new ReadableStream<Uint8Array>({pull(controller){controller.enqueue(new Uint8Array(MAX_REQUEST_BYTES+1));},cancel(){cancelled=true;}});
  const streamed=new Request(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:stream,duplex:"half"} as RequestInit);assert.equal((await harness().worker.fetch(streamed,env)).status,413);assert.equal(cancelled,true);
});

test("routing, malformed JSON, content type and origin failures return suitable statuses",async()=>{
  assert.equal((await harness().worker.fetch(new Request(endpoint),env)).status,405);
  assert.equal((await harness().worker.fetch(new Request(endpoint+"/wrong"),env)).status,404);
  assert.equal((await harness().worker.fetch(request(fixture,{"Content-Type":"text/plain"}),env)).status,415);
  assert.equal((await harness().worker.fetch(new Request(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:"{"}),env)).status,400);
  assert.equal((await harness().worker.fetch(request(fixture,{Origin:"https://actaslife.org.attacker.test"}),env)).status,403);
});

test("local CORS config accepts both local frontends; production remains restricted",async()=>{
  const load=async(path:string)=>JSON.parse(await readFile(new URL(path,import.meta.url),"utf8"));const production=await load("../wrangler.jsonc"),local=await load("../wrangler.dev.jsonc"),pkg=await load("../package.json");
  assert.equal(production.vars.ALLOWED_ORIGINS,"https://actaslife.org");assert.equal(production.vars.TURNSTILE_TEST_MODE,undefined);assert.equal(local.vars.TURNSTILE_TEST_MODE,"true");assert.equal(local.dev.ip,"127.0.0.1");assert.deepEqual(local.routes,[]);assert.ok(pkg.scripts.dev.includes("--config wrangler.dev.jsonc"));
  for(const origin of ["http://localhost:8080","http://127.0.0.1:8080"]){const h=harness();const preflight=new Request(endpoint,{method:"OPTIONS",headers:{Origin:origin,"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"content-type"}});const config={...env,ALLOWED_ORIGINS:local.vars.ALLOWED_ORIGINS};const response=await h.worker.fetch(preflight,config);assert.equal(response.status,204);assert.equal(response.headers.get("Access-Control-Allow-Origin"),origin);assert.equal(h.calls.length,0);assert.equal((await h.worker.fetch(request(fixture,{Origin:origin}),config)).status,201);assert.equal((await h.worker.fetch(preflight,{...env,ALLOWED_ORIGINS:production.vars.ALLOWED_ORIGINS})).status,403);}
});

test("diagnostics keep useful allowlisted messages without raw server text or exception stacks",async()=>{
  assert.equal(safeGitHubMessage("Bad credentials"),"Bad credentials");assert.ok(!safeGitHubMessage("Echo "+fixture.description).includes(fixture.description));
  assert.equal(safeException(new TypeError("fetch failed")).message,"fetch failed");assert.ok(!JSON.stringify(safeException(new Error(fixture.description))).includes(fixture.description));
  assert.ok(!(await readGitHubErrorMessage(new Response("x".repeat(9000)))).includes("xxx"));
  const worker=createWorker(async(input,init)=>String(input)===SITEVERIFY_URL?json({success:true,hostname:"actaslife.org"}):init?.method==="GET"?json({private:true,visibility:"private",has_issues:true}):json({},201),()=>{throw Error("logger failure");});assert.equal((await worker.fetch(request(),env)).status,201);
});

test("separate accepted submissions get distinct permanent IDs",async()=>{
  const h=harness();const first=await (await h.worker.fetch(request(),env)).json() as {interpretationId:string},second=await (await h.worker.fetch(request(),env)).json() as {interpretationId:string};assert.notEqual(first.interpretationId,second.interpretationId);
});

test("ready-to-publish YAML selects only public fields and preserves strings including multiline text",()=>{
  const value:ReceivedSubmission={schemaVersion:2,interpretationId:"aal-interpretation-04f7ed88-64ee-494b-bf6b-bc5cae972a7a",scriptId:fixture.scriptId,url:fixture.url};
  for(const description of [undefined,"","A reading: yes # text","Quotes \" and backslash \\","First line\n\nSecond line\r\n---\ninterpretations: []","Tab\tÅäö 🎭","NEL\u0085LS\u2028PS\u2029",String.fromCharCode(96).repeat(5)]){
    const input=Object.assign({...value,description},{email:"synthetic-contact@example.test",privateContact:{email:"nested@example.test"},turnstileToken:"never-export-this"});
    const yaml=interpretationYaml(input),lines=yaml.split("\n");
    assert.equal(lines.length,description?3:2);
    assert.equal(JSON.parse(lines[0]!.slice("  - id: ".length)),value.interpretationId);
    assert.equal(JSON.parse(lines[1]!.slice("    url: ".length)),value.url);
    if(description)assert.equal(JSON.parse(lines[2]!.slice("    description: ".length)),description);
    for(const privateValue of ["synthetic-contact@example.test","nested@example.test","never-export-this","schemaVersion","scriptId"])assert.ok(!yaml.includes(privateValue));
    assert.doesNotMatch(yaml,/[\u0085\u2028\u2029]/);
    assert.ok(issueBody(input).includes("## Ready-to-publish YAML"));
  }
});

test("optional contact email is private, validated before external calls and excluded from YAML and receipts",async()=>{
  const contactEmail="synthetic-contact@example.test";
  const h=harness(),response=await h.worker.fetch(request({...fixture,contactEmail:"  "+contactEmail+"  "}),env);
  assert.equal(response.status,201);const receipt=await response.json();assert.deepEqual(Object.keys(receipt as object),["interpretationId"]);
  const issue=JSON.parse(String(h.calls[2]!.init?.body)) as {body:string};
  assert.ok(issue.body.includes("## Contact email (private — do not publish)"));
  const saved=JSON.parse(issue.body.split("Structured JSON (schemaVersion 2)\n\n")[1]!.split("\n").slice(1,-1).join("\n"));
  assert.equal(saved.contactEmail,contactEmail);
  const yaml=issue.body.split("## Ready-to-publish YAML")[1]!.split("## Structured JSON")[0]!;assert.ok(!yaml.includes(contactEmail));assert.ok(!yaml.includes("contactEmail"));
  assert.ok(!JSON.stringify(h.logs).includes(contactEmail));assert.ok(!JSON.stringify(receipt).includes(contactEmail));
  for(const contactEmail of [undefined,"","  "]){const result=validateSubmission({...fixture,contactEmail});assert.ok(result.ok);if(result.ok)assert.equal(Object.hasOwn(result.value,"contactEmail"),false);}
  for(const contactEmail of [null,{},[],"bad","a@example.test\nBcc: other@example.test","a".repeat(255)+"@example.test"]){const rejected=harness(),response=await rejected.worker.fetch(request({...fixture,contactEmail}),env);assert.equal(response.status,422);assert.equal(rejected.calls.length,0);assert.deepEqual(await response.json(),{error:{code:"validation_failed",fields:["contactEmail"]}});}
  for(const options of [{issueStatus:500},{failAt:"github" as const}]){const failed=harness(options),response=await failed.worker.fetch(request({...fixture,contactEmail}),env);assert.equal(response.status,502);assert.ok(!(JSON.stringify(failed.logs)+await response.text()).includes(contactEmail));}
});

test("disabled manuscript submissions and absent R2 bindings do not affect interpretation submission",async()=>{
  const h=harness();const response=await h.worker.fetch(request(),{...env,MANUSCRIPT_SUBMISSIONS_ENABLED:"false",MANUSCRIPTS:undefined,MANUSCRIPT_RATE_LIMITER:undefined});
  assert.equal(response.status,201);const receipt=await response.json() as {interpretationId:string};assert.ok(receipt.interpretationId);
  assert.equal(h.calls.length,3);const issue=JSON.parse(String(h.calls[2]!.init?.body));assert.deepEqual(issue.labels,["interpretation"]);assert.ok(issue.body.includes("Ready-to-publish YAML"));
});
