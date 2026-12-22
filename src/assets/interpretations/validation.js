import { LIMITS } from "./schema.js";
export function validateInterpretation(draft, script) {
  const errors = [];
  if (!script.id || !/^[a-z0-9][a-z0-9-]*$/.test(script.id)) errors.push({ field: "form-context", key: "script" });
  if (!draft.url.trim()) errors.push({ field: "recording-url", key: "video" });
  else {
    try {
      const url = new URL(draft.url.trim());
      if (url.protocol !== "https:" || url.username || url.password || draft.url.length > LIMITS.url || url.href.length > LIMITS.url) throw Error();
    } catch { errors.push({ field: "recording-url", key: "videoFormat" }); }
  }
  if (draft.description.length > LIMITS.description) errors.push({ field: "interpretation-description", key: "descriptionLength" });
  const email = draft.contactEmail;
  if (email !== undefined && (typeof email !== "string" || email.length > LIMITS.contactEmail || /[\u0000-\u001f\u007f]/.test(email) || (email.trim() && !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(email.trim())))) errors.push({ field: "contact-email", key: "contactEmail" });
  return errors;
}
