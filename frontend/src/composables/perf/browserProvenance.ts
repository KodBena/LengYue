/**
 * Browser and host identity are evidence, not labels supplied by a capture script.
 *
 * Chromium identity is decoded from the browser-scoped CDP Browser.getVersion
 * response. Firefox identity is established from the launched Firefox process.
 * Host fingerprints allow same-host checks without serializing the hostname.
 *
 * License: Public Domain (The Unlicense)
 */

export type ChromiumProductIdentity =
  | {
      readonly kind: 'google-chrome';
      readonly rawProduct: string;
      readonly version: string;
    }
  | {
      readonly kind: 'chromium';
      readonly rawProduct: string;
      readonly version: string;
    }
  | {
      readonly kind: 'other-chromium-based';
      readonly rawProduct: string;
      readonly version: string | null;
    };

export type ChromiumExecutableProvenance =
  | {
      readonly kind: 'cdp-attached';
      readonly path: null;
    }
  | {
      readonly kind: 'launched';
      readonly path: string;
      readonly source: 'default-system' | 'explicit-cli' | 'explicit-environment';
    };

export interface ChromiumBrowserIdentity {
  readonly engine: 'chromium';
  readonly product: ChromiumProductIdentity;
  readonly protocolVersion: string;
  readonly revision: string;
  readonly userAgent: string;
  readonly javascriptVersion: string;
  readonly executable: ChromiumExecutableProvenance;
}

export type FirefoxExecutableProvenance =
  | {
      readonly kind: 'playwright-managed';
      readonly path: string;
    }
  | {
      readonly kind: 'explicit-path';
      readonly path: string;
      readonly source: 'explicit-cli' | 'explicit-environment';
    };

export interface FirefoxBrowserIdentity {
  readonly engine: 'firefox';
  readonly product: {
    readonly kind: 'mozilla-firefox';
    readonly name: 'Firefox';
  };
  readonly version: string;
  readonly executable: FirefoxExecutableProvenance;
}

export type CapturedBrowserIdentity =
  | ChromiumBrowserIdentity
  | FirefoxBrowserIdentity;

export interface CaptureHostIdentity {
  /** SHA-256 of local hostname, OS, kernel release, and architecture. */
  readonly fingerprint: string;
  readonly platform: string;
  readonly kernelRelease: string;
  readonly architecture: string;
}

export type BrowserIdentityDecodeResult =
  | {
      readonly kind: 'admitted';
      readonly identity: CapturedBrowserIdentity;
    }
  | {
      readonly kind: 'rejected';
      readonly reason: string;
    };

export type CaptureHostIdentityDecodeResult =
  | {
      readonly kind: 'admitted';
      readonly identity: CaptureHostIdentity;
    }
  | {
      readonly kind: 'rejected';
      readonly reason: string;
    };

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function decodeChromiumProduct(rawProduct: string): ChromiumProductIdentity {
  const slash = rawProduct.indexOf('/');
  const productName = slash < 0 ? rawProduct : rawProduct.slice(0, slash);
  const version = slash < 0 ? null : nonEmptyString(rawProduct.slice(slash + 1));

  if ((productName === 'Chrome' || productName === 'HeadlessChrome') && version !== null) {
    return { kind: 'google-chrome', rawProduct, version };
  }
  if (productName === 'Chromium' && version !== null) {
    return { kind: 'chromium', rawProduct, version };
  }
  return { kind: 'other-chromium-based', rawProduct, version };
}

function decodeChromiumExecutable(value: unknown): ChromiumExecutableProvenance | null {
  if (!isRecord(value)) return null;

  if (value.kind === 'cdp-attached' && value.path === null) {
    return { kind: 'cdp-attached', path: null };
  }

  if (value.kind !== 'launched') return null;
  const path = nonEmptyString(value.path);
  const source = value.source;
  if (
    path === null ||
    (source !== 'default-system' &&
      source !== 'explicit-cli' &&
      source !== 'explicit-environment')
  ) return null;

  return { kind: 'launched', path, source };
}

function decodeFirefoxExecutable(value: unknown): FirefoxExecutableProvenance | null {
  if (!isRecord(value)) return null;
  const path = nonEmptyString(value.path);
  if (path === null) return null;

  if (value.kind === 'playwright-managed') {
    return { kind: 'playwright-managed', path };
  }
  if (
    value.kind === 'explicit-path' &&
    (value.source === 'explicit-cli' || value.source === 'explicit-environment')
  ) {
    return { kind: 'explicit-path', path, source: value.source };
  }
  return null;
}

/** Decode the Browser.getVersion result without inferring branding from Playwright's engine name. */
export function decodeChromiumBrowserIdentity(
  value: unknown,
  executableValue: unknown,
): BrowserIdentityDecodeResult {
  if (!isRecord(value)) {
    return { kind: 'rejected', reason: 'Browser.getVersion did not return an object.' };
  }
  const rawProduct = nonEmptyString(value.product);
  const protocolVersion = nonEmptyString(value.protocolVersion);
  const revision = nonEmptyString(value.revision);
  const userAgent = nonEmptyString(value.userAgent);
  const javascriptVersion = nonEmptyString(value.jsVersion);
  const executable = decodeChromiumExecutable(executableValue);
  if (
    rawProduct === null ||
    protocolVersion === null ||
    revision === null ||
    userAgent === null ||
    javascriptVersion === null
  ) {
    return {
      kind: 'rejected',
      reason: 'Browser.getVersion omitted product, protocolVersion, revision, userAgent, or jsVersion.',
    };
  }
  if (executable === null) {
    return { kind: 'rejected', reason: 'Chromium executable provenance is malformed.' };
  }
  return {
    kind: 'admitted',
    identity: {
      engine: 'chromium',
      product: decodeChromiumProduct(rawProduct),
      protocolVersion,
      revision,
      userAgent,
      javascriptVersion,
      executable,
    },
  };
}

/** Build Firefox provenance from the actual launched Playwright Firefox process. */
export function decodeFirefoxBrowserIdentity(
  versionValue: unknown,
  executableValue: unknown,
): BrowserIdentityDecodeResult {
  const version = nonEmptyString(versionValue);
  const executable = decodeFirefoxExecutable(executableValue);
  if (version === null) {
    return { kind: 'rejected', reason: 'Playwright did not report a Firefox process version.' };
  }
  if (executable === null) {
    return { kind: 'rejected', reason: 'Firefox executable provenance is malformed.' };
  }
  return {
    kind: 'admitted',
    identity: {
      engine: 'firefox',
      product: { kind: 'mozilla-firefox', name: 'Firefox' },
      version,
      executable,
    },
  };
}

/** Validate a serialized identity at the analyzer boundary before using it for attribution. */
export function validateBrowserIdentity(value: unknown): BrowserIdentityDecodeResult {
  if (!isRecord(value)) {
    return { kind: 'rejected', reason: 'browserIdentity is missing or is not an object.' };
  }
  if (value.engine === 'chromium') {
    const productValue = value.product;
    if (!isRecord(productValue)) {
      return { kind: 'rejected', reason: 'Chromium browserIdentity lacks product metadata.' };
    }
    const rawProduct = nonEmptyString(productValue.rawProduct);
    const expectedProduct = rawProduct === null ? null : decodeChromiumProduct(rawProduct);
    const productVersion = productValue.version === null
      ? null
      : nonEmptyString(productValue.version);
    const protocolVersion = nonEmptyString(value.protocolVersion);
    const revision = nonEmptyString(value.revision);
    const userAgent = nonEmptyString(value.userAgent);
    const javascriptVersion = nonEmptyString(value.javascriptVersion);
    const executable = decodeChromiumExecutable(value.executable);

    if (
      expectedProduct === null ||
      productValue.kind !== expectedProduct.kind ||
      productVersion !== expectedProduct.version ||
      protocolVersion === null ||
      revision === null ||
      userAgent === null ||
      javascriptVersion === null ||
      executable === null
    ) {
      return {
        kind: 'rejected',
        reason: 'Chromium browserIdentity product, CDP version evidence, or executable provenance is inconsistent.',
      };
    }
    return {
      kind: 'admitted',
      identity: {
        engine: 'chromium',
        product: expectedProduct,
        protocolVersion,
        revision,
        userAgent,
        javascriptVersion,
        executable,
      },
    };
  }
  if (value.engine === 'firefox') {
    const product = value.product;
    const version = nonEmptyString(value.version);
    const executable = decodeFirefoxExecutable(value.executable);
    if (
      !isRecord(product) ||
      product.kind !== 'mozilla-firefox' ||
      product.name !== 'Firefox' ||
      version === null ||
      executable === null
    ) {
      return {
        kind: 'rejected',
        reason: 'Firefox browserIdentity product, version, or executable provenance is malformed.',
      };
    }
    return {
      kind: 'admitted',
      identity: {
        engine: 'firefox',
        product: { kind: 'mozilla-firefox', name: 'Firefox' },
        version,
        executable,
      },
    };
  }
  return { kind: 'rejected', reason: 'browserIdentity engine discriminator is not chromium or firefox.' };
}

/** Validate same-host evidence without exposing or trusting a serialized hostname. */
export function validateCaptureHostIdentity(value: unknown): CaptureHostIdentityDecodeResult {
  if (!isRecord(value)) {
    return { kind: 'rejected', reason: 'captureHost is missing or is not an object.' };
  }
  const fingerprint = nonEmptyString(value.fingerprint);
  const platform = nonEmptyString(value.platform);
  const kernelRelease = nonEmptyString(value.kernelRelease);
  const architecture = nonEmptyString(value.architecture);
  if (
    fingerprint === null ||
    !/^[a-f0-9]{64}$/u.test(fingerprint) ||
    platform === null ||
    kernelRelease === null ||
    architecture === null
  ) {
    return { kind: 'rejected', reason: 'captureHost fingerprint or operating-system metadata is malformed.' };
  }
  return {
    kind: 'admitted',
    identity: { fingerprint, platform, kernelRelease, architecture },
  };
}
