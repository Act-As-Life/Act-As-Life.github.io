type RequestDetails = { method: "GET" | "POST"; destination: string };
export type GitHubDiagnostic = RequestDetails & (
  { event: "github_request" } |
  { event: "github_response"; status: number } |
  { event: "github_error"; status: number; message: string } |
  { event: "github_exception"; phase: "fetch" | "response"; errorType: string; message: string; causeCode?: string; stack?: string }
);
export type DiagnosticLogger = (event: GitHubDiagnostic) => void;
export type ExceptionDetails = { errorType: string; message: string; causeCode?: string; stack?: string };
export type ExceptionFormatter = (error: unknown) => ExceptionDetails;

export const consoleDiagnostics: DiagnosticLogger = event => {
  if (event.event === "github_exception") console.error(event);
  else if (event.event === "github_error") console.warn(event);
  else console.info(event);
};

export function emitDiagnostic(logger: DiagnosticLogger, event: GitHubDiagnostic): void {
  // Diagnostics must not change the result of a GitHub operation, even if a logger fails.
  try { logger(event); } catch { /* Do not log the logger's exception. */ }
}

const githubMessages = [
  "Bad credentials", "Not Found", "Validation Failed", "Validation failed",
  "Resource not accessible by personal access token", "Resource not accessible by integration",
  "Requires authentication", "Must have admin rights to Repository.",
  "Issues are disabled for this repo", "Issues are disabled for this repository",
  "Repository access blocked", "Problems parsing JSON", "Body should be a JSON object",
  "Server Error", "Service Unavailable"
];

export function safeGitHubMessage(value: unknown): string {
  if (typeof value !== "string") return "[unavailable: GitHub error message]";
  const message = value.trim();
  const known = githubMessages.find(allowed => allowed.toLowerCase() === message.toLowerCase());
  if (known) return known;
  // Keep the diagnostic category, never GitHub's variable suffix (IP, URL or echoed input).
  if (/^API rate limit exceeded\b/i.test(message)) return "API rate limit exceeded";
  if (/^You have exceeded a secondary rate limit\b/i.test(message)) return "You have exceeded a secondary rate limit";
  if (/^Resource protected by organization SAML enforcement\b/i.test(message)) return "Resource protected by organization SAML enforcement";
  return "[redacted: unrecognized GitHub error message]";
}

export async function readGitHubErrorMessage(response: Response): Promise<string> {
  // Read only a bounded error body and select only its top-level message, never errors[] or HTML.
  if (!response.body) return safeGitHubMessage(undefined);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 8192) {
        await reader.cancel().catch(() => {});
        return "[unavailable: GitHub error message]";
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return safeGitHubMessage(typeof body === "object" && body !== null && "message" in body ? body.message : undefined);
  } catch { return "[unavailable: GitHub error message]"; }
  finally { reader.releaseLock(); }
}

const errorTypes = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "AbortError", "TimeoutError", "NetworkError", "DOMException", "FetchError"]);
const causeCodes = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "DEPTH_ZERO_SELF_SIGNED_CERT", "ERR_TLS_CERT_ALTNAME_INVALID"]);
const exceptionMessages = [
  "fetch failed", "Failed to fetch", "Network connection lost.", "Network connection lost",
  "The operation was aborted", "This operation was aborted", "The operation was aborted.",
  "The operation was aborted due to timeout", "The request timed out", "The request timed out.",
  "NetworkError when attempting to fetch resource."
];

export function safeException(error: unknown): { errorType: string; message: string; causeCode?: string } {
  // No raw Error objects, stack, cause, request/response objects, or arbitrary messages may reach a logger.
  if (!(error instanceof Error)) return { errorType: "NonErrorThrow", message: "[redacted: non-Error exception]" };
  try {
    const errorType = errorTypes.has(error.name) ? error.name : "Error";
    const message = exceptionMessages.find(allowed => allowed === error.message) || "[redacted: unrecognized exception message]";
    let causeCode: string | undefined;
    const cause: unknown = error.cause;
    if (typeof cause === "object" && cause !== null && "code" in cause && typeof cause.code === "string" && causeCodes.has(cause.code)) causeCode = cause.code;
    return { errorType, message, ...(causeCode ? { causeCode } : {}) };
  } catch { return { errorType: "Error", message: "[redacted: unreadable exception]" }; }
}
