export interface Env {
  GITHUB_TOKEN?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_EXPECTED_HOSTNAME?: string;
  TURNSTILE_TEST_MODE?: string;
  LOCAL_GITHUB_DIAGNOSTICS?: string;
  GITHUB_OWNER?: string;
  GITHUB_REPO?: string;
  ALLOWED_ORIGINS?: string;
}
export const ROLE_CODES = ["actor", "director", "cinematographer", "editor", "producer", "sound", "lighting", "production_design", "costume", "makeup", "translator", "other"] as const;
export type Role = typeof ROLE_CODES[number];
export interface Credit { name: string; role: Role; character?: string; roleDetails?: string }
export interface Submission {
  schemaVersion: 1;
  script: { id: string; originalLanguage: string };
  interfaceLanguage: "sv" | "en";
  interpretation: { title: string; videoUrl: string; languages: string[]; credits: Credit[]; description: string };
  privateContact: { email: string };
  consent: { shareRecording: true; publishCredits: true };
}
export interface ReceivedSubmission extends Submission { submissionId: string; submittedAt: string }
export const MAX_REQUEST_BYTES = 32 * 1024;
export const MAX_ISSUE_BYTES = 60_000;
