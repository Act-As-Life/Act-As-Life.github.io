import test from "node:test";
import assert from "node:assert/strict";
import { validateInterpretation } from "../src/assets/interpretations/validation.js";
import { buildInterpretationData } from "../src/assets/interpretations/data.js";
const script = { id: "aal-script-test" }, valid = () => ({ url: "https://video.example.test/recording", description: "" });
test("only a public HTTPS recording link is required; text is optional", () => {
  assert.deepEqual(validateInterpretation(valid(), script), []);
  assert.deepEqual(validateInterpretation({ ...valid(), description: "Participants may be mentioned here." }, script), []);
});
test("invalid video links and missing script context are rejected", () => {
  for (const url of ["", "http://video.example.test/1", "javascript:alert(1)", "/video", "https://user:password@video.example.test/1", "https://video.example.test/"+"a".repeat(2048)]) assert.ok(validateInterpretation({ ...valid(), url }, script).length);
  assert.ok(validateInterpretation(valid(), {}).some(error => error.key === "script"));
});
test("text has a matching 1000-character client limit", () => {
  assert.deepEqual(validateInterpretation({ ...valid(), description: "a".repeat(1000) }, script), []);
  assert.ok(validateInterpretation({ ...valid(), description: "a".repeat(1001) }, script).some(error => error.key === "descriptionLength"));
});
test("payload uses an explicit allowlist and omits blank optional text", () => {
  const draft = { ...valid(), email: "ignored@example.test", contactEmail: "  synthetic@example.test  ", credits: [{ name: "Fixture" }], title: "Unused", description: "  " };
  const before = structuredClone(draft);
  assert.deepEqual(buildInterpretationData(draft, script, "test-token"), { schemaVersion: 2, scriptId: script.id, url: draft.url, contactEmail: "synthetic@example.test", turnstileToken: "test-token" });
  assert.deepEqual(draft, before);
  assert.equal(buildInterpretationData({ ...valid(), description: "  A reading.  " }, script, "test-token").description, "A reading.");
});

test("contact email is optional, validated and explicitly selected for the private payload", () => {
  for (const contactEmail of [undefined, "", "  ", "synthetic+tag@example.test"]) assert.deepEqual(validateInterpretation({...valid(),contactEmail},script),[]);
  for (const contactEmail of [null, {}, "not-an-address", "a@example.test\nBcc: other@example.test", "a".repeat(255)+"@example.test"]) assert.ok(validateInterpretation({...valid(),contactEmail},script).some(error=>error.key==="contactEmail"));
  for (const contactEmail of [undefined,"","  "]) assert.equal(Object.hasOwn(buildInterpretationData({...valid(),contactEmail},script,"test-token"),"contactEmail"),false);
});
