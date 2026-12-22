import { validateInterpretations } from "./public-data.mjs";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";

export function validateScript(data) {
  const fail = message => { throw new Error(`${data.page.inputPath}: ${message}`); };
  if (["contactEmail", "privateContact", "email", "turnstileToken", "licenceConfirmed", "submissionId", "objectKey"].some(key => Object.hasOwn(data, key))) fail("Private submission fields must not be added to public script metadata");
  // Eleventy also supplies the existing public endpoint configuration as data.submission.
  if (Object.hasOwn(data, "submission") && (!data.submission || typeof data.submission !== "object" || Object.keys(data.submission).some(key => !["endpoint", "local"].includes(key)))) fail("Private submission fields must not be added to public script metadata");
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
  validateInterpretations(data);
}
