/**
 * Shared wire contract for the browser-build metadata record emitted by
 * capture drivers and consumed by the rooted-tree comparison runner.
 *
 * The private brand makes validated metadata constructor-owned inside TS
 * consumers. Text emitted by subprocesses crosses a parser boundary which
 * validates cardinality, JSON shape, browser identity and version.
 *
 * License: Public Domain (The Unlicense)
 */
import { errorToMessage } from '../src/lib/error-message.ts';

export type CaptureBrowser = 'chromium' | 'firefox';

const browserMetadataBrand: unique symbol = Symbol('BrowserMetadata');
const BROWSER_METADATA_PREFIX = 'PERF_BROWSER_METADATA=' as const;

export interface BrowserMetadata {
  readonly [browserMetadataBrand]: true;
  readonly browser: CaptureBrowser;
  readonly version: string;
}

function isCaptureBrowser(value: unknown): value is CaptureBrowser {
  return value === 'chromium' || value === 'firefox';
}

/** The sole constructor for validated browser-build metadata. */
export function createBrowserMetadata(
  browser: CaptureBrowser,
  version: string,
): BrowserMetadata {
  if (!isCaptureBrowser(browser)) {
    throw new TypeError('Browser metadata requires a supported capture browser.');
  }
  if (typeof version !== 'string' || version.length === 0) {
    throw new TypeError('Browser metadata requires a non-empty version.');
  }
  return Object.freeze({
    [browserMetadataBrand]: true as const,
    browser,
    version,
  });
}

/** Serialize the one canonical subprocess record consumed by the comparator. */
export function formatBrowserMetadataRecord(metadata: BrowserMetadata): string {
  if (
    typeof metadata !== 'object' ||
    metadata === null ||
    metadata[browserMetadataBrand] !== true
  ) {
    throw new TypeError('Browser metadata must come from createBrowserMetadata().');
  }
  return BROWSER_METADATA_PREFIX + JSON.stringify({
    browser: metadata.browser,
    version: metadata.version,
  });
}

/**
 * Parse a subprocess transcript. The record's prefix and payload are one
 * protocol contract shared with both producers; malformed/ambiguous output is
 * refused rather than silently treated as missing browser provenance.
 */
export function parseBrowserMetadataRecord(
  stdout: string,
  expectedBrowser: CaptureBrowser,
): BrowserMetadata {
  const escapedPrefix = BROWSER_METADATA_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const records = [...stdout.matchAll(
    new RegExp('^' + escapedPrefix + '(\\{[^\\r\\n]*\\})$', 'gmu'),
  )];
  if (records.length !== 1) {
    throw new Error(
      expectedBrowser + ' capture emitted ' + records.length +
      ' browser metadata records; exactly one is required.',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(records[0][1]);
  } catch (error) {
    throw new Error(
      'Could not parse ' + expectedBrowser + ' browser metadata: ' +
      errorToMessage(error),
    );
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(expectedBrowser + ' capture emitted invalid browser build metadata.');
  }

  const record = parsed as Record<string, unknown>;
  if (
    !isCaptureBrowser(record.browser) ||
    record.browser !== expectedBrowser ||
    typeof record.version !== 'string' ||
    record.version.length === 0
  ) {
    throw new Error(expectedBrowser + ' capture emitted invalid browser build metadata.');
  }
  return createBrowserMetadata(record.browser, record.version);
}
