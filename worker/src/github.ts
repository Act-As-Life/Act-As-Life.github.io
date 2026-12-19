import type { Env, ReceivedSubmission } from "./types.ts";
import { MAX_ISSUE_BYTES } from "./types.ts";
import { ApiError } from "./errors.ts";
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

export async function createIssue(submission: ReceivedSubmission, env: Env, fetcher: Fetcher): Promise<void> {
  const owner = env.GITHUB_OWNER || "";
  const repo = env.GITHUB_REPO || "";
  const token = env.GITHUB_TOKEN?.trim();
  if (!token || !/^[a-z0-9][a-z0-9-]*$/i.test(owner) || !/^[a-z0-9_.-]+$/i.test(repo) || [".", ".."].includes(repo)) throw new ApiError(503, "service_not_configured");
  const body = issueBody(submission);
  if (new TextEncoder().encode(body).byteLength > MAX_ISSUE_BYTES) throw new ApiError(413, "payload_too_large");
  const endpoint = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo);
  const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "Act-As-Life-Submissions", "Content-Type": "application/json" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    // Fail closed: never write contact information into a public or internal repository.
    const metadata = await fetcher(endpoint, { headers, signal: controller.signal, redirect: "error" });
    if (metadata.status !== 200) throw new ApiError(502, "github_unavailable");
    const info: unknown = await metadata.json();
    if (typeof info !== "object" || !info || !("private" in info) || info.private !== true || !("visibility" in info) || info.visibility !== "private" || !("has_issues" in info) || info.has_issues !== true) throw new ApiError(503, "repository_unavailable");
    const response = await fetcher(endpoint + "/issues", {
      method: "POST", headers, signal: controller.signal, redirect: "error",
      body: JSON.stringify({ title: "[Interpretation] " + submission.interpretation.title, body })
    });
    if (response.status !== 201) throw new ApiError(502, "github_unavailable");
    // Do not return or log GitHub response bodies, private URLs, contact details or tokens.
    await response.body?.cancel().catch(() => {});
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? "github_timeout" : "github_unavailable");
  } finally { clearTimeout(timer); }
}
