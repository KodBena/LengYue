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
  | { readonly kind: 'issue-745-memory-report' };

export const ISSUE_745_FIREFOX_BIDI_COMMAND_TIMEOUT_MS = 5_000;
export const ISSUE_745_FIREFOX_BIDI_OPEN_TIMEOUT_MS = 5_000;
export const ISSUE_745_FIREFOX_BIDI_READY_TIMEOUT_MS = 8_000;
export const ISSUE_745_FIREFOX_BIDI_COLLECTION_TIMEOUT_MS = 20_000;
export const ISSUE_745_FIREFOX_BIDI_POLL_INTERVAL_MS = 100;

export interface FirefoxBiDiScriptValue {
  readonly type: 'string' | 'boolean';
  readonly value: string | boolean;
}

export interface FirefoxBiDiScriptResult {
  readonly type: 'success' | 'exception';
  readonly realm?: string;
  readonly result?: FirefoxBiDiScriptValue;
  readonly exceptionDetails?: {
    readonly text?: string;
  };
}

interface FirefoxBiDiSessionNewResult {
  readonly sessionId: string;
  readonly capabilities: {
    readonly browserName?: string;
    readonly browserVersion?: string;
    readonly [key: string]: unknown;
  };
}

interface FirefoxBiDiCreateContextResult {
  readonly context: string;
  readonly userContext?: string;
}

interface FirefoxBiDiNavigateResult {
  readonly navigation: string | null;
  readonly url: string;
}

interface FirefoxBiDiCommandContracts {
  'session.new': {
    readonly params: {
      readonly capabilities: {
        readonly alwaysMatch: Record<string, never>;
      };
    };
    readonly result: FirefoxBiDiSessionNewResult;
  };
  'session.end': {
    readonly params: Record<string, never>;
    readonly result: Record<string, never>;
  };
  'browsingContext.create': {
    readonly params: {
      readonly type: 'tab';
      readonly background: true;
    };
    readonly result: FirefoxBiDiCreateContextResult;
  };
  'browsingContext.navigate': {
    readonly params: {
      readonly context: string;
      readonly url: string;
      readonly wait: 'none';
    };
    readonly result: FirefoxBiDiNavigateResult;
  };
  'browsingContext.close': {
    readonly params: {
      readonly context: string;
    };
    readonly result: Record<string, never>;
  };
  'script.evaluate': {
    readonly params: {
      readonly expression: string;
      readonly target: {
        readonly context: string;
      };
      readonly awaitPromise: true;
      readonly resultOwnership: 'none';
    };
    readonly result: FirefoxBiDiScriptResult;
  };
}

type FirefoxBiDiMethod = keyof FirefoxBiDiCommandContracts;

interface FirefoxBiDiSuccess {
  readonly id: number;
  readonly type: 'success';
  readonly result: unknown;
}

interface FirefoxBiDiFailure {
  readonly id: number;
  readonly type: 'error';
  readonly error: string;
  readonly message: string;
}

interface PendingCommand {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface FirefoxPrivilegedMemoryReporter {
  captureReport(appUrl: string): Promise<string>;
  close(): Promise<void>;
}

export interface FirefoxBiDiSocketFactory {
  create(url: string): WebSocket;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeBiDiMessage(value: unknown): FirefoxBiDiSuccess | FirefoxBiDiFailure | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(typeof value === 'string' ? value : String(value));
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !Number.isSafeInteger(parsed.id)) return null;
  if (parsed.type === 'success') {
    return { id: parsed.id as number, type: 'success', result: parsed.result };
  }
  if (
    parsed.type === 'error' &&
    typeof parsed.error === 'string' &&
    typeof parsed.message === 'string'
  ) {
    return {
      id: parsed.id as number,
      type: 'error',
      error: parsed.error,
      message: parsed.message,
    };
  }
  return null;
}

function decodeRecord<T extends Record<string, unknown>>(
  value: unknown,
  description: string,
): T {
  if (!isRecord(value)) {
    throw new TypeError('Firefox BiDi ' + description + ' must be an object.');
  }
  return value as T;
}

function decodeStringField(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError('Firefox BiDi field "' + field + '" must be a non-empty string.');
  }
  return value;
}

function decodeEvaluateValue<T extends string | boolean>(
  value: FirefoxBiDiScriptResult,
  expectedType: T extends string ? 'string' : 'boolean',
): T {
  if (value.type !== 'success' || value.result?.type !== expectedType) {
    const detail = value.exceptionDetails?.text ?? 'unexpected remote value type';
    throw new TypeError('Firefox BiDi script evaluation failed: ' + detail);
  }
  return value.result.value as T;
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
  private closed = false;

  private constructor(
    private readonly socket: WebSocket,
    private readonly commandTimeoutMs: number,
  ) {
    socket.addEventListener('message', this.onMessage);
    socket.addEventListener('close', this.onSocketClosed);
    socket.addEventListener('error', this.onSocketError);
  }

  static async connect(
    port: number,
    expectedBrowserVersion: string,
    options: {
      readonly timeoutMs?: number;
      readonly socketFactory?: FirefoxBiDiSocketFactory;
    } = {},
  ): Promise<FirefoxBiDiMemoryReporter> {
    if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
      throw new RangeError('Firefox Remote Agent port must be an integer in [1, 65535].');
    }
    const timeoutMs = options.timeoutMs ?? ISSUE_745_FIREFOX_BIDI_COMMAND_TIMEOUT_MS;
    const url = 'ws://127.0.0.1:' + port + '/session';
    const socket = (options.socketFactory ?? { create: endpoint => new WebSocket(endpoint) }).create(url);
    await FirefoxBiDiMemoryReporter.waitForOpen(socket, options.timeoutMs ?? ISSUE_745_FIREFOX_BIDI_OPEN_TIMEOUT_MS);
    const reporter = new FirefoxBiDiMemoryReporter(socket, timeoutMs);

    try {
      const session = await reporter.command('session.new', {
        capabilities: { alwaysMatch: {} },
      });
      const browserName = session.capabilities.browserName?.toLowerCase();
      const browserVersion = session.capabilities.browserVersion;
      if (browserName !== 'firefox' || browserVersion !== expectedBrowserVersion) {
        throw new Error(
          'Firefox BiDi endpoint identity mismatch: expected Firefox/' + expectedBrowserVersion +
          ', received ' + String(session.capabilities.browserName) + '/' + String(browserVersion) + '.',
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
      const timer = setTimeout(
        () => reject(new Error('Firefox WebDriver BiDi socket did not open within ' + timeoutMs + ' ms.')),
        timeoutMs,
      );
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Firefox WebDriver BiDi socket failed before opening.'));
      }, { once: true });
      socket.addEventListener('close', () => {
        clearTimeout(timer);
        reject(new Error('Firefox WebDriver BiDi socket closed before opening.'));
      }, { once: true });
    });
  }

  private readonly onMessage = (event: MessageEvent): void => {
    const response = decodeBiDiMessage(event.data);
    if (response === null) return;
    const pending = this.pending.get(response.id);
    if (pending === undefined) return;
    clearTimeout(pending.timer);
    this.pending.delete(response.id);

    if (response.type === 'success') {
      pending.resolve(response.result);
    } else {
      pending.reject(new Error('Firefox WebDriver BiDi ' + response.error + ': ' + response.message));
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

  private async command<Method extends FirefoxBiDiMethod>(
    method: Method,
    params: FirefoxBiDiCommandContracts[Method]['params'],
    timeoutMs = this.commandTimeoutMs,
  ): Promise<FirefoxBiDiCommandContracts[Method]['result']> {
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

    return await response as FirefoxBiDiCommandContracts[Method]['result'];
  }

  private async evaluateString(context: string, expression: string): Promise<string> {
    const response = await this.command('script.evaluate', {
      expression,
      target: { context },
      awaitPromise: true,
      resultOwnership: 'none',
    });
    return decodeEvaluateValue<string>(response, 'string');
  }

  private async evaluateBoolean(context: string, expression: string): Promise<boolean> {
    const response = await this.command('script.evaluate', {
      expression,
      target: { context },
      awaitPromise: true,
      resultOwnership: 'none',
    });
    return decodeEvaluateValue<boolean>(response, 'boolean');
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
      await delay(ISSUE_745_FIREFOX_BIDI_POLL_INTERVAL_MS);
    }
    throw new Error('Firefox about:memory did not satisfy "' + description + '" within ' + timeoutMs + ' ms.');
  }

  private async waitForReport(context: string, appOrigin: string): Promise<string> {
    const deadline = Date.now() + ISSUE_745_FIREFOX_BIDI_COLLECTION_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const reportText = await this.evaluateString(
        context,
        'document.body?.innerText ?? ""',
      );
      const hasReport = reportText.includes(appOrigin) &&
        reportText.includes('explicit') &&
        reportText.includes('window-objects');
      const isLiveMeasurement = await this.evaluateBoolean(
        context,
        'document.title.toLowerCase().includes("live measurement")',
      );
      if (hasReport && isLiveMeasurement) return reportText;
      await delay(ISSUE_745_FIREFOX_BIDI_POLL_INTERVAL_MS);
    }
    throw new Error(
      'Firefox about:memory did not produce the live explicit/window-objects report containing ' +
      appOrigin + ' within ' + ISSUE_745_FIREFOX_BIDI_COLLECTION_TIMEOUT_MS + ' ms.',
    );
  }

  async captureReport(appUrl: string): Promise<string> {
    const appOrigin = new URL(appUrl).origin;
    const { context: reportContext } = await this.command('browsingContext.create', {
      type: 'tab',
      background: true,
    });

    try {
      await this.command('browsingContext.navigate', {
        context: reportContext,
        url: 'about:memory',
        wait: 'none',
      });
      await this.waitForBoolean(
        reportContext,
        '(() => { const element = document.querySelector("#measureButton"); return !!element && element.getBoundingClientRect().width > 0; })()',
        ISSUE_745_FIREFOX_BIDI_READY_TIMEOUT_MS,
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
        'document.body?.innerText.includes("Memory minimization completed") ?? false',
        ISSUE_745_FIREFOX_BIDI_COLLECTION_TIMEOUT_MS,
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
        ISSUE_745_FIREFOX_BIDI_COMMAND_TIMEOUT_MS,
      );
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      if (this.socket.readyState === WebSocket.OPEN) {
        const id = this.nextCommandId++;
        const sessionEnd = new Promise<void>(resolve => {
          const timer = setTimeout(resolve, this.commandTimeoutMs);
          const onMessage = (event: MessageEvent): void => {
            const response = decodeBiDiMessage(event.data);
            if (response?.id !== id) return;
            clearTimeout(timer);
            this.socket.removeEventListener('message', onMessage);
            resolve();
          };
          this.socket.addEventListener('message', onMessage);
        });
        this.socket.send(JSON.stringify({ id, method: 'session.end', params: {} }));
        await sessionEnd;
      }
    } finally {
      this.rejectPending(new Error('Firefox WebDriver BiDi reporter was closed.'));
      this.socket.close();
    }
  }
}

export function connectFirefoxPrivilegedMemoryReporter(
  port: number,
  expectedBrowserVersion: string,
  options: {
    readonly timeoutMs?: number;
    readonly socketFactory?: FirefoxBiDiSocketFactory;
  } = {},
): Promise<FirefoxPrivilegedMemoryReporter> {
  return FirefoxBiDiMemoryReporter.connect(port, expectedBrowserVersion, options);
}
