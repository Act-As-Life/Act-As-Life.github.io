import { SubmissionError } from "../interpretations/submission.js";
const idPattern = /^aal-submission-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export async function submitManuscript(endpoint, data, { fetcher = globalThis.fetch, timeout = 60000 } = {}) {
  if (!endpoint) throw new SubmissionError("notConfigured");
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try {
    // Let the browser provide multipart/form-data with the correct boundary.
    const response = await fetcher(endpoint, { method: "POST", mode: "cors", credentials: "omit", redirect: "error", cache: "no-store", body: data, signal: controller.signal });
    let result;
    try { result = await response.json(); } catch { /* Never display raw server responses. */ }
    if (response.status === 201 && typeof result?.submissionId === "string" && idPattern.test(result.submissionId)) return result.submissionId;
    const code = result?.error?.code;
    let key = "unconfirmed";
    if (response.status === 429) key = "rateLimited";
    else if (response.status === 413) key = "tooLarge";
    else if (response.status === 422) key = code === "invalid_file" ? "file" : code === "contact_in_public_metadata" ? "privateContact" : "validation";
    else if (response.status === 403 && code === "turnstile_failed") key = "turnstile";
    else if (response.status === 403) key = "origin";
    else if (code === "manuscripts_disabled") key = "disabled";
    else if (code === "manuscript_capacity") key = "capacity";
    else if (code === "turnstile_unavailable") key = "verificationUnavailable";
    else if (code === "storage_unavailable" || code === "manuscript_not_configured" || code === "service_not_configured") key = "unavailable";
    const error = new SubmissionError(key);
    if (key === "unconfirmed" && typeof result?.submissionId === "string" && idPattern.test(result.submissionId)) error.submissionId = result.submissionId;
    throw error;
  } catch (error) { if (error instanceof SubmissionError) throw error; throw new SubmissionError("unconfirmed"); }
  finally { clearTimeout(timer); }
}
