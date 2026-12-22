// Shared accessible error summary and status presentation for both submission forms.
export function createFormFeedback(form, feedback, text) {
  const summary = form.querySelector("[data-error-summary]");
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
  return { clearErrors, showErrors, showFeedback };
}
