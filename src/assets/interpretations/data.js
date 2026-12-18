import { canonicalLanguageTag, parseLanguageTags } from "./languages.js";

// Pure adapter: call only after validation. A future transport can consume this object.
export function buildInterpretationData(draft, script) {
  return {
    schemaVersion: 1,
    script: { id: script.id, originalLanguage: canonicalLanguageTag(script.originalLanguage) },
    interfaceLanguage: script.interfaceLanguage,
    interpretation: {
      title: draft.title.trim(),
      videoUrl: new URL(draft.videoUrl.trim()).href,
      languages: draft.noDialogue ? ["zxx"] : parseLanguageTags(draft.languageTags),
      credits: draft.credits.map(credit => ({
        name: credit.name.trim(),
        role: credit.role,
        ...(credit.role === "actor" && credit.character.trim() ? { character: credit.character.trim() } : {}),
        ...(credit.role === "other" ? { roleDetails: credit.roleDetails.trim() } : {})
      })),
      description: draft.description.trim()
    },
    privateContact: { email: draft.email.trim() },
    consent: { shareRecording: draft.shareRecording, publishCredits: draft.publishCredits }
  };
}
