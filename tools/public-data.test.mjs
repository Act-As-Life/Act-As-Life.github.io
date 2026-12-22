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
  for(const key of ["title","credits","personId","email","contactEmail","privateContact","languages","published","submissionId","schemaVersion"])assert.throws(()=>validateInterpretations(script([entry({[key]:{nested:"synthetic"}})])),/Unexpected/);
});
test("permanent IDs and HTTPS requirements are enforced globally",()=>{
  for(const bad of [undefined,"slug","aal-interpretation-not-a-uuid"])assert.throws(()=>validateInterpretations(script([entry({id:bad})])),/id/);
  for(const url of ["http://video.example.test/1","https://user:password@video.example.test/1","javascript:alert(1)",null])assert.throws(()=>validateInterpretations(script([entry({url})])),/HTTPS/);
  assert.throws(()=>validateInterpretations(script([entry(),entry()])),/Duplicate/);
  assert.throws(()=>validatePublicIds([script(),{...script(),id:"aal-script-other"}]),/across scripts/);
  assert.throws(()=>validatePublicIds([script([]),script([])]),/script id/);
});
test("issue YAML round-trips through an isolated synthetic Eleventy script on both languages",async()=>{
  const project=fileURLToPath(new URL("../",import.meta.url)),fixture=await mkdtemp(resolve(tmpdir(),"aal-public-simple-")),execute=promisify(execFile);
  try{
    for(const dir of ["src","tools"])await cp(resolve(project,dir),resolve(fixture,dir),{recursive:true});
    await cp(resolve(project,"eleventy.config.js"),resolve(fixture,"eleventy.config.js"));await writeFile(resolve(fixture,"package.json"),'{"type":"module"}');
    const {scriptId}=JSON.parse(await readFile(resolve(project,"worker/examples/submission.json"),"utf8"));
    const {readdir}=await import("node:fs/promises");
    for(const file of await readdir(resolve(fixture,"src/scripts")))if(file.endsWith(".md"))await rm(resolve(fixture,"src/scripts",file));
    await writeFile(resolve(fixture,"src/downloads/fixture.pdf"),"%PDF-1.4\n%%EOF\n");
    const source="---\nid: "+scriptId+"\ntitle: Synthetic fixture\nauthor: Synthetic Writer\ndescription: Synthetic test script\nscriptLanguage: en\nlanguageName: English\ngenre: Drama\nroles: 2\ndurationMinutes: 1\nlicence:\n  name: CC BY 4.0\n  url: https://creativecommons.org/licenses/by/4.0/\ndownloads:\n  - label: PDF\n    url: /downloads/fixture.pdf\ninterpretations: []\n---\n## Synthetic scene\n\nSynthetic dialogue.\n";
    const path=resolve(fixture,"src/scripts/fixture-script.md");
    const description="<script>Fixture & text</script>\n\nQuoted: \"yes\" # still text\nBackslash: \\\n---\nname: injected\n\u0085\u2028\u2029";
    const submissions=[entry(),entry({id:"aal-interpretation-b48d37c0-61a6-4c0e-afdc-7a41d9b03624",description})].map(item=>({schemaVersion:2,interpretationId:item.id,scriptId,url:item.url,...(item.description?{description:item.description}:{}),contactEmail:"synthetic-contact@example.test",turnstileToken:"never-publish-this"}));
    const generator="import { issueBody } from "+JSON.stringify(new URL("../worker/src/github.ts",import.meta.url).href)+"; console.log(JSON.stringify("+JSON.stringify(submissions)+".map(issueBody)));";
    const generated=await execute(process.execPath,["--input-type=module","--eval",generator],{cwd:project});
    const blocks=JSON.parse(generated.stdout).map(body=>{assert.ok(body.includes("synthetic-contact@example.test"));const yaml=body.match(/(`{3,})yaml\n([\s\S]*?)\n\1/)[2];assert.ok(!yaml.includes("synthetic-contact@example.test"));assert.ok(!yaml.includes("never-publish-this"));return yaml;});
    await writeFile(path,source.replace("interpretations: []","interpretations:\n"+blocks.join("\n")));
    await writeFile(resolve(fixture,"src/roundtrip.njk"),"---\npermalink: /roundtrip.json\n---\n{% for work in collections.scripts %}{% if work.data.id == '"+scriptId+"' %}{{ work.data.interpretations | dump | safe }}{% endif %}{% endfor %}");
    const build=()=>execute(process.execPath,[resolve(project,"node_modules/@11ty/eleventy/cmd.cjs")],{cwd:fixture,env:{...process.env,TURNSTILE_MODE:"",TURNSTILE_SITE_KEY:"",INTERPRETATION_API_ENDPOINT:"",MANUSCRIPT_API_ENDPOINT:""}});
    await build();
    assert.deepEqual(JSON.parse(await readFile(resolve(fixture,"_site/roundtrip.json"),"utf8")),submissions.map(({interpretationId,url,description})=>({id:interpretationId,url,...(description?{description}:{})})));
    for(const locale of ["sv","en"]){const html=await readFile(resolve(fixture,"_site",locale,"scripts/fixture-script/index.html"),"utf8");assert.equal((html.match(/class="interpretation-card"/g)||[]).length,2);assert.ok(html.includes("&lt;script&gt;Fixture &amp; text&lt;/script&gt;"));assert.ok(!/<p(?:\s[^>]*)?>\s*<\/p>/.test(html));assert.doesNotMatch(html.match(/<article class="interpretation-card">([\s\S]*?)<\/article>/)[1],/<h3/);}
    await writeFile(path,source.replace("name: CC BY 4.0","name: CC0 1.0").replace("https://creativecommons.org/licenses/by/4.0/","https://creativecommons.org/publicdomain/zero/1.0/"));
    await build();
    for(const locale of ["sv","en"])assert.match(await readFile(resolve(fixture,"_site",locale,"scripts/fixture-script/index.html"),"utf8"),/href="https:\/\/creativecommons.org\/publicdomain\/zero\/1.0\/">CC0 1.0/);
    await writeFile(path,source.replace("interpretations: []","interpretations: "+JSON.stringify([entry({credits:[{name:"synthetic@example.test"}]})])));
    await assert.rejects(build(),error=>/Unexpected interpretation field/.test(error.stdout+error.stderr));
  }finally{assert.equal(dirname(fixture),resolve(tmpdir()));assert.ok(basename(fixture).startsWith("aal-public-simple-"));await rm(fixture,{recursive:true,force:true});}
});
