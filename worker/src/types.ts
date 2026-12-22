export interface Env {
  GITHUB_TOKEN?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_EXPECTED_HOSTNAME?: string;
  TURNSTILE_TEST_MODE?: string;
  GITHUB_OWNER?: string;
  GITHUB_REPO?: string;
  ALLOWED_ORIGINS?: string;
}
export interface Submission { schemaVersion: 2; scriptId: string; url: string; description?: string; contactEmail?: string }
export interface ReceivedSubmission extends Submission { interpretationId: string }
export const MAX_REQUEST_BYTES = 16 * 1024;
export const MAX_ISSUE_BYTES = 16 * 1024;
