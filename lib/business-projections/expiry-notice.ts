export const UNSAVED_ON_EXPIRY_KEY = 'business-projections:unsaved-on-expiry';

/** Remember the scenario whose save was cut off by an expired session. */
export function rememberUnsavedOnExpiry(name: string): void {
  try {
    window.sessionStorage.setItem(UNSAVED_ON_EXPIRY_KEY, name);
  } catch {
    // Storage unavailable: the redirect still happens, only the notice is lost.
  }
}

/** The remembered name, cleared on read so the notice shows once. */
export function consumeUnsavedOnExpiry(): string | null {
  try {
    const name = window.sessionStorage.getItem(UNSAVED_ON_EXPIRY_KEY);
    window.sessionStorage.removeItem(UNSAVED_ON_EXPIRY_KEY);
    return name;
  } catch {
    return null;
  }
}
