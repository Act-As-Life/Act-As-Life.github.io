import { createSubmissionController } from "./submission-controller.js";
import { createTurnstileChallenge } from "./turnstile.js";

const form = document.querySelector("#interpretation-form");
if (form) {
  const text = JSON.parse(document.querySelector("#interpretation-messages").textContent);
  const fields = form.querySelector("[data-form-fields]");
  const summary = form.querySelector("[data-error-summary]");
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
  function clearErrors() {
    summary.hidden = true; summary.querySelector("ul").replaceChildren();
    for (const field of form.querySelectorAll('[aria-invalid="true"]')) field.removeAttribute("aria-invalid");
    for (const error of form.querySelectorAll("[data-field-error]")) { error.hidden = true; error.textContent = ""; }
  }
  function showErrors(errors) {
    clearErrors();
    for (const error of errors) {
      const field = document.getElementById(error.field), inline = document.getElementById(error.field + "-error");
      field.setAttribute("aria-invalid", "true"); inline.textContent = text.errors[error.key]; inline.hidden = false;
      const item = document.createElement("li"), link = document.createElement("a");
      link.textContent = text.errors[error.key]; link.href = "#" + error.field;
      link.addEventListener("click", event => { event.preventDefault(); field.focus(); });
      item.append(link); summary.querySelector("ul").append(item);
    }
    summary.hidden = false; summary.focus();
  }
  function showFeedback(message) { feedback.textContent = message; feedback.hidden = false; feedback.focus(); }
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
