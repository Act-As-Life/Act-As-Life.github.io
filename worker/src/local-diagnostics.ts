import type { Env, ReceivedSubmission } from "./types.ts";
import type { ExceptionFormatter } from "./diagnostics.ts";
import { safeException } from "./diagnostics.ts";

export function localDiagnosticsEnabled(url: string, env: Env): boolean {
  return env.LOCAL_GITHUB_DIAGNOSTICS === "true" && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
}

export function createLocalExceptionFormatter(env: Env, submission: ReceivedSubmission, additionalSecrets: string[] = []): ExceptionFormatter {
  const secrets: string[] = [...additionalSecrets];
  const values: string[] = [];
  for (const [key, value] of Object.entries(env)) {
    if (/token|secret|password|api[_-]?key|private[_-]?key|credential|cookie/i.test(key) && typeof value === "string" && value) secrets.push(value, value.trim());
  }
  const collect = (value: unknown): void => {
    if (typeof value === "string" && value) values.push(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (typeof value === "object" && value !== null) Object.values(value).forEach(collect);
  };
  collect(submission);
  const variants = (items: string[]): string[] => [...new Set(items.flatMap(value => {
    const encoded = [value, JSON.stringify(value).slice(1, -1)];
    try { encoded.push(encodeURIComponent(value)); } catch { /* The literal value is still masked. */ }
    return encoded;
  }).filter(Boolean))].sort((a, b) => b.length - a.length);
  const knownSecrets = variants(secrets);
  const knownValues = variants(values);
  const escapeRegex = (value: string): string => value.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&");

  function redact(value: string): string {
    // Replace known secrets even when they are embedded; never truncate before redaction.
    for (const secret of knownSecrets) value = value.split(secret).join("[REDACTED]");
    for (const field of knownValues) {
      // Short language/role/character values must not destroy unrelated words in a stack trace.
      const pattern = new RegExp("(?<![\\p{L}\\p{N}_])" + escapeRegex(field) + "(?![\\p{L}\\p{N}_])", "gu");
      value = value.replace(pattern, "[REDACTED]");
    }
    value = value
      .replace(/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z ]+ )?PRIVATE KEY-----/g, "[REDACTED KEY]")
      .replace(/\b(?:github_pat_[A-Za-z0-9_]+|gh[pousr]_[A-Za-z0-9]+)\b/g, "[REDACTED TOKEN]")
      .replace(/\b(?:authorization|proxy-authorization|cookie|set-cookie)["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|(?:Bearer\s+)?\[REDACTED(?: [A-Z]+)?\]|[^\r\n,;}\]]+)/gi, "[REDACTED HEADER]")
      .replace(/\bBearer\s+[A-Za-z0-9._~+\/=\-]+/gi, "Bearer [REDACTED]")
      .replace(/\b[A-Z0-9_.-]*(?:token|secret|password|api[_-]?key|credential)[A-Z0-9_.-]*["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|\[REDACTED(?: [A-Z]+)?\]|[^\s,;}\]]+)/gi, "[REDACTED SECRET]")
      .replace(/https?:\/\/[^\s/:@]+:[^\s/@]+@/gi, "https://[REDACTED]@")
      .replace(/[A-Z0-9.!#$%&'*+\/=^_\x60{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED EMAIL]")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "[CONTROL]");
    return value.length > 16_000 ? value.slice(0, 16_000) + " [truncated]" : value;
  }

  return error => {
    const safe = safeException(error);
    if (!(error instanceof Error)) return safe;
    try {
      return { ...safe, message: redact(error.message), ...(typeof error.stack === "string" ? { stack: redact(error.stack) } : {}) };
    } catch { return safe; }
  };
}
