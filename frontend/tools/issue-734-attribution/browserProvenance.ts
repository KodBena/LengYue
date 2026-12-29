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


export type BrowserEngine = 'chromium' | 'firefox';

export interface BrowserAttributionCaptureInput {
  readonly browser: BrowserEngine | null;
  readonly scenario: string | null;
  readonly browserIdentity: BrowserIdentityDecodeResult;
  readonly captureHost: CaptureHostIdentityDecodeResult;
}

export interface BrowserAttributionInput {
  readonly campaignHost: CaptureHostIdentityDecodeResult;
  readonly captures: readonly BrowserAttributionCaptureInput[];
}

export type AttributedBrowserProduct =
  | {
      readonly engine: 'chromium';
      readonly kind: ChromiumProductIdentity['kind'];
      readonly name: string;
      readonly version: string | null;
      readonly rawProduct: string;
      readonly executableKind: ChromiumExecutableProvenance['kind'];
      readonly executablePath: string | null;
      readonly executableSource: 'default-system' | 'explicit-cli' | 'explicit-environment' | 'attached-binary-unknown';
      readonly executionHost: 'capture-host' | 'unverified-cdp-peer';
    }
  | {
      readonly engine: 'firefox';
      readonly kind: 'mozilla-firefox';
      readonly name: 'Firefox';
      readonly version: string;
      readonly executableKind: FirefoxExecutableProvenance['kind'];
      readonly executablePath: string;
      readonly executableSource: 'playwright-managed' | 'explicit-cli' | 'explicit-environment';
      readonly executionHost: 'capture-host';
    };

export interface BrowserAttributionCapture {
  readonly browser: BrowserEngine | null;
  readonly scenario: string | null;
  readonly product: AttributedBrowserProduct | null;
  readonly identityStatus: 'admitted' | 'not-established';
  readonly identityFailure: string | null;
  readonly captureHostStatus: 'admitted' | 'not-established';
}

export interface BrowserAttributionResult {
  readonly identityAdmissible: boolean;
  readonly sameHost: boolean | null;
  readonly performanceComparisonEligible: boolean;
  readonly googleChromeVsFirefoxEligible: boolean;
  readonly chromiumProduct: AttributedBrowserProduct | null;
  readonly firefoxProduct: AttributedBrowserProduct | null;
  readonly captures: readonly BrowserAttributionCapture[];
  readonly reasons: readonly string[];
}

function attributedProduct(identity: CapturedBrowserIdentity): AttributedBrowserProduct {
  if (identity.engine === 'firefox') {
    return {
      engine: 'firefox',
      kind: identity.product.kind,
      name: identity.product.name,
      version: identity.version,
      executableKind: identity.executable.kind,
      executablePath: identity.executable.path,
      executableSource: identity.executable.kind === 'explicit-path'
        ? identity.executable.source
        : 'playwright-managed',
      executionHost: 'capture-host',
    };
  }
  return {
    engine: 'chromium',
    kind: identity.product.kind,
    name: identity.product.rawProduct.split('/')[0] ?? identity.product.kind,
    version: identity.product.version,
    rawProduct: identity.product.rawProduct,
    executableKind: identity.executable.kind,
    executablePath: identity.executable.path,
    executableSource: identity.executable.kind === 'launched'
      ? identity.executable.source
      : 'attached-binary-unknown',
    executionHost: identity.executable.kind === 'launched'
      ? 'capture-host'
      : 'unverified-cdp-peer',
  };
}

function productFingerprint(product: AttributedBrowserProduct): string {
  return [
    product.kind,
    product.version ?? '',
    product.executableKind,
    product.executablePath ?? '',
    product.executableSource,
  ].join('|');
}

/**
 * Assess product attribution and same-host comparability from validated evidence.
 * Missing or unproven evidence is represented as unknown, never inferred.
 */
export function assessBrowserAttribution(
  input: BrowserAttributionInput,
): BrowserAttributionResult {
  const reasons: string[] = [];
  const campaignHost = input.campaignHost.kind === 'admitted'
    ? input.campaignHost.identity
    : null;
  if (campaignHost === null) {
    reasons.push('campaign manifest has no valid capture-host fingerprint.');
  }

  const captures: BrowserAttributionCapture[] = input.captures.map(capture => {
    const identity = capture.browserIdentity.kind === 'admitted'
      ? capture.browserIdentity.identity
      : null;
    const matchesEngine =
      identity !== null &&
      ((capture.browser === 'chromium' && identity.engine === 'chromium') ||
        (capture.browser === 'firefox' && identity.engine === 'firefox'));
    const product = matchesEngine && identity !== null ? attributedProduct(identity) : null;
    const identityStatus = product === null ? 'not-established' : 'admitted';
    const captureHost = capture.captureHost.kind === 'admitted'
      ? capture.captureHost.identity
      : null;
    const captureHostStatus = captureHost === null ? 'not-established' : 'admitted';

    if (product === null) {
      const identityReason = capture.browserIdentity.kind === 'rejected'
        ? capture.browserIdentity.reason
        : 'browser product identity does not match the capture engine.';
      reasons.push(
        (capture.browser ?? 'unknown') + '/' + (capture.scenario ?? 'unknown') +
        ': product identity is not established: ' + identityReason,
      );
    }
    if (captureHost === null) {
      const hostReason = capture.captureHost.kind === 'rejected'
        ? capture.captureHost.reason
        : 'capture-host fingerprint is missing.';
      reasons.push(
        (capture.browser ?? 'unknown') + '/' + (capture.scenario ?? 'unknown') +
        ': capture-host identity is not established: ' + hostReason,
      );
    } else if (campaignHost !== null && captureHost.fingerprint !== campaignHost.fingerprint) {
      reasons.push(
        (capture.browser ?? 'unknown') + '/' + (capture.scenario ?? 'unknown') +
        ': sidecar capture host differs from campaign host.',
      );
    }
    if (product?.executionHost === 'unverified-cdp-peer') {
      reasons.push(
        (capture.browser ?? 'unknown') + '/' + (capture.scenario ?? 'unknown') +
        ': CDP attach identifies the browser product but cannot prove that the browser process runs on the capture host.',
      );
    }

    return {
      browser: capture.browser,
      scenario: capture.scenario,
      product,
      identityStatus,
      identityFailure: product === null
        ? (capture.browserIdentity.kind === 'rejected' ? capture.browserIdentity.reason : 'browser identity does not match the capture engine.')
        : null,
      captureHostStatus,
    };
  });

  const sidecarHostResults = input.captures.map(capture =>
    capture.captureHost.kind === 'admitted' ? capture.captureHost.identity : null,
  );
  const knownHostFingerprints = sidecarHostResults
    .filter((host): host is CaptureHostIdentity => host !== null)
    .map(host => host.fingerprint);
  const uniqueHostFingerprints = [...new Set(knownHostFingerprints)];
  const allCaptureHostsKnown =
    input.captures.length > 0 &&
    sidecarHostResults.every(host => host !== null);

  let sameHost: boolean | null = null;
  const manifestMismatch =
    campaignHost !== null &&
    uniqueHostFingerprints.length > 0 &&
    uniqueHostFingerprints.some(fingerprint => fingerprint !== campaignHost.fingerprint);
  if (uniqueHostFingerprints.length > 1 || manifestMismatch) {
    sameHost = false;
    reasons.push('capture sidecar host fingerprints disagree with each other or the campaign manifest.');
  } else if (
    campaignHost !== null &&
    uniqueHostFingerprints.length === 1 &&
    uniqueHostFingerprints[0] === campaignHost.fingerprint &&
    allCaptureHostsKnown
  ) {
    sameHost = captures.every(capture =>
      capture.product?.executionHost === 'capture-host',
    ) ? true : null;
  }

  const identityAdmissible =
    captures.length > 0 &&
    captures.every(capture =>
      capture.identityStatus === 'admitted' &&
      capture.product !== null,
    );
  const engines = new Set(
    captures.map(capture => capture.product?.engine).filter(
      (engine): engine is BrowserEngine => engine !== undefined,
    ),
  );
  const bothEnginesPresent = engines.has('chromium') && engines.has('firefox');
  if (!bothEnginesPresent) {
    reasons.push('both Chromium and Firefox identities are not present.');
  }

  const enginesToCompare: readonly BrowserEngine[] = ['chromium', 'firefox'];
  const versionsConsistent = enginesToCompare.every(engine => {
    const fingerprints = captures
      .map(capture => capture.product)
      .filter((product): product is AttributedBrowserProduct =>
        product !== null && product.engine === engine,
      )
      .map(productFingerprint);
    return fingerprints.length > 0 && new Set(fingerprints).size === 1;
  });
  if (!versionsConsistent) {
    reasons.push('browser product, version, or executable provenance varies within one engine campaign.');
  }
  if (sameHost !== true) {
    reasons.push(sameHost === false
      ? 'same-host comparison is rejected because host fingerprints differ.'
      : 'same-host comparison is not established for every browser process.');
  }

  const products = captures
    .map(capture => capture.product)
    .filter((product): product is AttributedBrowserProduct => product !== null);
  const chromiumProduct = products.find(product => product.engine === 'chromium') ?? null;
  const firefoxProduct = products.find(product => product.engine === 'firefox') ?? null;
  const performanceComparisonEligible =
    identityAdmissible &&
    bothEnginesPresent &&
    versionsConsistent &&
    sameHost === true;
  return {
    identityAdmissible,
    sameHost,
    performanceComparisonEligible,
    googleChromeVsFirefoxEligible:
      performanceComparisonEligible && chromiumProduct?.kind === 'google-chrome',
    chromiumProduct,
    firefoxProduct,
    captures,
    reasons: [...new Set(reasons)],
  };
}
