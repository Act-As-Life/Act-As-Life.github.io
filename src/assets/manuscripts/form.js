import { createTurnstileChallenge } from "../interpretations/turnstile.js";
import { createFormFeedback } from "../form-feedback.js";
import { validateManuscript, buildManuscriptData } from "./schema.js";
import { submitManuscript } from "./submission.js";
import { SubmissionError } from "../interpretations/submission.js";

const form = document.querySelector("#manuscript-form");
if (form) {
  const text = JSON.parse(document.querySelector("#manuscript-messages").textContent);
  const fields = form.querySelector("[data-form-fields]"), button = form.querySelector('button[type="submit"]');
  const feedback = document.querySelector("[data-form-feedback]"), retry = form.querySelector("[data-turnstile-retry]");
  const label = button.textContent, endpoint = form.dataset.submissionEndpoint;
  const ui = createFormFeedback(form, feedback, text);
  let pending = false;
  const challenge = createTurnstileChallenge({ container: form.querySelector("[data-turnstile-widget]"), siteKey: form.dataset.turnstileSiteKey, language: form.dataset.interfaceLanguage,
    onState(state) { form.querySelector("[data-turnstile-status]").textContent = text.turnstile[state]; retry.hidden = !["expired", "failed"].includes(state); } });
  retry.addEventListener("click", () => { feedback.hidden = true; challenge.reset(); });
  form.addEventListener("input", () => { feedback.hidden = true; });
  form.addEventListener("submit", async event => {
    event.preventDefault(); if (pending) return; feedback.hidden = true;
    if (!endpoint) { ui.showFeedback(text.submissionErrors.notConfigured); return; }
    const draft = { title: form.elements.title.value, author: form.elements.author.value, originalLanguage: form.elements.originalLanguage.value, description: form.elements.description.value, contactEmail: form.elements.contactEmail.value, licence: form.elements.licence.value, licenceConfirmed: form.elements.licenceConfirmed.checked, file: form.elements.file.files[0] };
    const errors = validateManuscript(draft, Number(form.dataset.maxFileBytes));
    if (!challenge.getToken()) errors.push({ field: "turnstile-check", key: "turnstile" });
    if (errors.length) { ui.showErrors(errors); return; } ui.clearErrors();
    const token = challenge.takeToken();
    if (!token) { ui.showErrors([{ field: "turnstile-check", key: "turnstile" }]); return; }
    pending = true; fields.disabled = true; form.setAttribute("aria-busy", "true"); button.textContent = text.sending; ui.showFeedback(text.sending);
    let submissionId;
    try { submissionId = await submitManuscript(endpoint, buildManuscriptData(draft, token)); }
    catch (error) { const key = error instanceof SubmissionError ? error.key : "unconfirmed"; ui.showFeedback(text.submissionErrors[key] + (error.submissionId ? " " + text.reference.replace("{submissionId}", error.submissionId) : "")); }
    finally { challenge.reset(); pending = false; fields.disabled = false; form.setAttribute("aria-busy", "false"); button.textContent = label; }
    if (submissionId) { form.reset(); ui.clearErrors(); ui.showFeedback(text.success.replace("{submissionId}", submissionId)); }
  });
  fields.disabled = !endpoint;
}
