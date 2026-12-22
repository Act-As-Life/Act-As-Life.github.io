import { submissionConfig } from "./submission-config.mjs";
import { turnstileConfig } from "./turnstile-config.mjs";
import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import { resolve, dirname, relative, sep } from "node:path";

const root = resolve("_site");
const languages = JSON.parse(await readFile("src/_data/languages.json", "utf8"));
const site = JSON.parse(await readFile("src/_data/site.json", "utf8"));
const catalog = JSON.parse(await readFile("worker/src/script-catalog.json", "utf8"));
const scriptFiles = (await readdir("src/scripts")).filter(name => name.endsWith(".md"));
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(item => item.isDirectory() ? walk(resolve(dir, item.name)) : resolve(dir, item.name)))).flat();
}
const files = await walk(root);
const html = files.filter(path => path.endsWith(".html"));
for (const path of html) {
  const text = await readFile(path, "utf8");
  const url = "/" + relative(root, path).split(sep).join("/").replace(/index\.html$/, "");
  assert.ok(url === "/" || url === "/404.html" || languages.some(({ code }) => url.startsWith("/" + code + "/")), "Content page missing language prefix: " + url);
  const language = languages.find(({ code }) => url.startsWith("/" + code + "/"))?.code || "en";
  const suffix = languages.some(({ code }) => url.startsWith("/" + code + "/")) ? url.slice(language.length + 2) : url.slice(1);
  assert.ok(text.includes('<html lang="' + language + '">'), path + ": incorrect interface language");
  assert.equal((text.match(/<h1[ >]/g) || []).length, 1, path + ": expected one primary heading");
  assert.match(text, /<title>.+<\/title>/, path);
  assert.match(text, /<meta name="description" content="[^"]+">/, path);
  assert.ok(text.includes('<link rel="canonical" href="' + site.url + (url === "/" ? "/" : "/" + language + "/" + suffix) + '">'), "Incorrect canonical: " + url);
  for (const { code } of languages) assert.ok(text.includes('<link rel="alternate" hreflang="' + code + '" href="' + site.url + "/" + code + "/" + suffix + '">'), "Missing language alternative: " + url);
  assert.ok(text.includes('hreflang="x-default"'), "Missing default language: " + url);
  for (const [, value] of text.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(value)) continue;
    const [url, fragment] = value.split("#");
    let target = url ? resolve(url.startsWith("/") ? root : dirname(path), "." + (url.startsWith("/") ? url : "/" + url)) : path;
    if ((await stat(target)).isDirectory()) target = resolve(target, "index.html");
    assert.ok(files.includes(target), path + ": broken link " + value);
    if (fragment && target.endsWith(".html")) assert.ok((await readFile(target, "utf8")).includes('id="' + fragment + '"'), "Missing anchor: " + value);
  }
}
for (const file of scriptFiles) {
  const slug = file.slice(0, -3);
  const original = await readFile(resolve(root, "en", "scripts", slug, "index.html"), "utf8");
  const body = text => text.match(/<article class="script-text" lang="([^"]+)">([\s\S]*?)<\/article>/)?.slice(1);
  assert.ok(body(original), "Missing original script body: " + slug);
  for (const { code } of languages) {
    const localized = await readFile(resolve(root, code, "scripts", slug, "index.html"), "utf8");
    assert.deepEqual(body(localized), body(original), "Script text or original language changed: " + code + "/" + slug);
  }
}
for (const path of files.filter(path => path.endsWith(".pdf"))) {
  const pdf = await readFile(path);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-", "Invalid PDF download: " + path);
}
const sitemap = await readFile(resolve(root, "sitemap.xml"), "utf8");
const scriptIds = new Set();
for (const file of scriptFiles) for (const { code } of languages) {
  const slug = file.slice(0, -3);
  assert.ok(sitemap.includes(site.url + "/" + code + "/scripts/" + slug + "/"), "Missing localized script in sitemap");
  const page = await readFile(resolve(root, code, "scripts", slug, "index.html"), "utf8");
  for (const [, card] of page.matchAll(/<article class="interpretation-card">([\s\S]*?)<\/article>/g)) assert.match(card, /href="https:\/\//, "Every interpretation needs an HTTPS link");
  const form = await readFile(resolve(root, code, "scripts", slug, "share/index.html"), "utf8");
  assert.ok(form.includes('data-turnstile-site-key="' + turnstileConfig().siteKey + '"'), "Configured Turnstile key missing");
  assert.ok(form.includes('data-submission-endpoint="' + submissionConfig().endpoint + '"'), "Configured submission endpoint missing");
  const id = form.match(/data-script-id="([^"]+)"/)?.[1];
  assert.ok(id && Object.hasOwn(catalog, id), "Script missing from Worker catalog: " + slug);
  assert.ok(form.includes('name="scriptId" value="' + id + '"'), "Permanent script context mismatch"); scriptIds.add(id);
  assert.ok(!form.includes('type="checkbox"') && !form.includes("data-credit-rows"), "Unexpected structured credits or consents");
  assert.match(form, /id="contact-email"[^>]*type="email"[^>]*maxlength="254"/);
  assert.doesNotMatch(form.match(/<input id="contact-email"[^>]*>/)[0], /\brequired\b/);
  assert.ok(!/id="(?:interpretation-title|interpretation-languages|credits)"/.test(form), "Obsolete structured fields must not return");
  assert.ok(form.includes('maxlength="1000"'), "Optional text limit missing");
  assert.ok(form.includes('mailto:' + site.contactEmail), "Public contact address missing");
  assert.ok(form.includes('type="module" src="/assets/interpretations/form.js"'), "Form controller missing");
  assert.ok(form.includes('data-form-fields disabled'), "Form must initially prevent submission");
}
assert.deepEqual([...scriptIds].sort(), Object.keys(catalog).sort(), "Published scripts and Worker catalog must agree");
console.log("Checked " + html.length + " HTML pages: language metadata, links, routes, script bodies, PDF downloads and Worker catalog.");

for (const { code } of languages) {
  const manuscript = await readFile(resolve(root, code, "submit-script/index.html"), "utf8");
  assert.ok(manuscript.includes('data-submission-endpoint="' + submissionConfig(process.env, "manuscript").endpoint + '"'));
  assert.ok(manuscript.includes('enctype="multipart/form-data"'));
  assert.match(manuscript, /name="file"[^>]*type="file"[^>]*required[^>]*accept=".pdf,.fountain,.md,.txt"/);
  assert.ok(manuscript.includes("https://creativecommons.org/licenses/by/4.0/legalcode"));
  assert.ok(manuscript.includes("https://creativecommons.org/publicdomain/zero/1.0/legalcode"));
  assert.ok(manuscript.includes('name="contactEmail" type="email" autocomplete="email" required'));
  assert.ok(manuscript.includes('name="licenceConfirmed" required'));
  assert.ok(manuscript.includes('href="/' + code + '/submit-script/" aria-current="page"'));
}
