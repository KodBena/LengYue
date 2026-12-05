/**
 * src/lib/error-message.ts
 *
 * The single pure boundary from an unknown thrown/rejection value to
 * human-readable message text. Callers keep their own classification,
 * translation, logging, notification, and retry policy.
 *
 * License: Public Domain (The Unlicense)
 */

/**
 * Convert an unknown error value to its message text.
 *
 * Native Errors expose their message; all other values use JavaScript's
 * String conversion. Accessor/coercion failures deliberately propagate.
 */
export function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
