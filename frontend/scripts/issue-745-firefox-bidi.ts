/**
 * scripts/issue-745-firefox-bidi.ts
 *
 * Local WebDriver BiDi capability for Firefox's privileged about:memory
 * reporter. The SPA workload remains owned by Playwright/Juggler; this
 * capability owns only the separate privileged report tab in the same process.
 *
 * License: Public Domain (The Unlicense)
 */
import { createServer } from 'node:net';

export type FirefoxRemoteAgentMode =
  | { readonly kind: 'standard' }
  | {
      readonly kind: 'issue-745-memory-report';
      readonly port: number;
    };

export interface FirefoxBiDiTimeouts {
  readonly socketOpenMs: number;
  readonly commandMs: number;
  readonly reportReadyMs: number;
  readonly memoryMinimizeMs: number;
  readonly reportMeasureMs: number;
  readonly pollIntervalMs: number;
}

export const ISSUE_745_FIREFOX_BIDI_TIMEOUTS: FirefoxBiDiTimeouts = {
  socketOpenMs: 5_000,
  commandMs: 5_000,
  reportReadyMs: 8_000,
  memoryMinimizeMs: 20_000,
  reportMeasureMs: 20_000,
  pollIntervalMs: 100,
};

export interface FirefoxBiDiSocketFactory {
  create(url: string): WebSocket;
}

export interface FirefoxPrivilegedMemoryReporter {
  captureReport(appUrl: string): Promise<string>;
  close(): Promise<void>;
}

interface PendingCommand {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeRecord(value: unknown, description: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError('Firefox BiDi ' + description + ' must be an object.');
  }
  return value;
}

function decodeStringField(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError('Firefox BiDi field "' + field + '" must be a non-empty string.');
  }
  return value;
}

function decodeBiDiMessage(value: unknown): {
  readonly id: number;
  readonly result?: unknown;
  readonly error?: string;
  readonly message?: string;
} | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(typeof value === 'string' ? value : String(value));
  } catch {
    return null;
  }
  if (!isRecord(parsed) || typeof parsed.id !== 'number' || !Number.isSafeInteger(parsed.id)) {
    return null;
  }
  if (parsed.type === 'success') {
    return { id: parsed.id, result: parsed.result };
  }
  if (
    parsed.type === 'error' &&
    typeof parsed.error === 'string' &&
    typeof parsed.message === 'string'
  ) {
    return { id: parsed.id, error: parsed.error, message: parsed.message };
  }
  return null;
}

function decodeScriptValue(value: unknown, expectedType: 'string' | 'boolean'): string | boolean {
  const response = decodeRecord(value, 'script.evaluate response');
  if (response.type !== 'success') {
    const details = isRecord(response.exceptionDetails) &&
      typeof response.exceptionDetails.text === 'string'
      ? response.exceptionDetails.text
      : 'script execution failed';
    throw new TypeError('Firefox BiDi script evaluation failed: ' + details);
  }
  const result = decodeRecord(response.result, 'script.evaluate result');
  if (result.type !== expectedType) {
    throw new TypeError(
      'Firefox BiDi script result type mismatch: expected ' + expectedType +
      ', received ' + String(result.type) + '.',
    );
  }
  if (expectedType === 'string') {
    return decodeStringField(result.value, 'script result');
  }
  if (typeof result.value !== 'boolean') {
    throw new TypeError('Firefox BiDi boolean script result must contain a boolean value.');
  }
  return result.value;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

/** Remove inherited privileged access from ordinary runs; grant it only to #745. */
export function createFirefoxRemoteAgentEnvironment(
  baseEnvironment: NodeJS.ProcessEnv,
  mode: FirefoxRemoteAgentMode,
): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = { ...baseEnvironment };
  delete environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS;
  if (mode.kind === 'issue-745-memory-report') {
    environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = '1';
  }
  return environment;
}

/** The discriminated mode owns the exact Remote Agent command-line capability. */
export function createFirefoxRemoteAgentArguments(
  mode: FirefoxRemoteAgentMode,
): readonly string[] {
  if (mode.kind === 'standard') return [];
  if (!Number.isSafeInteger(mode.port) || mode.port < 1 || mode.port > 65_535) {
    throw new RangeError('Firefox Remote Agent port must be an integer in [1, 65535].');
  }
  return ['--remote-debugging-port=' + mode.port];
}

/** Reserve an ephemeral loopback port for the in-process Firefox Remote Agent. */
export async function acquireFirefoxRemoteAgentPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  if (address === null || typeof address === 'string') {
    await new Promise<void>(resolve => server.close(() => resolve()));
    throw new Error('Firefox Remote Agent port reservation returned no TCP address.');
  }
  const port = address.port;
  await new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  return port;
}

class FirefoxBiDiMemoryReporter implements FirefoxPrivilegedMemoryReporter {
  private nextCommandId = 1;
  private readonly pending = new Map<number, PendingCommand>();
  private readonly socket: WebSocket;
  private readonly timeouts: FirefoxBiDiTimeouts;
  private sessionEstablished = false;
  private closed = false;

  private constructor(
    socket: WebSocket,
    timeouts: FirefoxBiDiTimeouts,
  ) {
    this.socket = socket;
    this.timeouts = timeouts;
    socket.addEventListener('message', this.onMessage);
    socket.addEventListener('close', this.onSocketClosed);
    socket.addEventListener('error', this.onSocketError);
  }

  static async connect(
    port: number,
    expectedBrowserVersion: string,
    options: {
      readonly timeouts?: FirefoxBiDiTimeouts;
      readonly socketFactory?: FirefoxBiDiSocketFactory;
    } = {},
  ): Promise<FirefoxBiDiMemoryReporter> {
    if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
      throw new RangeError('Firefox Remote Agent port must be an integer in [1, 65535].');
    }
    const timeouts = options.timeouts ?? ISSUE_745_FIREFOX_BIDI_TIMEOUTS;
    const url = 'ws://127.0.0.1:' + port + '/session';
    const socket = (options.socketFactory ?? { create: endpoint => new WebSocket(endpoint) }).create(url);
    try {
      await FirefoxBiDiMemoryReporter.waitForOpen(socket, timeouts.socketOpenMs);
    } catch (error) {
      socket.close();
      throw error;
    }
    const reporter = new FirefoxBiDiMemoryReporter(socket, timeouts);

    try {
      const sessionValue = decodeRecord(
        await reporter.command('session.new', { capabilities: { alwaysMatch: {} } }),
        'session.new result',
      );
      reporter.sessionEstablished = true;
      const capabilities = decodeRecord(sessionValue.capabilities, 'session capabilities');
      const browserName = decodeStringField(capabilities.browserName, 'browserName').toLowerCase();
      const browserVersion = decodeStringField(capabilities.browserVersion, 'browserVersion');
      if (browserName !== 'firefox' || browserVersion !== expectedBrowserVersion) {
        throw new Error(
          'Firefox BiDi endpoint identity mismatch: expected Firefox/' + expectedBrowserVersion +
          ', received ' + browserName + '/' + browserVersion + '.',
        );
      }
      return reporter;
    } catch (error) {
      await reporter.close().catch(() => {});
      throw error;
    }
  }

  private static async waitForOpen(socket: WebSocket, timeoutMs: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const cleanup = (): void => {
        clearTimeout(timer);
        socket.removeEventListener('open', onOpen);
        socket.removeEventListener('error', onError);
        socket.removeEventListener('close', onClose);
      };
      const onOpen = (): void => {
        cleanup();
        resolve();
      };
      const onError = (): void => {
        cleanup();
        reject(new Error('Firefox WebDriver BiDi socket failed before opening.'));
      };
      const onClose = (): void => {
        cleanup();
        reject(new Error('Firefox WebDriver BiDi socket closed before opening.'));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Firefox WebDriver BiDi socket did not open within ' + timeoutMs + ' ms.'));
      }, timeoutMs);
      socket.addEventListener('open', onOpen, { once: true });
      socket.addEventListener('error', onError, { once: true });
      socket.addEventListener('close', onClose, { once: true });
    });
  }

  private readonly onMessage = (event: MessageEvent): void => {
    const response = decodeBiDiMessage(event.data);
    if (response === null) return;
    const pending = this.pending.get(response.id);
    if (pending === undefined) return;
    clearTimeout(pending.timer);
    this.pending.delete(response.id);

    if (response.error !== undefined) {
      pending.reject(new Error('Firefox WebDriver BiDi ' + response.error + ': ' + response.message));
    } else {
      pending.resolve(response.result);
    }
  };

  private readonly onSocketClosed = (): void => {
    this.rejectPending(new Error('Firefox WebDriver BiDi socket closed.'));
  };

  private readonly onSocketError = (): void => {
    this.rejectPending(new Error('Firefox WebDriver BiDi socket reported an error.'));
  };

  private rejectPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }

  private async command(
    method: string,
    params: Record<string, unknown>,
    timeoutMs = this.timeouts.commandMs,
  ): Promise<unknown> {
    if (this.closed || this.socket.readyState !== WebSocket.OPEN) {
      throw new Error('Cannot send Firefox WebDriver BiDi command after the socket has closed.');
    }
    const id = this.nextCommandId++;
    const response = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Firefox WebDriver BiDi command "' + method + '" timed out after ' + timeoutMs + ' ms.'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
    });

    try {
      this.socket.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      const pending = this.pending.get(id);
      if (pending !== undefined) clearTimeout(pending.timer);
      this.pending.delete(id);
      throw error;
    }

    return await response;
  }

  private async evaluateString(context: string, expression: string): Promise<string> {
    const response = await this.command('script.evaluate', {
      expression,
      target: { context },
      awaitPromise: true,
      resultOwnership: 'none',
    });
    const result = decodeScriptValue(response, 'string');
    if (typeof result !== 'string') {
      throw new TypeError('Firefox BiDi string evaluation returned a non-string value.');
    }
    return result;
  }

  private async evaluateBoolean(context: string, expression: string): Promise<boolean> {
    const response = await this.command('script.evaluate', {
      expression,
      target: { context },
      awaitPromise: true,
      resultOwnership: 'none',
    });
    const result = decodeScriptValue(response, 'boolean');
    if (typeof result !== 'boolean') {
      throw new TypeError('Firefox BiDi boolean evaluation returned a non-boolean value.');
    }
    return result;
  }

  private async waitForBoolean(
    context: string,
    expression: string,
    timeoutMs: number,
    description: string,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.evaluateBoolean(context, expression)) return;
      await delay(this.timeouts.pollIntervalMs);
    }
    throw new Error('Firefox about:memory did not satisfy "' + description + '" within ' + timeoutMs + ' ms.');
  }

  private async waitForReport(context: string, appOrigin: string): Promise<string> {
    const originLiteral = JSON.stringify(appOrigin);
    const reportReadyExpression =
      'document.title.toLowerCase().includes("live measurement") && (() => {' +
      ' const text = document.body?.textContent ?? "";' +
      ' return text.includes(' + originLiteral + ') &&' +
      ' text.includes("explicit") && text.includes("window-objects");' +
      ' })()';
    await this.waitForBoolean(
      context,
      reportReadyExpression,
      this.timeouts.reportMeasureMs,
      'live explicit/window-objects report for ' + appOrigin,
    );
    // Transfer the potentially large report only once, after its readiness
    // witness. Polling the complete body over BiDi would amplify the capture's
    // own allocation and transport overhead.
    return this.evaluateString(context, 'document.body?.innerText ?? ""');
  }

  async captureReport(appUrl: string): Promise<string> {
    const appOrigin = new URL(appUrl).origin;
    const createResult = decodeRecord(
      await this.command('browsingContext.create', { type: 'tab', background: true }),
      'browsingContext.create result',
    );
    const reportContext = decodeStringField(createResult.context, 'browsingContext.context');

    try {
      await this.command('browsingContext.navigate', {
        context: reportContext,
        url: 'about:memory',
        wait: 'none',
      });
      await this.waitForBoolean(
        reportContext,
        '(() => { const element = document.querySelector("#measureButton"); return !!element && element.getBoundingClientRect().width > 0; })()',
        this.timeouts.reportReadyMs,
        'measure control visible',
      );

      const minimizeClicked = await this.evaluateBoolean(
        reportContext,
        '(() => { const button = [...document.querySelectorAll("button")].find(candidate => candidate.textContent?.trim() === "Minimize memory usage"); if (!button) return false; button.click(); return true; })()',
      );
      if (!minimizeClicked) {
        throw new Error('Firefox about:memory did not expose the Minimize memory usage control.');
      }
      await this.waitForBoolean(
        reportContext,
        'document.body?.textContent?.includes("Memory minimization completed") ?? false',
        this.timeouts.memoryMinimizeMs,
        'global memory minimization complete',
      );

      const measureClicked = await this.evaluateBoolean(
        reportContext,
        '(() => { const button = document.querySelector("#measureButton"); if (!button) return false; button.click(); return true; })()',
      );
      if (!measureClicked) {
        throw new Error('Firefox about:memory lost its measure control after memory minimization.');
      }
      return await this.waitForReport(reportContext, appOrigin);
    } finally {
      await this.command(
        'browsingContext.close',
        { context: reportContext },
        this.timeouts.commandMs,
      );
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    try {
      if (this.sessionEstablished && this.socket.readyState === WebSocket.OPEN) {
        await this.command('session.end', {}, this.timeouts.commandMs);
      }
    } finally {
      this.closed = true;
      this.rejectPending(new Error('Firefox WebDriver BiDi reporter was closed.'));
      this.socket.removeEventListener('message', this.onMessage);
      this.socket.removeEventListener('close', this.onSocketClosed);
      this.socket.removeEventListener('error', this.onSocketError);
      this.socket.close();
    }
  }
}

export function connectFirefoxPrivilegedMemoryReporter(
  port: number,
  expectedBrowserVersion: string,
  options: {
    readonly timeouts?: FirefoxBiDiTimeouts;
    readonly socketFactory?: FirefoxBiDiSocketFactory;
  } = {},
): Promise<FirefoxPrivilegedMemoryReporter> {
  return FirefoxBiDiMemoryReporter.connect(port, expectedBrowserVersion, options);
}
