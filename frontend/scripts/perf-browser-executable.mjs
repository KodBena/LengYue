/**
 * Typed browser-installation selection and launch preflight for measurement
 * drivers. A filesystem path is not by itself proof of protocol compatibility.
 *
 * License: Public Domain (The Unlicense)
 */

/**
 * @typedef (
 *   | { readonly kind: 'playwright-managed'; readonly executablePath: string }
 *   | { readonly kind: 'explicit'; readonly executablePath: string }
 * ) FirefoxExecutableSelection
 */

/**
 * @typedef {
 *   Readonly<{
 *     browser: 'chromium' | 'firefox',
 *     version: string,
 *     executablePath: string,
 *     selectionKind: 'playwright-managed' | 'explicit'
 *   }>
 * } BrowserBuildIdentity
 */

/**
 * Select Playwright's own patched Firefox unless a caller explicitly supplies
 * an override. Never discover a system Firefox binary by searching PATH.
 *
 * @param {string | undefined} explicitPath
 * @param {string | undefined} environmentPath
 * @param {string} playwrightManagedPath
 * @returns {FirefoxExecutableSelection}
 */
export function selectFirefoxExecutable(
  explicitPath,
  environmentPath,
  playwrightManagedPath,
) {
  const override = explicitPath ?? environmentPath;
  if (override !== undefined) {
    if (override.trim().length === 0) {
      throw new Error('An explicit Firefox executable path cannot be empty.');
    }
    return Object.freeze({
      kind: 'explicit',
      executablePath: override,
    });
  }
  if (playwrightManagedPath.trim().length === 0) {
    throw new Error('Playwright did not provide a managed Firefox executable path.');
  }
  return Object.freeze({
    kind: 'playwright-managed',
    executablePath: playwrightManagedPath,
  });
}

/**
 * Launch and close the exact executable that the capture driver will use.
 * The successful launch handshake and exact browser version together form
 * the runtime evidence that the path is compatible with this Playwright build.
 *
 * @param {{ launch: (options: { headless: boolean, executablePath: string }) => Promise<{ version: () => string, close: () => Promise<void> }> }} browserType
 * @param {string} executablePath
 * @param {'chromium' | 'firefox'} browserName
 * @param {string} expectedVersion
 * @param {'playwright-managed' | 'explicit'} selectionKind
 * @returns {Promise<BrowserBuildIdentity>}
 */
export async function preflightBrowserBuild(
  browserType,
  executablePath,
  browserName,
  expectedVersion,
  selectionKind,
) {
  if (executablePath.trim().length === 0) {
    throw new Error(browserName + ' executable path cannot be empty.');
  }
  if (expectedVersion.trim().length === 0) {
    throw new Error(browserName + ' baseline version cannot be empty.');
  }

  let browser;
  try {
    browser = await browserType.launch({
      headless: true,
      executablePath,
    });
    const version = browser.version();
    if (version !== expectedVersion) {
      throw new Error(
        browserName + ' version mismatch: c5 requires ' + expectedVersion +
        ', selected executable reports ' + version + '.',
      );
    }
    return Object.freeze({
      browser: browserName,
      version,
      executablePath,
      selectionKind,
    });
  } finally {
    if (browser !== undefined) await browser.close();
  }
}
