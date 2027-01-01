/**
 * Tests for Playwright browser selection and version/protocol preflight.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  preflightBrowserBuild,
  selectFirefoxExecutable,
} from '../../../scripts/perf-browser-executable.mjs';

describe('Firefox executable selection', () => {
  it('selects Playwright-managed Firefox by default, never a system PATH candidate', () => {
    expect(selectFirefoxExecutable(
      undefined,
      undefined,
      '/home/test/.cache/ms-playwright/firefox-1620/firefox/firefox',
    )).toEqual({
      kind: 'playwright-managed',
      executablePath: '/home/test/.cache/ms-playwright/firefox-1620/firefox/firefox',
    });
  });

  it('treats an explicit Firefox override as a distinct, untrusted selection', () => {
    expect(selectFirefoxExecutable(
      '/opt/custom-firefox/firefox',
      undefined,
      '/home/test/.cache/ms-playwright/firefox-1620/firefox/firefox',
    )).toEqual({
      kind: 'explicit',
      executablePath: '/opt/custom-firefox/firefox',
    });
  });
});

describe('browser build preflight', () => {
  it('requires a successful Playwright launch handshake and exact baseline version', async () => {
    const close = vi.fn(async () => undefined);
    const launch = vi.fn(async () => ({ version: () => '162.0.1', close }));
    await expect(preflightBrowserBuild(
      { launch },
      '/playwright/firefox',
      'firefox',
      '162.0.1',
      'playwright-managed',
    )).resolves.toEqual({
      browser: 'firefox',
      version: '162.0.1',
      executablePath: '/playwright/firefox',
      selectionKind: 'playwright-managed',
    });
    expect(launch).toHaveBeenCalledWith({
      headless: true,
      executablePath: '/playwright/firefox',
    });
    expect(close).toHaveBeenCalledOnce();
  });

  it('rejects an incompatible Firefox before capture when launch handshake fails', async () => {
    const launch = vi.fn(async () => {
      throw new Error('Juggler pipe disconnected');
    });
    await expect(preflightBrowserBuild(
      { launch },
      '/usr/bin/firefox',
      'firefox',
      '162.0.1',
      'explicit',
    )).rejects.toThrow('Juggler pipe disconnected');
  });

  it('rejects a compatible protocol with a non-baseline browser version', async () => {
    const close = vi.fn(async () => undefined);
    const launch = vi.fn(async () => ({ version: () => '149.0.2', close }));
    await expect(preflightBrowserBuild(
      { launch },
      '/usr/bin/firefox',
      'firefox',
      '162.0.1',
      'explicit',
    )).rejects.toThrow('c5 requires 162.0.1');
    expect(close).toHaveBeenCalledOnce();
  });
});
