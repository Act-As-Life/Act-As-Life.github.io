// Transport only: never log request/response data or automatically retry a consumed token.
export class SubmissionError extends Error {
  constructor(key) { super(key); this.key = key; }
}

export async function submitInterpretation(endpoint, payload, { fetcher = globalThis.fetch, timeout = 45000 } = {}) {
  if (!endpoint) throw new SubmissionError("notConfigured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(endpoint, {
      method: "POST", mode: "cors", credentials: "omit", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: controller.signal
    });
    let data;
    try { data = await response.json(); } catch { /* Treat malformed replies as unconfirmed, without exposing body text. */ }
    if (response.status === 201) {
      if (typeof data?.interpretationId === "string" && /^aal-interpretation-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.interpretationId)) return data.interpretationId;
      throw new SubmissionError("unconfirmed");
    }
    if (response.status === 409) throw new SubmissionError("outdated");
    if (response.status === 422) throw new SubmissionError("validation");
    if (response.status === 413) throw new SubmissionError("tooLarge");
    if (response.status === 403 && data?.error?.code === "turnstile_failed") throw new SubmissionError("turnstile");
    if (response.status === 403 && data?.error?.code === "origin_not_allowed") throw new SubmissionError("origin");
    if (response.status === 503) throw new SubmissionError("unavailable");
    if (response.status === 502 && data?.error?.code === "turnstile_unavailable") throw new SubmissionError("verificationUnavailable");
    throw new SubmissionError("unconfirmed");
  } catch (error) {
    if (error instanceof SubmissionError) throw error;
    throw new SubmissionError("unconfirmed");
  } finally { clearTimeout(timer); }
}
