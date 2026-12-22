import { ApiError } from "./errors.ts";
import { createPrivateIssue, IssueCreationError, codeBlock } from "./github.ts";
import { verifyTurnstile } from "./turnstile.ts";
import type { Fetcher } from "./github.ts";
import type { DiagnosticLogger } from "./diagnostics.ts";
import type { Env } from "./types.ts";

export interface ManuscriptBucket {
  list(options: { limit: number; cursor?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  put(key: string, value: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
}
export interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }
export const licences = {
  "CC-BY-4.0": { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
  "CC0-1.0": { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" }
} as const;
type Format = "pdf" | "fountain" | "md" | "txt";
export interface Manuscript {
  title: string; author: string; originalLanguage: string; description?: string;
  licence: keyof typeof licences; licenceConfirmed: true; contactEmail: string;
  originalName: string; format: Format; size: number;
}
export class ManuscriptError extends ApiError {
  readonly submissionId: string;
  constructor(code: string, submissionId: string) { super(503, code); this.submissionId = submissionId; }
}
function numberSetting(value: string | undefined, fallback: number, ceiling: number): number {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > ceiling) throw new ApiError(503, "manuscript_not_configured");
  return Number(value);
}

// Bound the entire multipart body before invoking formData(), including chunked requests.
async function readForm(request: Request, maximum: number): Promise<FormData> {
  const length = request.headers.get("Content-Length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum)) throw new ApiError(413, "payload_too_large");
  if (!request.body) throw new ApiError(400, "invalid_body");
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      total += value.byteLength;
      if (total > maximum) { await reader.cancel().catch(() => {}); throw new ApiError(413, "payload_too_large"); }
      chunks.push(value);
    }
  } catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(400, "invalid_body"); }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return await new Response(bytes, { headers: { "Content-Type": request.headers.get("Content-Type")! } }).formData(); }
  catch { throw new ApiError(400, "invalid_multipart"); }
}

export async function validateManuscript(form: FormData, maximum: number): Promise<{ value: Manuscript; bytes: ArrayBuffer; token: string }> {
  const keys = ["schemaVersion", "title", "author", "originalLanguage", "description", "contactEmail", "licence", "licenceConfirmed", "turnstileToken", "file"];
  for (const key of form.keys()) if (!keys.includes(key) || form.getAll(key).length !== 1) throw new ApiError(422, "validation_failed");
  const field = (name: string, max: number, required = true, multiline = false): string => {
    const raw = form.get(name);
    if (!required && raw === null) return "";
    if (typeof raw !== "string" || raw.length > max || (required && !raw.trim()) || (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(raw)) throw new ApiError(422, "validation_failed");
    return raw.trim();
  };
  if (form.get("schemaVersion") !== "1") throw new ApiError(422, "validation_failed");
  const title = field("title", 200), author = field("author", 300), description = field("description", 1000, false, true);
  let originalLanguage = field("originalLanguage", 128);
  try { originalLanguage = Intl.getCanonicalLocales(originalLanguage)[0]!; } catch { throw new ApiError(422, "validation_failed"); }
  const contactEmail = field("contactEmail", 254);
  if (!/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(contactEmail)) throw new ApiError(422, "validation_failed");
  if ([title, author, originalLanguage, description].some(value => value.toLowerCase().includes(contactEmail.toLowerCase()))) throw new ApiError(422, "contact_in_public_metadata");
  const licence = field("licence", 32);
  if (!Object.hasOwn(licences, licence) || form.get("licenceConfirmed") !== "true") throw new ApiError(422, "validation_failed");
  const token = field("turnstileToken", 2048);
  if (/\s/.test(token)) throw new ApiError(422, "validation_failed");
  const file = form.get("file");
  if (!file || typeof file === "string" || !file.name || file.name.length > 255 || /[\\/\u0000-\u001f\u007f]/.test(file.name) || !file.size) throw new ApiError(422, "invalid_file");
  if (file.size > maximum) throw new ApiError(413, "file_too_large");
  const format = file.name.split(".").pop()!.toLowerCase();
  if (!["pdf", "fountain", "md", "txt"].includes(format)) throw new ApiError(422, "invalid_file");
  const bytes = await file.arrayBuffer(), data = new Uint8Array(bytes);
  if (format === "pdf") {
    const head = new TextDecoder().decode(data.subarray(0, 8));
    const tail = new TextDecoder().decode(data.subarray(Math.max(0, data.length - 1024)));
    if (!/^%PDF-[12]\.\d/.test(head) || !/%%EOF\s*$/.test(tail)) throw new ApiError(422, "invalid_file");
  } else {
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { throw new ApiError(422, "invalid_file"); }
    if (!text.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(text) || /^\s*(?:%PDF-|\{\\rtf)/i.test(text)) throw new ApiError(422, "invalid_file");
  }
  return { value: { title, author, originalLanguage, ...(description ? { description } : {}), licence: licence as Manuscript["licence"], licenceConfirmed: true, contactEmail, originalName: file.name, format: format as Format, size: file.size }, bytes, token };
}

export async function ensureCapacity(bucket: ManuscriptBucket, maximum: number): Promise<void> {
  let count = 0, cursor: string | undefined; const seen = new Set<string>();
  do {
    const page = await bucket.list({ limit: Math.min(1000, maximum - count + 1), ...(cursor ? { cursor } : {}) });
    count += page.objects.length;
    if (count >= maximum) throw new ApiError(503, "manuscript_capacity");
    if (!page.truncated) return;
    if (!page.cursor || seen.has(page.cursor)) throw new ApiError(503, "storage_unavailable");
    cursor = page.cursor; seen.add(cursor);
  } while (true);
}

export function manuscriptIssue(value: Manuscript, submissionId: string, objectKey: string): { title: string; body: string; labels: string[] } {
  // Public manuscript data is explicitly separated from private submission details.
  const metadata = { title: value.title, author: value.author, originalLanguage: value.originalLanguage, ...(value.description ? { description: value.description } : {}), licence: licences[value.licence] };
  const structured = { schemaVersion: 1, kind: "manuscript", manuscript: metadata, privateContact: { email: value.contactEmail }, submission: { submissionId, licenceConfirmed: true, file: { originalName: value.originalName, format: value.format, size: value.size, objectKey } } };
  const body = ["# Manuscript for editorial review", "Submission ID: " + submissionId,
    "## Manuscript", codeBlock(JSON.stringify(metadata, null, 2), "json"),
    "## Licence confirmation", "The contributor explicitly confirmed the right to publish under " + licences[value.licence].name + ".",
    "## Private contact — do not publish", codeBlock(value.contactEmail),
    "## Private manuscript file", codeBlock("Original filename: " + value.originalName + "\nFormat: " + value.format + "\nSize (bytes): " + value.size + "\nR2 object key: " + objectKey),
    "Download the original manually from the private actaslife-manuscripts bucket in Cloudflare. No public or signed URL is provided. Assign the final script ID and complete the editorial metadata before manual publication.",
    "## Structured JSON (manuscript schemaVersion 1)", codeBlock(JSON.stringify(structured, null, 2), "json")].join("\n\n");
  // User titles stay on one line. The validation above rejects controls.
  return { title: "[Manuscript] " + value.title, body, labels: ["manuscript"] };
}

export async function receiveManuscript(request: Request, env: Env, fetcher: Fetcher, logger: DiagnosticLogger): Promise<string> {
  if (env.MANUSCRIPT_SUBMISSIONS_ENABLED !== "true") throw new ApiError(503, "manuscripts_disabled");
  const bucket = env.MANUSCRIPTS, limiter = env.MANUSCRIPT_RATE_LIMITER;
  if (!bucket || !limiter) throw new ApiError(503, "manuscript_not_configured");
  const maximum = numberSetting(env.MANUSCRIPT_MAX_FILE_BYTES, 5_000_000, 10_000_000);
  const capacity = numberSetting(env.MANUSCRIPT_MAX_STORED, 100, 10_000);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(new URL(request.url).hostname);
  const ip = local ? "local-development" : request.headers.get("CF-Connecting-IP");
  if (!ip || ip.length > 64 || !/^[a-z0-9:.\-]+$/i.test(ip)) throw new ApiError(503, "manuscript_not_configured");
  try { if (!(await limiter.limit({ key: "manuscript:" + ip })).success) throw new ApiError(429, "manuscript_rate_limited"); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, "manuscript_not_configured"); }
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get("Content-Type") || "") || ![null, "identity"].includes(request.headers.get("Content-Encoding"))) throw new ApiError(415, "unsupported_media_type");
  const form = await readForm(request, maximum + 65_536), result = await validateManuscript(form, maximum);
  await verifyTurnstile(result.token, request.url, env, fetcher);
  try { await ensureCapacity(bucket, capacity); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, "storage_unavailable"); }
  const submissionId = "aal-submission-" + crypto.randomUUID();
  const objectKey = "manuscripts/" + submissionId + "." + result.value.format;
  const cleanup = async (): Promise<boolean> => { try { await bucket.delete(objectKey); return true; } catch { return false; } };
  try { const stored = await bucket.put(objectKey, result.bytes, { httpMetadata: { contentType: result.value.format === "pdf" ? "application/pdf" : "text/plain; charset=utf-8" } }); if (!stored) throw new Error("Unconfirmed R2 write"); }
  catch { if (!(await cleanup())) throw new ManuscriptError("submission_unconfirmed", submissionId); throw new ApiError(503, "storage_unavailable"); }
  try { await createPrivateIssue(manuscriptIssue(result.value, submissionId, objectKey), env, fetcher, logger); }
  catch (error) {
    // A timeout/5xx may mean the issue exists: retain its file for manual reconciliation.
    if (!(error instanceof IssueCreationError) || error.uncertain) throw new ManuscriptError("submission_unconfirmed", submissionId);
    if (!(await cleanup())) throw new ManuscriptError("submission_unconfirmed", submissionId);
    throw new ApiError(error.status, error.code);
  }
  return submissionId;
}
