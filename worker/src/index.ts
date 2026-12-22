import { receiveManuscript, ManuscriptError } from "./manuscript.ts";
import { ApiError } from "./errors.ts";
import { validateSubmission } from "./validation.ts";
import { createIssue } from "./github.ts";
import { verifyTurnstile } from "./turnstile.ts";
import { consoleDiagnostics } from "./diagnostics.ts";
import type { DiagnosticLogger } from "./diagnostics.ts";
import type { Fetcher } from "./github.ts";
import type { Env, ReceivedSubmission } from "./types.ts";
import { MAX_REQUEST_BYTES } from "./types.ts";

async function readJson(request: Request): Promise<unknown> {
  const length = request.headers.get("Content-Length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BYTES)) throw new ApiError(413, "payload_too_large");
  if (!request.body) throw new ApiError(400, "invalid_json");
  const reader = request.body.getReader();
  let total = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new ApiError(413, "payload_too_large");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "invalid_body");
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new ApiError(400, "invalid_json"); }
}

export function createWorker(fetcher: Fetcher = fetch, logger: DiagnosticLogger = consoleDiagnostics) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin", "X-Content-Type-Options": "nosniff" });
      const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
      const origin = request.headers.get("Origin");
      const origins = (env.ALLOWED_ORIGINS || "").split(",").map(item => item.trim()).filter(Boolean);
      if (origin && !origins.includes(origin)) return reply(403, { error: { code: "origin_not_allowed" } });
      if (origin) headers.set("Access-Control-Allow-Origin", origin);
      const path = new URL(request.url).pathname;
      if (!["/api/submit-interpretation", "/api/submit-manuscript"].includes(path)) return reply(404, { error: { code: "not_found" } });
      if (request.method === "OPTIONS") {
        const method = request.headers.get("Access-Control-Request-Method");
        const requested = (request.headers.get("Access-Control-Request-Headers") || "").toLowerCase().split(",").map(item => item.trim()).filter(Boolean);
        if (method !== "POST" || requested.some(name => name !== "content-type")) return reply(403, { error: { code: "preflight_not_allowed" } });
        headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Content-Type");
        headers.set("Access-Control-Max-Age", "600");
        return new Response(null, { status: 204, headers });
      }
      if (request.method !== "POST") {
        headers.set("Allow", "POST, OPTIONS");
        return reply(405, { error: { code: "method_not_allowed" } });
      }
      if (path === "/api/submit-manuscript") {
        try { const submissionId = await receiveManuscript(request, env, fetcher, logger); return reply(201, { submissionId }); }
        catch (error) {
          if (error instanceof ManuscriptError) return reply(error.status, { error: { code: error.code }, submissionId: error.submissionId });
          if (error instanceof ApiError) { if (error.status === 429) headers.set("Retry-After", "60"); return reply(error.status, { error: { code: error.code } }); }
          return reply(500, { error: { code: "internal_error" } });
        }
      }
      if (request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json" || ![null, "identity"].includes(request.headers.get("Content-Encoding"))) return reply(415, { error: { code: "unsupported_media_type" } });
      try {
        const input = await readJson(request);
        if (input && typeof input === "object" && "schemaVersion" in input && input.schemaVersion !== 2) throw new ApiError(409, "unsupported_schema");
        const result = validateSubmission(input);
        if (!result.ok) return reply(422, { error: { code: "validation_failed", fields: result.fields } });
        await verifyTurnstile(result.turnstileToken, request.url, env, fetcher);
        const submission: ReceivedSubmission = { ...result.value, interpretationId: "aal-interpretation-" + crypto.randomUUID() };
        await createIssue(submission, env, fetcher, logger);
        return reply(201, { interpretationId: submission.interpretationId });
      } catch (error) {
        return error instanceof ApiError ? reply(error.status, { error: { code: error.code } }) : reply(500, { error: { code: "internal_error" } });
      }
    }
  };
}

export default createWorker();
