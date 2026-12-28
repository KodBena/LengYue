// @vitest-environment node
/**
 * tests/unit/scripts/browser-provenance.test.ts
 *
 * Contract tests for typed browser and capture-host identity decoding.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  decodeChromiumBrowserIdentity,
  decodeFirefoxBrowserIdentity,
  validateBrowserIdentity,
  validateCaptureHostIdentity,
  assessBrowserAttribution,
} from '../../../tools/issue-734-attribution/browserProvenance';

const chromiumVersion = {
  protocolVersion: '1.3',
  product: 'Chrome/148.0.7778.215',
  revision: '@revision',
  userAgent: 'Mozilla/5.0 Chrome/148.0.7778.215',
  jsVersion: '14.8.0',
};

describe('browser provenance', () => {
  it('distinguishes Google Chrome from the Chromium browser build', () => {
    const chrome = decodeChromiumBrowserIdentity(chromiumVersion, {
      kind: 'launched',
      path: '/usr/bin/google-chrome',
      source: 'explicit-cli',
    });
    const chromium = decodeChromiumBrowserIdentity({
      ...chromiumVersion,
      product: 'Chromium/148.0.7778.215',
    }, {
      kind: 'launched',
      path: '/usr/bin/chromium',
      source: 'default-system',
    });

    expect(chrome).toMatchObject({
      kind: 'admitted',
      identity: {
        product: { kind: 'google-chrome', version: '148.0.7778.215' },
        executable: { kind: 'launched', source: 'explicit-cli' },
      },
    });
    expect(chromium).toMatchObject({
      kind: 'admitted',
      identity: {
        product: { kind: 'chromium', version: '148.0.7778.215' },
      },
    });
  });

  it('records CDP attach without inventing the remote executable path', () => {
    const decoded = decodeChromiumBrowserIdentity(chromiumVersion, {
      kind: 'cdp-attached',
      path: null,
    });
    expect(decoded).toMatchObject({
      kind: 'admitted',
      identity: { executable: { kind: 'cdp-attached', path: null } },
    });
  });

  it.each([
    { kind: 'launched', path: '/usr/bin/chrome', source: 'untrusted-source' },
    { kind: 'cdp-attached', path: '/usr/bin/chrome' },
    { kind: 'launched', path: '', source: 'explicit-cli' },
    null,
  ])('rejects malformed Chromium executable provenance: %j', executable => {
    expect(decodeChromiumBrowserIdentity(chromiumVersion, executable).kind).toBe('rejected');
  });

  it('rejects incomplete CDP Browser.getVersion evidence', () => {
    expect(decodeChromiumBrowserIdentity({
      product: 'Chrome/148.0.7778.215',
      protocolVersion: '1.3',
    }, { kind: 'cdp-attached', path: null }).kind).toBe('rejected');
  });

  it('identifies the Playwright-managed Firefox binary separately from an explicit path', () => {
    const managed = decodeFirefoxBrowserIdentity('162.0.1', {
      kind: 'playwright-managed',
      path: '/home/user/.cache/ms-playwright/firefox/firefox',
    });
    const explicit = decodeFirefoxBrowserIdentity('162.0.1', {
      kind: 'explicit-path',
      path: '/usr/bin/firefox',
      source: 'explicit-environment',
    });
    expect(managed).toMatchObject({
      kind: 'admitted',
      identity: {
        product: { kind: 'mozilla-firefox', name: 'Firefox' },
        executable: { kind: 'playwright-managed' },
      },
    });
    expect(explicit).toMatchObject({
      kind: 'admitted',
      identity: { executable: { kind: 'explicit-path', path: '/usr/bin/firefox', source: 'explicit-environment' } },
    });
  });

  it('rejects an explicit Firefox path without a typed selection source', () => {
    expect(decodeFirefoxBrowserIdentity('162.0.1', {
      kind: 'explicit-path',
      path: '/usr/bin/firefox',
      source: 'unknown',
    }).kind).toBe('rejected');
  });

  it('rejects browser labels that disagree with the decoded product', () => {
    const decoded = decodeChromiumBrowserIdentity(chromiumVersion, {
      kind: 'launched',
      path: '/usr/bin/chromium',
      source: 'default-system',
    });
    if (decoded.kind !== 'admitted') throw new Error(decoded.reason);
    const forged = {
      ...decoded.identity,
      product: { ...decoded.identity.product, kind: 'chromium' },
    };
    expect(validateBrowserIdentity(forged).kind).toBe('rejected');
  });

  it('rejects unknown serialized executable discriminants rather than coercing them', () => {
    const decoded = validateBrowserIdentity({
      engine: 'chromium',
      product: { kind: 'google-chrome', rawProduct: 'Chrome/148.0', version: '148.0' },
      protocolVersion: '1.3',
      revision: '@revision',
      userAgent: 'UA',
      javascriptVersion: '14.8.0',
      executable: { kind: 'launched', path: '/usr/bin/chrome', source: 'arbitrary' },
    });
    expect(decoded).toEqual({
      kind: 'rejected',
      reason: 'Chromium browserIdentity product, CDP version evidence, or executable provenance is inconsistent.',
    });
  });


  it('admits Chrome versus Firefox performance attribution on one launched host', () => {
    const hostA = validateCaptureHostIdentity({
      fingerprint: 'a'.repeat(64),
      platform: 'linux',
      kernelRelease: '6.12.0',
      architecture: 'x64',
    });
    const chromium = decodeChromiumBrowserIdentity(chromiumVersion, {
      kind: 'launched',
      path: '/usr/bin/google-chrome',
      source: 'explicit-cli',
    });
    const firefox = decodeFirefoxBrowserIdentity('162.0.1', {
      kind: 'explicit-path',
      path: '/usr/bin/firefox',
      source: 'explicit-cli',
    });
    const result = assessBrowserAttribution({
      campaignHost: hostA,
      captures: [
        { browser: 'chromium', scenario: 'tree-expand-collapse', browserIdentity: chromium, captureHost: hostA },
        { browser: 'firefox', scenario: 'tree-expand-collapse', browserIdentity: firefox, captureHost: hostA },
      ],
    });

    expect(result).toMatchObject({
      identityAdmissible: true,
      sameHost: true,
      performanceComparisonEligible: true,
      googleChromeVsFirefoxEligible: true,
      chromiumProduct: { kind: 'google-chrome', version: '148.0.7778.215' },
      firefoxProduct: { kind: 'mozilla-firefox', version: '162.0.1' },
    });
  });

  it('does not infer the browser process host from a CDP attachment', () => {
    const host = validateCaptureHostIdentity({
      fingerprint: 'a'.repeat(64),
      platform: 'linux',
      kernelRelease: '6.12.0',
      architecture: 'x64',
    });
    const attachedChromium = decodeChromiumBrowserIdentity(chromiumVersion, {
      kind: 'cdp-attached',
      path: null,
    });
    const firefox = decodeFirefoxBrowserIdentity('162.0.1', {
      kind: 'playwright-managed',
      path: '/opt/playwright/firefox/firefox',
    });
    const result = assessBrowserAttribution({
      campaignHost: host,
      captures: [
        { browser: 'chromium', scenario: 'tree-expand-collapse', browserIdentity: attachedChromium, captureHost: host },
        { browser: 'firefox', scenario: 'tree-expand-collapse', browserIdentity: firefox, captureHost: host },
      ],
    });

    expect(result.identityAdmissible).toBe(true);
    expect(result.sameHost).toBeNull();
    expect(result.performanceComparisonEligible).toBe(false);
    expect(result.reasons.join(' ')).toContain('cannot prove that the browser process runs on the capture host');
  });

  it('rejects sidecar host fingerprints that disagree with the campaign manifest', () => {
    const campaignHost = validateCaptureHostIdentity({
      fingerprint: 'a'.repeat(64),
      platform: 'linux',
      kernelRelease: '6.12.0',
      architecture: 'x64',
    });
    const otherHost = validateCaptureHostIdentity({
      fingerprint: 'b'.repeat(64),
      platform: 'linux',
      kernelRelease: '6.12.0',
      architecture: 'x64',
    });
    const chromium = decodeChromiumBrowserIdentity(chromiumVersion, {
      kind: 'launched',
      path: '/usr/bin/chromium',
      source: 'default-system',
    });
    const firefox = decodeFirefoxBrowserIdentity('162.0.1', {
      kind: 'playwright-managed',
      path: '/opt/playwright/firefox/firefox',
    });
    const result = assessBrowserAttribution({
      campaignHost,
      captures: [
        { browser: 'chromium', scenario: 'tree-expand-collapse', browserIdentity: chromium, captureHost: campaignHost },
        { browser: 'firefox', scenario: 'tree-expand-collapse', browserIdentity: firefox, captureHost: otherHost },
      ],
    });

    expect(result.identityAdmissible).toBe(true);
    expect(result.sameHost).toBe(false);
    expect(result.performanceComparisonEligible).toBe(false);
  });

  it('validates a non-reversible capture-host fingerprint and rejects malformed values', () => {
    const host = {
      fingerprint: 'a'.repeat(64),
      platform: 'linux',
      kernelRelease: '6.12.0',
      architecture: 'x64',
    };
    expect(validateCaptureHostIdentity(host)).toMatchObject({ kind: 'admitted', identity: host });
    expect(validateCaptureHostIdentity({ ...host, fingerprint: 'hostname-is-not-a-fingerprint' }).kind)
      .toBe('rejected');
  });
});
