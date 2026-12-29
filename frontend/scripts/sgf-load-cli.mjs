/**
 * scripts/sgf-load-cli.mjs
 *
 * Command-line option-value parsing for the Node SGF load benchmark.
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
