import catalogData from "./script-catalog.json" with { type: "json" };
import { canonicalLanguageTag } from "./languages.ts";
import { ROLE_CODES } from "./types.ts";
import type { Submission, Credit, Role } from "./types.ts";

const catalog: Record<string, { title: string; originalLanguage: string }> = catalogData;
const roles = new Set<string>(ROLE_CODES);
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
export type ValidationResult = { ok: true; value: Submission; turnstileToken: string } | { ok: false; fields: string[] };

export function validateSubmission(input: unknown): ValidationResult {
  const fields = new Set<string>();
  const fail = (path: string) => { fields.add(path); };
  function record(value: unknown, path: string, keys: string[]): Record<string, unknown> {
    if (!object(value)) { fail(path); return {}; }
    if (Object.keys(value).some(key => !keys.includes(key))) fail(path);
    return value;
  }
  function text(value: unknown, path: string, max: number, required = true, multiline = false): string {
    if (!required && value === undefined) return "";
    if (typeof value !== "string") { fail(path); return ""; }
    const trimmed = value.trim();
    if ((required && !trimmed) || value.length > max || (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value)) fail(path);
    return trimmed;
  }
  function language(value: unknown, path: string): string {
    const tag = text(value, path, 128);
    try { return canonicalLanguageTag(tag); } catch { fail(path); return ""; }
  }

  const root = record(input, "$", ["schemaVersion", "script", "interfaceLanguage", "interpretation", "privateContact", "consent", "turnstileToken"]);
  const turnstileToken = text(root.turnstileToken, "turnstileToken", 2048);
  if (/\s/.test(turnstileToken)) fail("turnstileToken");
  if (root.schemaVersion !== 1) fail("schemaVersion");
  const script = record(root.script, "script", ["id", "originalLanguage"]);
  const id = text(script.id, "script.id", 100);
  const originalLanguage = language(script.originalLanguage, "script.originalLanguage");
  if (!Object.hasOwn(catalog, id)) fail("script.id");
  else if (originalLanguage !== canonicalLanguageTag(catalog[id]!.originalLanguage)) fail("script.originalLanguage");
  if (root.interfaceLanguage !== "sv" && root.interfaceLanguage !== "en") fail("interfaceLanguage");

  const work = record(root.interpretation, "interpretation", ["title", "videoUrl", "languages", "credits", "description"]);
  const title = text(work.title, "interpretation.title", 200);
  let videoUrl = text(work.videoUrl, "interpretation.videoUrl", 2048);
  try {
    const parsed = new URL(videoUrl);
    if (!/^https?:\/\//i.test(videoUrl) || !["http:", "https:"].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) throw Error();
    videoUrl = parsed.href;
  } catch { fail("interpretation.videoUrl"); }
  const languages: string[] = [];
  if (!Array.isArray(work.languages) || work.languages.length < 1 || work.languages.length > 16) fail("interpretation.languages");
  else for (const tag of work.languages) {
    const normalized = language(tag, "interpretation.languages");
    if (normalized && !languages.includes(normalized)) languages.push(normalized);
  }
  if (languages.join(",").length > 512 || (languages.includes("zxx") && languages.length !== 1)) fail("interpretation.languages");

  const credits: Credit[] = [];
  if (!Array.isArray(work.credits) || work.credits.length < 1 || work.credits.length > 50) fail("interpretation.credits");
  else work.credits.forEach((value, index) => {
    const path = "interpretation.credits[" + index + "]";
    const credit = record(value, path, ["name", "role", "character", "roleDetails"]);
    const name = text(credit.name, path + ".name", 160);
    const role = text(credit.role, path + ".role", 40);
    if (!roles.has(role)) fail(path + ".role");
    const character = role === "actor" ? text(credit.character, path + ".character", 160, false) : "";
    if (role !== "actor" && credit.character !== undefined) fail(path + ".character");
    const roleDetails = role === "other" ? text(credit.roleDetails, path + ".roleDetails", 120) : "";
    if (role !== "other" && credit.roleDetails !== undefined) fail(path + ".roleDetails");
    credits.push({ name, role: role as Role, ...(character ? { character } : {}), ...(roleDetails ? { roleDetails } : {}) });
  });
  const description = text(work.description, "interpretation.description", 5000, false, true);
  const contact = record(root.privateContact, "privateContact", ["email"]);
  const email = text(contact.email, "privateContact.email", 254);
  if (!/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/u.test(email)) fail("privateContact.email");
  const consent = record(root.consent, "consent", ["shareRecording", "publishCredits"]);
  if (consent.shareRecording !== true) fail("consent.shareRecording");
  if (consent.publishCredits !== true) fail("consent.publishCredits");
  if (fields.size) return { ok: false, fields: [...fields] };
  return { ok: true, turnstileToken, value: {
    schemaVersion: 1, script: { id, originalLanguage }, interfaceLanguage: root.interfaceLanguage as "sv" | "en",
    interpretation: { title, videoUrl, languages, credits, description },
    privateContact: { email }, consent: { shareRecording: true, publishCredits: true }
  } };
}
