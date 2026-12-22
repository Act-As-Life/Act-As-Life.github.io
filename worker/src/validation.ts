import catalog from "./script-catalog.json" with { type: "json" };
import type { Submission } from "./types.ts";
export type ValidationResult = { ok: true; value: Submission; turnstileToken: string } | { ok: false; fields: string[] };
export function validateSubmission(input: unknown): ValidationResult {
  const fields: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, fields: ["$"] };
  const root = input as Record<string, unknown>;
  if (Object.keys(root).some(key => !["schemaVersion", "scriptId", "url", "description", "contactEmail", "turnstileToken"].includes(key))) fields.push("$");
  if (root.schemaVersion !== 2) fields.push("schemaVersion");
  if (typeof root.scriptId !== "string" || !Object.hasOwn(catalog, root.scriptId)) fields.push("scriptId");
  let url = "";
  try {
    if (typeof root.url !== "string" || root.url.length > 2048 || /[\u0000-\u0020\u007f]/.test(root.url.trim())) throw Error();
    const parsed = new URL(root.url.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.href.length > 2048) throw Error();
    url = parsed.href;
  } catch { fields.push("url"); }
  let description = "";
  if (root.description !== undefined) {
    if (typeof root.description !== "string" || root.description.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(root.description)) fields.push("description");
    else description = root.description.trim();
  }
  let contactEmail = "";
  if (root.contactEmail !== undefined) {
    if (typeof root.contactEmail !== "string" || root.contactEmail.length > 254 || /[\u0000-\u001f\u007f]/.test(root.contactEmail) || (root.contactEmail.trim() && !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(root.contactEmail.trim()))) fields.push("contactEmail");
    else contactEmail = root.contactEmail.trim();
  }
  if (typeof root.turnstileToken !== "string" || !root.turnstileToken || root.turnstileToken.length > 2048 || /\s|[\u0000-\u001f\u007f]/.test(root.turnstileToken)) fields.push("turnstileToken");
  if (fields.length) return { ok: false, fields };
  const value: Submission = { schemaVersion: 2, scriptId: root.scriptId as string, url };
  if (description) value.description = description;
  if (contactEmail) value.contactEmail = contactEmail;
  return { ok: true, value, turnstileToken: root.turnstileToken as string };
}
