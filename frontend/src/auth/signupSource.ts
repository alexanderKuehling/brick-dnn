/**
 * Which page of the website a new account came from, for the business report: the sign-up
 * links of the landing pages carry `?src=` (e.g. `/app?src=agents`). The app keeps a known
 * value for this tab in sessionStorage until an account is created, and sends it once with
 * the sign-up (the server stores it on the profile). Nothing else is recorded: no visits, no
 * identifiers, no cookies.
 *
 * The values are the server's SIGNUP_SOURCES (backend/brick_dnn_core/models.py).
 */
export const SIGNUP_SOURCES = ['home', 'agents', 'guide', 'example'] as const;
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

const KEY = 'brickdnn:signup-source';

function isSource(value: string | null): value is SignupSource {
  return value !== null && (SIGNUP_SOURCES as readonly string[]).includes(value);
}

/** Remember the `src` of the address (`location.search`), if it names a known page. */
export function rememberSignupSource(search: string): void {
  const value = new URLSearchParams(search).get('src');
  if (!isSource(value)) {
    return;
  }
  try {
    sessionStorage.setItem(KEY, value);
  } catch {
    // Storage blocked: the account is created without a source.
  }
}

/** The remembered page, if any. */
export function signupSource(): SignupSource | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return isSource(value) ? value : null;
  } catch {
    return null;
  }
}

/** Forget it once the account exists. */
export function forgetSignupSource(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}
