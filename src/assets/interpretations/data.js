// Explicit transport allowlist: no other draft or context fields enter the payload.
export function buildInterpretationData(draft, script, turnstileToken) {
  if (typeof turnstileToken !== "string" || !turnstileToken || turnstileToken.length > 2048) throw new Error("Turnstile verification is required");
  const payload = { schemaVersion: 2, scriptId: script.id, url: new URL(draft.url.trim()).href, turnstileToken };
  if (draft.description.trim()) payload.description = draft.description.trim();
  return payload;
}
