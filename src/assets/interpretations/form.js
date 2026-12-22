import { createFormFeedback } from "../form-feedback.js";
import { createSubmissionController } from "./submission-controller.js";
import { createTurnstileChallenge } from "./turnstile.js";

const form = document.querySelector("#interpretation-form");
if (form) {
  const text = JSON.parse(document.querySelector("#interpretation-messages").textContent);
  const fields = form.querySelector("[data-form-fields]");
  const feedback = document.querySelector("[data-form-feedback]");
  const endpoint = form.dataset.submissionEndpoint;
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.textContent;
  const retryChallenge = form.querySelector("[data-turnstile-retry]");
  const challengeStatus = form.querySelector("[data-turnstile-status]");
  const challenge = createTurnstileChallenge({
    container: form.querySelector("[data-turnstile-widget]"), siteKey: form.dataset.turnstileSiteKey,
    language: form.dataset.interfaceLanguage,
    onState(state) { challengeStatus.textContent = text.turnstile[state]; retryChallenge.hidden = !["expired", "failed"].includes(state); }
  });
  retryChallenge.addEventListener("click", () => { feedback.hidden = true; challenge.reset(); });
  const { clearErrors, showErrors, showFeedback } = createFormFeedback(form, feedback, text);
  const submission = createSubmissionController({
    endpoint, script: { id: form.dataset.scriptId }, challenge,
    readDraft: () => ({ url: form.querySelector("#recording-url").value, description: form.querySelector("#interpretation-description").value, contactEmail: form.querySelector("#contact-email").value }),
    onValidation(errors) { if (errors.length) showErrors(errors); else clearErrors(); },
    onPending(pending) {
      fields.disabled = pending || !endpoint; form.setAttribute("aria-busy", String(pending));
      submitButton.textContent = pending ? text.sending : submitLabel;
      if (pending) showFeedback(text.sending);
    },
    onSuccess(interpretationId) { form.reset(); clearErrors(); showFeedback(text.success.replace("{interpretationId}", interpretationId)); },
    onError(key) { showFeedback(text.submissionErrors[key]); }
  });
  form.addEventListener("submit", event => { event.preventDefault(); if (!submission.pending) { feedback.hidden = true; void submission.submit(); } });
  form.addEventListener("input", () => { feedback.hidden = true; });
  fields.disabled = !endpoint;
}
