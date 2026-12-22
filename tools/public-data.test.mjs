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
  for(const key of ["title","credits","personId","email","contactEmail","privateContact","languages","published","submissionId","schemaVersion","example"])assert.throws(()=>validateInterpretations(script([entry({[key]:{nested:"synthetic"}})])),/Unexpected/);
});
test("permanent IDs and HTTPS requirements are enforced globally",()=>{
  for(const bad of [undefined,"slug","aal-interpretation-not-a-uuid"])assert.throws(()=>validateInterpretations(script([entry({id:bad})])),/id/);
  for(const url of ["http://video.example.test/1","https://user:password@video.example.test/1","javascript:alert(1)",null])assert.throws(()=>validateInterpretations(script([entry({url})])),/HTTPS/);
  assert.throws(()=>validateInterpretations(script([entry(),entry()])),/Duplicate/);
  assert.throws(()=>validatePublicIds([script(),{...script(),id:"aal-script-other"}]),/across scripts/);
  assert.throws(()=>validatePublicIds([script([]),script([])]),/script id/);
});
test("issue YAML round-trips through Eleventy with multiline text, no private contact and both languages",async()=>{
  const project=fileURLToPath(new URL("../",import.meta.url)),fixture=await mkdtemp(resolve(tmpdir(),"aal-public-simple-")),execute=promisify(execFile);
  try{
    for(const dir of ["src","tools"])await cp(resolve(project,dir),resolve(fixture,dir),{recursive:true});await cp(resolve(project,"eleventy.config.js"),resolve(fixture,"eleventy.config.js"));await writeFile(resolve(fixture,"package.json"),'{"type":"module"}');
    const path=resolve(fixture,"src/scripts/the-chair-between-us.md"),source=(await readFile(path,"utf8")).replace(/^interpretations:[\s\S]*?(?=^---\r?$)/m,"interpretations: []\n");
    const descriptions=[undefined,"<script>Fixture & text</script>\n\nQuoted: \"yes\" # still text\nBackslash: \\\n---\nname: injected\n\u0085\u2028\u2029"];
    const submissions=[entry(),entry({id:"aal-interpretation-b48d37c0-61a6-4c0e-afdc-7a41d9b03624",description:descriptions[1]})].map(item=>({schemaVersion:2,interpretationId:item.id,scriptId:"aal-script-0001",url:item.url,...(item.description?{description:item.description}:{}),contactEmail:"synthetic-contact@example.test",turnstileToken:"never-publish-this"}));
    const generator="import { issueBody } from "+JSON.stringify(new URL("../worker/src/github.ts",import.meta.url).href)+"; console.log(JSON.stringify("+JSON.stringify(submissions)+".map(issueBody)));";
    const generated=await execute(process.execPath,["--input-type=module","--eval",generator],{cwd:project});
    const blocks=JSON.parse(generated.stdout).map(body=>{assert.ok(body.includes("synthetic-contact@example.test"));const yaml=body.match(/(`{3,})yaml\n([\s\S]*?)\n\1/)[2];assert.ok(!yaml.includes("synthetic-contact@example.test"));assert.ok(!yaml.includes("never-publish-this"));return yaml;});
    await writeFile(path,source.replace("interpretations: []","interpretations:\n"+blocks.join("\n")));
    // Let Eleventy parse the actual issue YAML, then inspect the resulting data too.
    await writeFile(resolve(fixture,"src/roundtrip.njk"),"---\npermalink: /roundtrip.json\n---\n{% for work in collections.scripts %}{% if work.data.id == 'aal-script-0001' %}{{ work.data.interpretations | dump | safe }}{% endif %}{% endfor %}");
    await execute(process.execPath,[resolve(project,"node_modules/@11ty/eleventy/cmd.cjs")],{cwd:fixture,env:{...process.env,TURNSTILE_MODE:"",TURNSTILE_SITE_KEY:"",INTERPRETATION_API_ENDPOINT:""}});
    const parsed=JSON.parse(await readFile(resolve(fixture,"_site/roundtrip.json"),"utf8"));
    assert.deepEqual(parsed,submissions.map(({interpretationId,url,description})=>({id:interpretationId,url,...(description?{description}: {})})));
    for(const locale of ["sv","en"]){const html=await readFile(resolve(fixture,"_site",locale,"scripts/the-chair-between-us/index.html"),"utf8");assert.equal((html.match(/class="interpretation-card"/g)||[]).length,2);assert.ok(html.includes("&lt;script&gt;Fixture &amp; text&lt;/script&gt;"));assert.ok(!/<p(?:\s[^>]*)?>\s*<\/p>/.test(html));assert.doesNotMatch(html.match(/<article class="interpretation-card">([\s\S]*?)<\/article>/)[1], /<h3/);}
    const cc0 = source.replace("name: CC BY 4.0", "name: CC0 1.0").replace("https://creativecommons.org/licenses/by/4.0/", "https://creativecommons.org/publicdomain/zero/1.0/");
    await writeFile(path, cc0);
    await execute(process.execPath,[resolve(project,"node_modules/@11ty/eleventy/cmd.cjs")],{cwd:fixture,env:{...process.env,TURNSTILE_MODE:"",TURNSTILE_SITE_KEY:"",INTERPRETATION_API_ENDPOINT:"",MANUSCRIPT_API_ENDPOINT:""}});
    for(const locale of ["sv","en"]) assert.match(await readFile(resolve(fixture,"_site",locale,"scripts/the-chair-between-us/index.html"),"utf8"), /href="https:\/\/creativecommons.org\/publicdomain\/zero\/1.0\/">CC0 1.0/);
    await writeFile(path,source.replace("interpretations: []","interpretations: "+JSON.stringify([entry({credits:[{name:"synthetic@example.test"}]})])));
    await assert.rejects(execute(process.execPath,[resolve(project,"node_modules/@11ty/eleventy/cmd.cjs")],{cwd:fixture}),error=>/Unexpected interpretation field/.test(error.stdout+error.stderr));
  }finally{assert.equal(dirname(fixture),resolve(tmpdir()));assert.ok(basename(fixture).startsWith("aal-public-simple-"));await rm(fixture,{recursive:true,force:true});}
});
