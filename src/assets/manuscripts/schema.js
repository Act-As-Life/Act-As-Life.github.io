export const LIMITS = Object.freeze({ title: 200, author: 300, originalLanguage: 128, description: 1000, contactEmail: 254, fileBytes: 5000000 });
export const LICENCES = ["CC-BY-4.0", "CC0-1.0"];
export const FORMATS = ["pdf", "fountain", "md", "txt"];
export function validateManuscript(draft, maximum = LIMITS.fileBytes) {
  const errors = [];
  for (const key of ["title", "author"]) if (typeof draft[key] !== "string" || !draft[key].trim() || draft[key].length > LIMITS[key] || /[\u0000-\u001f\u007f]/.test(draft[key])) errors.push({ field: "manuscript-" + key, key });
  try { if (!draft.originalLanguage || draft.originalLanguage.length > LIMITS.originalLanguage) throw Error(); Intl.getCanonicalLocales(draft.originalLanguage.trim()); }
  catch { errors.push({ field: "manuscript-language", key: "language" }); }
  if (typeof draft.description !== "string" || draft.description.length > LIMITS.description) errors.push({ field: "manuscript-description", key: "description" });
  if (typeof draft.contactEmail !== "string" || draft.contactEmail.length > LIMITS.contactEmail || /[\u0000-\u001f\u007f]/.test(draft.contactEmail) || !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(draft.contactEmail.trim())) errors.push({ field: "manuscript-email", key: "email" });
  if (!LICENCES.includes(draft.licence)) errors.push({ field: "manuscript-licence", key: "licence" });
  if (draft.licenceConfirmed !== true) errors.push({ field: "manuscript-confirmation", key: "confirmation" });
  if (typeof draft.contactEmail === "string" && draft.contactEmail.trim()) {
    for (const key of ["title", "author", "description"]) if (typeof draft[key] === "string" && draft[key].toLowerCase().includes(draft.contactEmail.trim().toLowerCase())) errors.push({ field: "manuscript-" + key, key: "privateContact" });
  }
  const file = draft.file;
  if (!file || !file.name || !file.size || !FORMATS.includes(file.name.split(".").pop().toLowerCase())) errors.push({ field: "manuscript-file", key: "file" });
  else if (file.size > maximum) errors.push({ field: "manuscript-file", key: "fileSize" });
  return errors;
}
export function buildManuscriptData(draft, token) {
  const data = new FormData();
  data.append("schemaVersion", "1");
  for (const key of ["title", "author", "contactEmail", "licence"]) data.append(key, draft[key].trim());
  data.append("originalLanguage", Intl.getCanonicalLocales(draft.originalLanguage.trim())[0]);
  if (draft.description.trim()) data.append("description", draft.description.trim());
  data.append("licenceConfirmed", draft.licenceConfirmed === true ? "true" : "false");
  data.append("turnstileToken", token);
  data.append("file", draft.file, draft.file.name);
  return data;
}
