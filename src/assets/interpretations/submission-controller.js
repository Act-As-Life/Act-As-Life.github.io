import { validateInterpretation } from "./validation.js";
import { buildInterpretationData } from "./data.js";
import { submitInterpretation, SubmissionError } from "./submission.js";

// Request lifecycle independent of DOM, validation rules and the network implementation.
export function createSubmissionController({ endpoint, script, challenge, readDraft, onValidation, onPending, onSuccess, onError, send = submitInterpretation }) {
  let pending = false;
  return {
    get pending() { return pending; },
    async submit() {
      if (pending) return;
      if (!endpoint) { onError("notConfigured"); return; }
      const draft = readDraft();
      const errors = validateInterpretation(draft, script);
      if (!challenge.getToken()) errors.push({ field: "turnstile-check", key: "turnstile" });
      onValidation(errors);
      if (errors.length) return;
      const token = challenge.takeToken();
      if (!token) { onValidation([{ field: "turnstile-check", key: "turnstile" }]); return; }
      pending = true;
      onPending(true);
      let interpretationId;
      try {
        interpretationId = await send(endpoint, buildInterpretationData(draft, script, token));
      } catch (error) {
        onError(error instanceof SubmissionError ? error.key : "unconfirmed");
      } finally {
        challenge.reset();
        pending = false;
        onPending(false);
      }
      if (interpretationId) onSuccess(interpretationId);
    }
  };
}
