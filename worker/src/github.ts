import type { Env, ReceivedSubmission } from "./types.ts";
import { MAX_ISSUE_BYTES } from "./types.ts";
import { ApiError } from "./errors.ts";
import { consoleDiagnostics, emitDiagnostic, readGitHubErrorMessage, safeException } from "./diagnostics.ts";
import type { DiagnosticLogger } from "./diagnostics.ts";
import catalogData from "./script-catalog.json" with { type: "json" };

export type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
const catalog: Record<string, { title: string }> = catalogData;

export function codeBlock(value: string, language = "text"): string {
  const runs = value.match(/\x60+/g) || [];
  const fence = String.fromCharCode(96).repeat(Math.max(3, ...runs.map(run => run.length + 1)));
  return fence + language + "\n" + value + "\n" + fence;
}

// JSON double-quoted scalars are YAML-compatible. Escape Unicode line separators
// too, so no user text can introduce a physical YAML line or front-matter fence.
function yamlString(value: string): string {
  return JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, character => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
}

export function interpretationYaml(submission: ReceivedSubmission): string {
  return [
    "  - id: " + yamlString(submission.interpretationId),
    "    url: " + yamlString(submission.url),
    ...(submission.description ? ["    description: " + yamlString(submission.description)] : [])
  ].join("\n");
}

export function issueBody(submission: ReceivedSubmission): string {
  const structured = { schemaVersion: 2, interpretationId: submission.interpretationId, scriptId: submission.scriptId, url: submission.url, ...(submission.description ? { description: submission.description } : {}), ...(submission.contactEmail ? { contactEmail: submission.contactEmail } : {}) };
  return [
    "# Interpretation for editorial review",
    "Interpretation ID: " + submission.interpretationId,
    "## Script", codeBlock(catalog[submission.scriptId]!.title + "\nID: " + submission.scriptId),
    "## Public recording", codeBlock(submission.url),
    ...(submission.description ? ["## Short text (edit before publication if needed)", codeBlock(submission.description)] : []),
    ...(submission.contactEmail ? ["## Contact email (private — do not publish)", codeBlock(submission.contactEmail)] : []),
    "## Ready-to-publish YAML", "Copy the entry below under interpretations in the script metadata. Review and edit the description before publication if needed. Never copy private contact details into the manuscript.", codeBlock(interpretationYaml(submission), "yaml"),
    "## Structured JSON (schemaVersion 2)", codeBlock(JSON.stringify(structured, null, 2), "json")
  ].join("\n\n");
}

export async function createIssue(submission: ReceivedSubmission, env: Env, fetcher: Fetcher, logger: DiagnosticLogger = consoleDiagnostics): Promise<void> {
  return createPrivateIssue({ title: "[Interpretation] " + catalog[submission.scriptId]!.title, body: issueBody(submission), labels: ["interpretation"] }, env, fetcher, logger);
}
export class IssueCreationError extends ApiError {
  readonly uncertain: boolean;
  constructor(error: ApiError, uncertain: boolean) { super(error.status, error.code); this.uncertain = uncertain; }
}
export async function createPrivateIssue(issue: { title: string; body: string; labels: string[] }, env: Env, fetcher: Fetcher, logger: DiagnosticLogger = consoleDiagnostics): Promise<void> {
  const outcome = { uncertain: false };
  try { await sendPrivateIssue(issue, env, fetcher, logger, outcome); }
  catch (error) { throw new IssueCreationError(error instanceof ApiError ? error : new ApiError(502, "github_unavailable"), outcome.uncertain); }
}
async function sendPrivateIssue(issue: { title: string; body: string; labels: string[] }, env: Env, fetcher: Fetcher, logger: DiagnosticLogger, outcome: { uncertain: boolean }): Promise<void> {
  const owner = env.GITHUB_OWNER || "";
  const repo = env.GITHUB_REPO || "";
  const token = env.GITHUB_TOKEN?.trim();
  if (!token || !/^[a-z0-9][a-z0-9-]*$/i.test(owner) || !/^[a-z0-9_.-]+$/i.test(repo) || [".", ".."].includes(repo)) throw new ApiError(503, "service_not_configured");
  const body = issue.body;
  if (new TextEncoder().encode(body).byteLength > MAX_ISSUE_BYTES) throw new ApiError(413, "payload_too_large");
  const endpoint = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo);
  // Workers on this compatibility date support manual/follow, but not redirect: error.
  // manual never forwards credentials; any redirect status is rejected by githubRequest.
  const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "Act-As-Life-Submissions", "Content-Type": "application/json" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  async function githubRequest(method: "GET" | "POST", destination: string, init: RequestInit, expectedStatus: number): Promise<Response> {
    emitDiagnostic(logger, { event: "github_request", method, destination });
    let response: Response;
    if (method === "POST") outcome.uncertain = true;
    try { response = await fetcher(destination, { ...init, method }); }
    catch (error) {
      emitDiagnostic(logger, { event: "github_exception", phase: "fetch", method, destination, ...safeException(error) });
      throw error;
    }
    emitDiagnostic(logger, { event: "github_response", method, destination, status: response.status });
    if (method === "POST" && [400, 401, 403, 404, 405, 410, 413, 415, 422, 429].includes(response.status)) outcome.uncertain = false;
    if (response.status !== expectedStatus) {
      const message = await readGitHubErrorMessage(response);
      emitDiagnostic(logger, { event: "github_error", method, destination, status: response.status, message });
      throw new ApiError(502, "github_unavailable");
    }
    return response;
  }
  try {
    // Fail closed: write interpretation submissions only into a private repository.
    const metadata = await githubRequest("GET", endpoint, { headers, signal: controller.signal, redirect: "manual" }, 200);
    let info: unknown;
    try { info = await metadata.json(); }
    catch (error) {
      emitDiagnostic(logger, { event: "github_exception", phase: "response", method: "GET", destination: endpoint, ...safeException(error) });
      throw error;
    }
    if (typeof info !== "object" || !info || !("private" in info) || info.private !== true || !("visibility" in info) || info.visibility !== "private" || !("has_issues" in info) || info.has_issues !== true) throw new ApiError(503, "repository_unavailable");
    const response = await githubRequest("POST", endpoint + "/issues", {
      method: "POST", headers, signal: controller.signal, redirect: "manual",
      body: JSON.stringify({ title: issue.title, body, labels: issue.labels })
    }, 201);
    // Successful response bodies, private issue URLs, headers and submission data are never logged.
    await response.body?.cancel().catch(() => {});
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? "github_timeout" : "github_unavailable");
  } finally { clearTimeout(timer); }
}
