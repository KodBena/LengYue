/**
 * Browser identity is evidence, not a label supplied by the capture script.
 *
 * Chromium identity is decoded from the browser-scoped CDP Browser.getVersion
 * response. Firefox identity is established by the Playwright Firefox engine
 * plus the launched process version and executable path.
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

export type BrowserIdentityDecodeResult =
  | {
      readonly kind: 'admitted';
      readonly identity: CapturedBrowserIdentity;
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

/** Decode the Browser.getVersion result without inferring branding from Playwright's engine name. */
export function decodeChromiumBrowserIdentity(
  value: unknown,
  executable: ChromiumExecutableProvenance,
): BrowserIdentityDecodeResult {
  if (!isRecord(value)) {
    return { kind: 'rejected', reason: 'Browser.getVersion did not return an object.' };
  }
  const rawProduct = nonEmptyString(value.product);
  const protocolVersion = nonEmptyString(value.protocolVersion);
  const revision = nonEmptyString(value.revision);
  const userAgent = nonEmptyString(value.userAgent);
  const javascriptVersion = nonEmptyString(value.jsVersion);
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
  const binaryIsValid =
    executable.kind === 'cdp-attached'
      ? executable.path === null
      : executable.kind === 'launched' &&
        nonEmptyString(executable.path) !== null &&
        ['default-system', 'explicit-cli', 'explicit-environment'].includes(executable.source);
  if (!binaryIsValid) {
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
  executable: FirefoxExecutableProvenance,
): BrowserIdentityDecodeResult {
  const version = nonEmptyString(versionValue);
  if (version === null) {
    return { kind: 'rejected', reason: 'Playwright did not report a Firefox process version.' };
  }
  if (
    !isRecord(executable) ||
    !['playwright-managed', 'explicit-path'].includes(executable.kind) ||
    nonEmptyString(executable.path) === null
  ) {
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
    const executableValue = value.executable;
    if (!isRecord(productValue) || !isRecord(executableValue)) {
      return { kind: 'rejected', reason: 'Chromium browserIdentity lacks product or executable provenance.' };
    }
    const rawProduct = nonEmptyString(productValue.rawProduct);
    const version = productValue.version === null
      ? null
      : nonEmptyString(productValue.version);
    const protocolVersion = nonEmptyString(value.protocolVersion);
    const revision = nonEmptyString(value.revision);
    const userAgent = nonEmptyString(value.userAgent);
    const javascriptVersion = nonEmptyString(value.javascriptVersion);
    const expectedProduct = rawProduct === null ? null : decodeChromiumProduct(rawProduct);
    if (
      expectedProduct === null ||
      productValue.kind !== expectedProduct.kind ||
      version !== expectedProduct.version ||
      protocolVersion === null ||
      revision === null ||
      userAgent === null ||
      javascriptVersion === null
    ) {
      return { kind: 'rejected', reason: 'Chromium browserIdentity product or CDP version evidence is inconsistent.' };
    }
    let executable: ChromiumExecutableProvenance;
    if (executableValue.kind === 'cdp-attached' && executableValue.path === null) {
      executable = { kind: 'cdp-attached', path: null };
    } else if (
      executableValue.kind === 'launched' &&
      nonEmptyString(executableValue.path) !== null &&
      ['default-system', 'explicit-cli', 'explicit-environment'].includes(String(executableValue.source))
    ) {
      executable = {
        kind: 'launched',
        path: String(executableValue.path),
        source: executableValue.source as ChromiumExecutableProvenance & never,
      } as ChromiumExecutableProvenance;
    } else {
      return { kind: 'rejected', reason: 'Chromium executable provenance is malformed.' };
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
    const executable = value.executable;
    const version = nonEmptyString(value.version);
    if (
      !isRecord(product) ||
      product.kind !== 'mozilla-firefox' ||
      product.name !== 'Firefox' ||
      !isRecord(executable) ||
      !['playwright-managed', 'explicit-path'].includes(String(executable.kind)) ||
      nonEmptyString(executable.path) === null ||
      version === null
    ) {
      return { kind: 'rejected', reason: 'Firefox browserIdentity product, version, or executable provenance is malformed.' };
    }
    return {
      kind: 'admitted',
      identity: {
        engine: 'firefox',
        product: { kind: 'mozilla-firefox', name: 'Firefox' },
        version,
        executable: executable.kind === 'playwright-managed'
          ? { kind: 'playwright-managed', path: String(executable.path) }
          : { kind: 'explicit-path', path: String(executable.path) },
      },
    };
  }
  return { kind: 'rejected', reason: 'browserIdentity engine discriminator is not chromium or firefox.' };
}
