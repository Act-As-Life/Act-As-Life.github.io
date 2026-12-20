import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { validateInterpretations, validatePublicIds } from "./public-data.mjs";
const id="aal-interpretation-04f7ed88-64ee-494b-bf6b-bc5cae972a7a",entry=(extra={})=>({id,url:"https://video.example.test/recording",...extra}),script=(items=[entry()])=>({id:"aal-script-fixture",interpretations:items});
test("public metadata is only permanent ID, HTTPS link and optional short text",()=>{
  for(const description of [undefined,"","  ","People may be named here.","a".repeat(1000)])assert.doesNotThrow(()=>validateInterpretations(script([entry({description})])));
  for(const description of [null,{},"a".repeat(1001)])assert.throws(()=>validateInterpretations(script([entry({description})])),/description/);
});
test("structured personal data and obsolete interpretation metadata are rejected",()=>{
  for(const key of ["title","credits","personId","email","privateContact","languages","published","submissionId","schemaVersion","example"])assert.throws(()=>validateInterpretations(script([entry({[key]:{nested:"synthetic"}})])),/Unexpected/);
});
test("permanent IDs and HTTPS requirements are enforced globally",()=>{
  for(const bad of [undefined,"slug","aal-interpretation-not-a-uuid"])assert.throws(()=>validateInterpretations(script([entry({id:bad})])),/id/);
  for(const url of ["http://video.example.test/1","https://user:password@video.example.test/1","javascript:alert(1)",null])assert.throws(()=>validateInterpretations(script([entry({url})])),/HTTPS/);
  assert.throws(()=>validateInterpretations(script([entry(),entry()])),/Duplicate/);
  assert.throws(()=>validatePublicIds([script(),{...script(),id:"aal-script-other"}]),/across scripts/);
  assert.throws(()=>validatePublicIds([script([]),script([])]),/script id/);
});
test("real Eleventy templates render URL-only and escaped text on both languages without old metadata",async()=>{
  const project=fileURLToPath(new URL("../",import.meta.url)),fixture=await mkdtemp(resolve(tmpdir(),"aal-public-simple-")),execute=promisify(execFile);
  try{
    for(const dir of ["src","tools"])await cp(resolve(project,dir),resolve(fixture,dir),{recursive:true});await cp(resolve(project,"eleventy.config.js"),resolve(fixture,"eleventy.config.js"));await writeFile(resolve(fixture,"package.json"),'{"type":"module"}');
    const path=resolve(fixture,"src/scripts/the-chair-between-us.md"),source=await readFile(path,"utf8");
    await writeFile(path,source.replace("interpretations: []","interpretations: "+JSON.stringify([entry(),entry({id:"aal-interpretation-b48d37c0-61a6-4c0e-afdc-7a41d9b03624",description:"<script>Fixture & text</script>"})])));
    await execute(process.execPath,[resolve(project,"node_modules/@11ty/eleventy/cmd.cjs")],{cwd:fixture,env:{...process.env,TURNSTILE_MODE:"",TURNSTILE_SITE_KEY:"",INTERPRETATION_API_ENDPOINT:""}});
    for(const locale of ["sv","en"]){const html=await readFile(resolve(fixture,"_site",locale,"scripts/the-chair-between-us/index.html"),"utf8");assert.equal((html.match(/class="interpretation-card"/g)||[]).length,2);assert.ok(html.includes("&lt;script&gt;Fixture &amp; text&lt;/script&gt;"));assert.ok(!/<p(?:\s[^>]*)?>\s*<\/p>/.test(html));assert.doesNotMatch(html.match(/<article class="interpretation-card">([\s\S]*?)<\/article>/)[1], /<h3/);}
    await writeFile(path,source.replace("interpretations: []","interpretations: "+JSON.stringify([entry({credits:[{name:"synthetic@example.test"}]})])));
    await assert.rejects(execute(process.execPath,[resolve(project,"node_modules/@11ty/eleventy/cmd.cjs")],{cwd:fixture}),error=>/Unexpected interpretation field/.test(error.stdout+error.stderr));
  }finally{assert.equal(dirname(fixture),resolve(tmpdir()));assert.ok(basename(fixture).startsWith("aal-public-simple-"));await rm(fixture,{recursive:true,force:true});}
});
