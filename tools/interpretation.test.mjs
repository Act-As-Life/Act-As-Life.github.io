import test from "node:test";
import assert from "node:assert/strict";
import { validateInterpretation } from "../src/assets/interpretations/validation.js";
import { buildInterpretationData } from "../src/assets/interpretations/data.js";
import { canonicalLanguageTag, parseLanguageTags } from "../src/assets/interpretations/languages.js";
import { ROLE_CODES } from "../src/assets/interpretations/schema.js";

const script = { id: "aal-script-0001", originalLanguage: "en", interfaceLanguage: "sv" };
const credit = (overrides = {}) => ({ rowId: "1", name: "Test Performer", role: "actor", character: "A", roleDetails: "", ...overrides });
const valid = (overrides = {}) => ({
  title: "The Chair Between Us", videoUrl: "https://video.example.test/watch?id=123#t=10", languageTags: "en",
  noDialogue: false, credits: [credit()], description: "", email: "contact@example.test", shareRecording: true, publishCredits: true, ...overrides
});

test("preselected script, interface language and interpretation languages stay distinct", () => {
  const draft = valid({ languageTags: "SV-se, en-GB, sv-SE" });
  assert.deepEqual(validateInterpretation(draft, script), []);
  const payload = buildInterpretationData(draft, script, "test-turnstile-token");
  assert.deepEqual(payload.script, { id: "aal-script-0001", originalLanguage: "en" });
  assert.equal(payload.interfaceLanguage, "sv");
  assert.deepEqual(payload.interpretation.languages, ["sv-SE", "en-GB"]);
});
test("external video sites are not restricted to a provider list", () => {
  for (const url of ["https://video.example.test/watch/42", "http://film.example.test/scene?a=b#t=20"]) assert.deepEqual(validateInterpretation(valid({ videoUrl: url }), script), []);
  for (const url of ["", "/video", "javascript:alert(1)", "data:text/html,test", "ftp://video.example.test", "https:example.test", "https://user:password@video.example.test/"]) assert.ok(validateInterpretation(valid({ videoUrl: url }), script).some(error => error.field === "recording-url"));
});
test("required fields, both permissions and invalid contact address are rejected", () => {
  const errors = validateInterpretation(valid({ title: " ", email: "not-an-address", shareRecording: false, publishCredits: false, languageTags: "", credits: [] }), script);
  for (const field of ["interpretation-title", "contact-email", "sharing-rights", "credit-permission", "interpretation-languages", "credits"]) assert.ok(errors.some(error => error.field === field), field);
});
test("character is optional for actors, custom description required for other", () => {
  assert.deepEqual(validateInterpretation(valid({ credits: [credit({ character: "" })] }), script), []);
  assert.ok(validateInterpretation(valid({ credits: [credit({ role: "other" })] }), script).some(error => error.field === "credit-1-roleDetails"));
  const data = buildInterpretationData(valid({ credits: [credit({ role: "other", roleDetails: "Movement", character: "A" })] }), script, "test-turnstile-token");
  assert.deepEqual(data.interpretation.credits, [{ name: "Test Performer", role: "other", roleDetails: "Movement" }]);
});
test("same name may have several credits without creating or guessing a person ID", () => {
  const draft = valid({ credits: [credit(), credit({ rowId: "2", role: "director" })] });
  assert.deepEqual(validateInterpretation(draft, script), []);
  const credits = buildInterpretationData(draft, script, "test-turnstile-token").interpretation.credits;
  assert.equal(credits.length, 2);
  assert.deepEqual(credits[1], { name: "Test Performer", role: "director" });
});
test("every advertised role has a stable accepted code", () => {
  for (const role of ROLE_CODES) assert.deepEqual(validateInterpretation(valid({ credits: [credit({ role, roleDetails: "Additional work" })] }), script), []);
  assert.ok(validateInterpretation(valid({ credits: [credit({ role: "Skådespelare" })] }), script).some(error => error.field === "credit-1-role"));
});
test("without dialogue uses zxx and ignores the disabled language field", () => {
  const draft = valid({ noDialogue: true, languageTags: "invalid_value" });
  assert.deepEqual(validateInterpretation(draft, script), []);
  assert.deepEqual(buildInterpretationData(draft, script, "test-turnstile-token").interpretation.languages, ["zxx"]);
  assert.ok(validateInterpretation(valid({ languageTags: "zxx, en" }), script).some(error => error.field === "interpretation-languages"));
});
test("BCP 47 allows regional, script, extension, private-use and grandfathered tags", () => {
  assert.equal(canonicalLanguageTag("zh-hans-cn"), "zh-Hans-CN");
  for (const tag of ["en-GB", "pt-BR", "sr-Latn", "en-US-u-ca-gregory", "x-stage", "i-klingon", "zh-cmn-Hans-CN"]) assert.doesNotThrow(() => canonicalLanguageTag(tag), tag);
  for (const tag of ["", "sv_SE", "en--GB", "en-", "en-GB-GB", "en-a-foo-a-bar", "sl-rozaj-rozaj", "x"]) assert.throws(() => canonicalLanguageTag(tag), tag);
  assert.throws(() => parseLanguageTags("sv,,en"));
});
test("private contact and permissions are separate from public interpretation data", () => {
  const draft = valid({ title: "  A reading  ", description: "  Quiet rehearsal.  ", email: "  contact@example.test  " });
  const before = structuredClone(draft);
  const payload = buildInterpretationData(draft, script, "test-turnstile-token");
  assert.deepEqual(draft, before);
  assert.equal(payload.interpretation.title, "A reading");
  assert.equal(payload.interpretation.description, "Quiet rehearsal.");
  assert.equal(payload.privateContact.email, "contact@example.test");
  assert.ok(!JSON.stringify(payload.interpretation).includes("contact@example.test"));
  assert.deepEqual(payload.consent, { shareRecording: true, publishCredits: true });
});
test("overlong text and missing script context cannot produce a valid submission", () => {
  const errors = validateInterpretation(valid({ title: "a".repeat(201), description: "a".repeat(5001) }), { ...script, id: "" });
  for (const field of ["interpretation-title", "interpretation-description", "form-context"]) assert.ok(errors.some(error => error.field === field));
});
