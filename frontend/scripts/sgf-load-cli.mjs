/**
 * Shared value-reading and browser-launch contracts for the SGF benchmark CLIs.
 * License: Public Domain (The Unlicense).
 */

/**
 * Read a named --option value, refusing missing values and option-shaped values.
 *
 * @param {string[]} args
 * @param {string} name
 * @param {string | undefined} fallback
 * @returns {string | undefined}
 */
export function readFlagValue(args, name, fallback) {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return fallback;

  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new TypeError(`--${name} requires a value.`);
  }
  return value;
}

/**
 * Omit executablePath when no explicit executable is requested so Playwright
 * resolves its own managed Chromium installation.
 *
 * @param {string | undefined} executablePath
 * @param {boolean} headless
 * @returns {{ headless: boolean; executablePath?: string }}
 */
export function chromiumLaunchOptions(executablePath, headless) {
  const normalizedPath = executablePath?.trim();
  return normalizedPath
    ? { executablePath: normalizedPath, headless }
    : { headless };
}
