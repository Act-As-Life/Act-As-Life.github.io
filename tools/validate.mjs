import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";

export function validateScript(data) {
  const fail = message => { throw new Error(`${data.page.inputPath}: ${message}`); };
  if (typeof data.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(data.id)) fail("Provide a permanent, language-independent script id");
  for (const field of ["title", "author", "description", "scriptLanguage", "languageName", "genre"]) {
    if (typeof data[field] !== "string" || !data[field].trim()) fail(`Missing text field: ${field}`);
  }
  try { new Intl.Locale(data.scriptLanguage); } catch { fail("scriptLanguage must be a language tag such as en or sv"); }
  for (const field of ["roles", "durationMinutes"]) {
    if (!Number.isInteger(data[field]) || data[field] < 1) fail(`${field} must be a positive whole number`);
  }
  const https = value => {
    try { return new URL(value).protocol === "https:"; } catch { return false; }
  };
  if (!data.licence?.name || !https(data.licence?.url)) fail("Provide a licence name and HTTPS URL");
  if (!Array.isArray(data.downloads) || !data.downloads.length) fail("Provide downloadable files");
  let hasPdf = false;
  for (const file of data.downloads) {
    if (!file.label || !file.url?.startsWith("/downloads/")) fail("Downloads need a label and a /downloads/ URL");
    const root = resolve("src/downloads") + sep;
    const path = resolve("src", `.${file.url}`);
    if (!path.startsWith(root) || !existsSync(path)) fail(`Download does not exist: ${file.url}`);
    if (file.url.endsWith(".pdf")) hasPdf = true;
  }
  if (!hasPdf) fail("Include a PDF download");
  if (data.interpretations !== undefined && !Array.isArray(data.interpretations)) fail("interpretations must be a list");
  for (const item of data.interpretations || []) {
    if (!item.title || !item.description) fail("Interpretations need a title and description");
    if (!Array.isArray(item.credits) || !item.credits.length || item.credits.some(person => !person.name || !person.role)) fail("Interpretations need credits with names and roles");
    if (item.example) {
      if (!data.example || item.url || item.published) fail("Placeholder interpretations belong only on example scripts and cannot have a video URL or date");
    } else {
      if (!https(item.url)) fail("Real interpretations need an HTTPS video URL");
      const date = item.published instanceof Date ? item.published.toISOString().slice(0, 10) : String(item.published);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) fail("Use a valid YYYY-MM-DD publication date");
    }
  }
}
