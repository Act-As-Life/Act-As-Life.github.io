import type { Env, ReceivedSubmission } from "./types.ts";
import { MAX_ISSUE_BYTES } from "./types.ts";
import { ApiError } from "./errors.ts";
import { consoleDiagnostics, emitDiagnostic, readGitHubErrorMessage, safeException } from "./diagnostics.ts";
import type { DiagnosticLogger, ExceptionFormatter } from "./diagnostics.ts";
import catalogData from "./script-catalog.json" with { type: "json" };

export type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
const catalog: Record<string, { title: string; originalLanguage: string }> = catalogData;

function codeBlock(value: string, language = "text"): string {
  const runs = value.match(/\x60+/g) || [];
  const fence = String.fromCharCode(96).repeat(Math.max(3, ...runs.map(run => run.length + 1)));
  return fence + language + "\n" + value + "\n" + fence;
}

export function issueBody(submission: ReceivedSubmission): string {
  const work = submission.interpretation;
  const credits = work.credits.map(credit => credit.name + " — " + credit.role + (credit.character ? " — character: " + credit.character : "") + (credit.roleDetails ? " — " + credit.roleDetails : "")).join("\n");
  // User text stays in dynamically sized code fences: no Markdown, mentions or HTML is executed.
  return [
    "# Interpretation for administrative review",
    "Submission ID: " + submission.submissionId,
    "Submitted at (UTC): " + submission.submittedAt,
    "## Script", codeBlock(catalog[submission.script.id]!.title + "\nID: " + submission.script.id + "\nOriginal language: " + submission.script.originalLanguage),
    "## Interpretation title", codeBlock(work.title),
    "## Recording link", codeBlock(work.videoUrl),
    "Interface language: " + submission.interfaceLanguage,
    "Interpretation languages: " + work.languages.join(", "),
    "## Cast and crew", codeBlock(credits),
    "## Description and artistic choices", codeBlock(work.description || "(not provided)"),
    "## Private contact — do not publish", codeBlock(submission.privateContact.email),
    "Sharing rights confirmed: yes. Permission to publish credits confirmed: yes.",
    "## Complete structured JSON (schemaVersion 1)", codeBlock(JSON.stringify(submission, null, 2), "json")
  ].join("\n\n");
}

export async function createIssue(submission: ReceivedSubmission, env: Env, fetcher: Fetcher, logger: DiagnosticLogger = consoleDiagnostics, formatException: ExceptionFormatter = safeException): Promise<void> {
  const owner = env.GITHUB_OWNER || "";
  const repo = env.GITHUB_REPO || "";
  const token = env.GITHUB_TOKEN?.trim();
  if (!token || !/^[a-z0-9][a-z0-9-]*$/i.test(owner) || !/^[a-z0-9_.-]+$/i.test(repo) || [".", ".."].includes(repo)) throw new ApiError(503, "service_not_configured");
  const body = issueBody(submission);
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
    try { response = await fetcher(destination, { ...init, method }); }
    catch (error) {
      emitDiagnostic(logger, { event: "github_exception", phase: "fetch", method, destination, ...formatException(error) });
      throw error;
    }
    emitDiagnostic(logger, { event: "github_response", method, destination, status: response.status });
    if (response.status !== expectedStatus) {
      const message = await readGitHubErrorMessage(response);
      emitDiagnostic(logger, { event: "github_error", method, destination, status: response.status, message });
      throw new ApiError(502, "github_unavailable");
    }
    return response;
  }
  try {
    // Fail closed: never write contact information into a public or internal repository.
    const metadata = await githubRequest("GET", endpoint, { headers, signal: controller.signal, redirect: "manual" }, 200);
    let info: unknown;
    try { info = await metadata.json(); }
    catch (error) {
      emitDiagnostic(logger, { event: "github_exception", phase: "response", method: "GET", destination: endpoint, ...formatException(error) });
      throw error;
    }
    if (typeof info !== "object" || !info || !("private" in info) || info.private !== true || !("visibility" in info) || info.visibility !== "private" || !("has_issues" in info) || info.has_issues !== true) throw new ApiError(503, "repository_unavailable");
    const response = await githubRequest("POST", endpoint + "/issues", {
      method: "POST", headers, signal: controller.signal, redirect: "manual",
      body: JSON.stringify({ title: "[Interpretation] " + submission.interpretation.title, body })
    }, 201);
    // Successful response bodies, private issue URLs, headers and submission data are never logged.
    await response.body?.cancel().catch(() => {});
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? "github_timeout" : "github_unavailable");
  } finally { clearTimeout(timer); }
}
