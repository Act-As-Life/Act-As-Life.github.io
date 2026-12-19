import { createSubmissionController } from "./submission-controller.js";
import { createTurnstileChallenge } from "./turnstile.js";

const form = document.querySelector("#interpretation-form");
if (form) {
  const text = JSON.parse(document.querySelector("#interpretation-messages").textContent);
  const fields = form.querySelector("[data-form-fields]");
  const rows = form.querySelector("[data-credit-rows]");
  const template = document.querySelector("#credit-template");
  const addButton = form.querySelector("[data-add-credit]");
  const summary = form.querySelector("[data-error-summary]");
  const feedback = document.querySelector("[data-form-feedback]");
  const creditStatus = form.querySelector("[data-credit-status]");
  const languages = form.querySelector("#interpretation-languages");
  const noDialogue = form.querySelector("#no-dialogue");
  const script = { id: form.dataset.scriptId, originalLanguage: form.dataset.scriptLanguage, interfaceLanguage: form.dataset.interfaceLanguage };
  const endpoint = form.dataset.submissionEndpoint;
  const submitButton = form.querySelector('button[type="submit"]');
  const submitLabel = submitButton.textContent;
  let sequence = 0;
  const retryChallenge = form.querySelector("[data-turnstile-retry]");
  const challengeStatus = form.querySelector("[data-turnstile-status]");
  const challenge = createTurnstileChallenge({
    container: form.querySelector("[data-turnstile-widget]"), siteKey: form.dataset.turnstileSiteKey,
    language: script.interfaceLanguage,
    onState(state) {
      challengeStatus.textContent = text.turnstile[state];
      retryChallenge.hidden = !["expired", "failed"].includes(state);
    }
  });
  retryChallenge.addEventListener("click", () => { clearFeedback(); challenge.reset(); });

  function clearFeedback() { feedback.hidden = true; }
  function clearErrors() {
    summary.hidden = true;
    summary.querySelector("ul").replaceChildren();
    for (const input of form.querySelectorAll('[aria-invalid="true"]')) input.removeAttribute("aria-invalid");
    for (const error of form.querySelectorAll("[data-field-error]")) { error.hidden = true; error.textContent = ""; }
  }
  function showErrors(errors) {
    clearErrors();
    for (const error of errors) {
      const field = document.getElementById(error.field);
      const message = text.errors[error.key];
      field.setAttribute("aria-invalid", "true");
      const inline = document.getElementById(error.field + "-error");
      inline.textContent = message;
      inline.hidden = false;
      const item = document.createElement("li");
      const link = document.createElement("a");
      const row = field.closest("[data-credit-row]");
      link.textContent = (row ? row.querySelector("legend").textContent + ": " : "") + message;
      link.href = "#" + error.field;
      link.addEventListener("click", event => { event.preventDefault(); field.focus(); });
      item.append(link);
      summary.querySelector("ul").append(item);
    }
    summary.hidden = false;
    summary.focus();
  }
  function numberRows() {
    [...rows.children].forEach((row, index) => {
      const label = text.creditNumber.replace("{number}", String(index + 1));
      row.querySelector("legend").textContent = label;
      row.querySelector("[data-remove-credit]").setAttribute("aria-label", text.removeCredit + ": " + label);
    });
  }
  function toggleRole(row) {
    const role = row.querySelector('[data-credit-field="role"]').value;
    for (const [field, visible] of [["character", role === "actor"], ["roleDetails", role === "other"]]) {
      const input = row.querySelector('[data-credit-field="' + field + '"]');
      input.closest("[data-conditional]").hidden = !visible;
      input.disabled = !visible;
      input.required = field === "roleDetails" && visible;
    }
  }
  function addCredit(focus = true) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.dataset.rowId = String(++sequence);
    for (const input of row.querySelectorAll("[data-credit-field]")) {
      const key = input.dataset.creditField;
      input.id = "credit-" + sequence + "-" + key;
      input.name = "credits[" + sequence + "][" + key + "]";
      row.querySelector('[data-label-for="' + key + '"]').htmlFor = input.id;
      const error = row.querySelector('[data-error-for="' + key + '"]');
      error.id = input.id + "-error";
      input.setAttribute("aria-describedby", error.id);
    }
    row.querySelector('[data-credit-field="role"]').addEventListener("change", () => { toggleRole(row); clearErrors(); });
    row.querySelector("[data-remove-credit]").addEventListener("click", () => {
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      clearErrors(); clearFeedback(); numberRows();
      creditStatus.textContent = text.creditRemoved;
      (next?.querySelector("input") || addButton).focus();
    });
    rows.append(row);
    numberRows(); toggleRole(row);
    if (focus) { clearErrors(); clearFeedback(); row.querySelector("input").focus(); creditStatus.textContent = text.creditAdded; }
  }
  function readDraft() {
    const value = id => form.querySelector("#" + id).value;
    return {
      videoUrl: value("recording-url"), title: value("interpretation-title"), languageTags: languages.value,
      noDialogue: noDialogue.checked,
      credits: [...rows.children].map(row => {
        const credit = { rowId: row.dataset.rowId };
        for (const field of row.querySelectorAll("[data-credit-field]")) credit[field.dataset.creditField] = field.value;
        return credit;
      }),
      description: value("interpretation-description"), email: value("contact-email"),
      shareRecording: form.querySelector("#sharing-rights").checked,
      publishCredits: form.querySelector("#credit-permission").checked
    };
  }

  function showFeedback(message) {
    feedback.textContent = message;
    feedback.hidden = false;
    feedback.focus();
  }
  const submission = createSubmissionController({
    endpoint, script, challenge, readDraft,
    onValidation(errors) { if (errors.length) showErrors(errors); else clearErrors(); },
    onPending(pending) {
      fields.disabled = pending || !endpoint;
      form.setAttribute("aria-busy", String(pending));
      submitButton.textContent = pending ? text.sending : submitLabel;
      if (pending) showFeedback(text.sending);
    },
    onSuccess(submissionId) {
      form.reset();
      languages.disabled = false;
      languages.required = true;
      rows.replaceChildren(); sequence = 0;
      addCredit(false);
      creditStatus.textContent = "";
      clearErrors();
      showFeedback(text.success.replace("{submissionId}", submissionId));
    },
    onError(key) { showFeedback(text.submissionErrors[key]); }
  });
  // Prevent native submissions before enabling the form, including repeated submit events.
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (submission.pending) return;
    clearFeedback();
    void submission.submit();
  });
  noDialogue.addEventListener("change", () => {
    languages.disabled = noDialogue.checked;
    languages.required = !noDialogue.checked;
    clearErrors(); clearFeedback();
  });
  addButton.addEventListener("click", () => addCredit());
  form.addEventListener("input", clearFeedback);
  form.addEventListener("change", clearFeedback);
  addCredit(false);
  fields.disabled = !endpoint;
}
