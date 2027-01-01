/**
 * The capture/comparator subprocess protocol has one shared browser-metadata
 * record contract; producers cannot silently diverge on marker or payload.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  createBrowserMetadata,
  formatBrowserMetadataRecord,
  parseBrowserMetadataRecord,
} from '../../../scripts/perf-browser-metadata';

describe('browser capture metadata protocol', () => {
  it('formats the canonical record from constructor-validated metadata', () => {
    const metadata = createBrowserMetadata('chromium', '159.0.8154.112');

    expect(formatBrowserMetadataRecord(metadata)).toBe(
      'PERF_BROWSER_METADATA={"browser":"chromium","version":"159.0.8154.112"}',
    );
  });

  it.each([
    ['chromium', '159.0.8154.112'],
    ['firefox', '146.0'],
  ] as const)('round-trips the %s build record', (browser, version) => {
    const line = formatBrowserMetadataRecord(createBrowserMetadata(browser, version));

    expect(parseBrowserMetadataRecord('capture log\n' + line + '\nfinished', browser))
      .toMatchObject({ browser, version });
  });

  it('rejects missing and ambiguous records', () => {
    expect(() => parseBrowserMetadataRecord('no metadata here', 'chromium'))
      .toThrow('emitted 0 browser metadata records');
    const line = formatBrowserMetadataRecord(createBrowserMetadata('chromium', '159'));
    expect(() => parseBrowserMetadataRecord(line + '\n' + line, 'chromium'))
      .toThrow('emitted 2 browser metadata records');
  });

  it('rejects malformed, wrong-browser and incomplete payloads', () => {
    expect(() => parseBrowserMetadataRecord('PERF_BROWSER_METADATA={bad json}', 'chromium'))
      .toThrow('Could not parse chromium browser metadata');
    expect(() => parseBrowserMetadataRecord(
      'PERF_BROWSER_METADATA={"browser":"firefox","version":"146"}',
      'chromium',
    )).toThrow('invalid browser build metadata');
    expect(() => parseBrowserMetadataRecord(
      'PERF_BROWSER_METADATA={"browser":"chromium","version":""}',
      'chromium',
    )).toThrow('invalid browser build metadata');
  });

  it('rejects empty versions at the producer boundary', () => {
    expect(() => createBrowserMetadata('chromium', '')).toThrow(
      'requires a non-empty version',
    );
  });
});
