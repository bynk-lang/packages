/**
 * Who last signed in here, for the header alone. It is a label, not a credential,
 * and it saves every other page from asking the registry who is reading it.
 */
const LOGIN = "bynk-login";
const RENEWED = "bynk-renewed";
const RENEW_EVERY_MS = 30 * 60 * 1000;

export function rememberedLogin(): string | null {
  return read(LOGIN);
}

export function remember(login: string): void {
  write(LOGIN, login);
}

export function forget(): void {
  write(LOGIN, null);
  write(RENEWED, null);
}

/** Whether to slide the session now; says so at most every half hour. */
export function renewalDue(now = Date.now()): boolean {
  const last = Number(read(RENEWED) ?? 0);
  if (now - last < RENEW_EVERY_MS) return false;
  write(RENEWED, String(now));
  return true;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage is off: the header says "Sign in", and signing in still works.
  }
}
