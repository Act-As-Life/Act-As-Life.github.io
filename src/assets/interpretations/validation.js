import { ROLE_CODES, LIMITS } from "./schema.js";
import { canonicalLanguageTag, parseLanguageTags } from "./languages.js";

export function validateInterpretation(draft, script) {
  const errors = [];
  const add = (field, key) => errors.push({ field, key });
  if (!script.id || !/^[a-z0-9][a-z0-9-]*$/.test(script.id)) add("form-context", "script");
  try { canonicalLanguageTag(script.originalLanguage); } catch { add("form-context", "script"); }
  const title = draft.title.trim();
  if (!title) add("interpretation-title", "title");
  else if (title.length > LIMITS.title) add("interpretation-title", "titleLength");
  const videoUrl = draft.videoUrl.trim();
  if (!videoUrl) add("recording-url", "video");
  else {
    try {
      const url = new URL(videoUrl);
      if (!/^https?:\/\//i.test(videoUrl) || !["https:", "http:"].includes(url.protocol) || !url.hostname || url.username || url.password || videoUrl.length > LIMITS.videoUrl) throw Error();
    } catch { add("recording-url", "videoFormat"); }
  }
  if (!draft.noDialogue) {
    try {
      const tags = parseLanguageTags(draft.languageTags);
      if (!tags.length) add("interpretation-languages", "languages");
      else if (draft.languageTags.length > LIMITS.languages || (tags.includes("zxx") && tags.length !== 1)) add("interpretation-languages", "languageFormat");
    } catch { add("interpretation-languages", "languageFormat"); }
  }
  if (!draft.credits.length) add("credits", "credits");
  for (const credit of draft.credits) {
    const prefix = "credit-" + credit.rowId + "-";
    if (!credit.name.trim() || credit.name.trim().length > LIMITS.name) add(prefix + "name", "name");
    if (!ROLE_CODES.includes(credit.role)) add(prefix + "role", "role");
    if (credit.role === "actor" && credit.character.trim().length > LIMITS.character) add(prefix + "character", "characterLength");
    if (credit.role === "other" && (!credit.roleDetails.trim() || credit.roleDetails.trim().length > LIMITS.roleDetails)) add(prefix + "roleDetails", "roleDetails");
  }
  if (draft.description.trim().length > LIMITS.description) add("interpretation-description", "descriptionLength");
  const email = draft.email.trim();
  if (!email || email.length > LIMITS.email || !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/u.test(email)) add("contact-email", "email");
  if (!draft.shareRecording) add("sharing-rights", "sharingRights");
  if (!draft.publishCredits) add("credit-permission", "creditPermission");
  return errors;
}
