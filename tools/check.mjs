import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import { resolve, dirname } from "node:path";

const root = resolve("_site");
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(item => item.isDirectory() ? walk(resolve(dir, item.name)) : resolve(dir, item.name)))).flat();
}
const files = await walk(root);
const html = files.filter(path => path.endsWith(".html"));
for (const path of html) {
  const text = await readFile(path, "utf8");
  assert.match(text, /<html lang="en">/, path);
  assert.equal((text.match(/<h1[ >]/g) || []).length, 1, `${path}: expected one primary heading`);
  assert.match(text, /<title>.+<\/title>/, path);
  assert.match(text, /<meta name="description" content="[^"]+">/, path);
  for (const [, value] of text.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(value)) continue;
    const [url, fragment] = value.split("#");
    let target = url ? resolve(url.startsWith("/") ? root : dirname(path), `.${url.startsWith("/") ? url : "/" + url}`) : path;
    if ((await stat(target)).isDirectory()) target = resolve(target, "index.html");
    assert.ok(files.includes(target), `${path}: broken link ${value}`);
    if (fragment && target.endsWith(".html")) assert.ok((await readFile(target, "utf8")).includes(`id="${fragment}"`), `Missing anchor: ${value}`);
  }
}
const sample = await readFile(resolve(root, "scripts/the-chair-between-us/index.html"), "utf8");
assert.match(sample, /Demonstration content/);
assert.match(sample, /Layout example/);
assert.ok(!sample.includes("Watch on the video platform"), "Placeholder must not produce a video link");
const pdf = await readFile(resolve(root, "downloads/the-chair-between-us.pdf"));
assert.ok(pdf.subarray(0, 5).toString() === "%PDF-", "Download must be a PDF");
console.log(`Checked ${html.length} HTML pages: metadata, local links, anchors, example labels and PDF download.`);
