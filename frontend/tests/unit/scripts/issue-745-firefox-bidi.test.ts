// @vitest-environment node
/**
 * tests/unit/scripts/issue-745-firefox-bidi.test.ts
 *
 * Contract tests for the opt-in Firefox WebDriver BiDi memory-report channel.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  acquireFirefoxRemoteAgentPort,
  connectFirefoxPrivilegedMemoryReporter,
  createFirefoxRemoteAgentArguments,
  createFirefoxRemoteAgentEnvironment,
  type FirefoxBiDiSocketFactory,
} from '../../../scripts/issue-745-firefox-bidi';

interface BiDiCommand {
  readonly id: number;
  readonly method: string;
  readonly params: Record<string, unknown>;
}

class FakeBiDiSocket extends EventTarget {
  readyState = WebSocket.OPEN;
  readonly commands: BiDiCommand[] = [];
  private readonly browserVersion: string;
  private readonly suppressMethods: readonly string[];
  private readonly reportText =
    'explicit\nwindow-objects\nhttp://localhost:5173\njs-compartment\n';

  constructor(
    browserVersion = '162.0.1',
    suppressMethods: readonly string[] = [],
  ) {
    super();
    this.browserVersion = browserVersion;
    this.suppressMethods = suppressMethods;
    queueMicrotask(() => this.dispatchEvent(new Event('open')));
  }

  send(serialized: string): void {
    const command: unknown = JSON.parse(serialized);
    if (
      !isRecord(command) ||
      typeof command.id !== 'number' ||
      typeof command.method !== 'string' ||
      !isRecord(command.params)
    ) {
      throw new TypeError('Fake BiDi socket received a malformed command.');
    }
    const typed: BiDiCommand = {
      id: command.id,
      method: command.method,
      params: command.params,
    };
    this.commands.push(typed);
    if (this.suppressMethods.includes(typed.method)) return;

    const result = this.resultFor(typed);
    queueMicrotask(() => {
      this.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({ id: typed.id, type: 'success', result }),
      }));
    });
  }

  close(): void {
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new Event('close'));
  }

  private resultFor(command: BiDiCommand): unknown {
    switch (command.method) {
      case 'session.new':
        return {
          sessionId: 'session-745',
          capabilities: {
            browserName: 'firefox',
            browserVersion: this.browserVersion,
          },
        };
      case 'browsingContext.create':
        return { context: 'privileged-memory-tab' };
      case 'browsingContext.navigate':
        return { navigation: 'navigation-745', url: 'about:memory' };
      case 'browsingContext.close':
      case 'session.end':
        return {};
      case 'script.evaluate': {
        const expression = command.params.expression;
        if (typeof expression !== 'string') {
          throw new TypeError('Fake BiDi script.evaluate command has no expression.');
        }
        if (expression.includes('document.body?.innerText ?? ""')) {
          return { type: 'success', result: { type: 'string', value: this.reportText } };
        }
        if (
          expression.includes('document.querySelector("#measureButton")') ||
          expression.includes('candidate.textContent') ||
          expression.includes('Memory minimization completed') ||
          expression.includes('document.title.toLowerCase()')
        ) {
          return { type: 'success', result: { type: 'boolean', value: true } };
        }
        throw new Error('Unexpected fake BiDi expression: ' + expression);
      }
      default:
        throw new Error('Unexpected fake BiDi method: ' + command.method);
    }
  }
}

function fakeSocketFactory(socket: FakeBiDiSocket): FirefoxBiDiSocketFactory {
  return { create: () => socket as unknown as WebSocket };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const shortTimeouts = {
  socketOpenMs: 100,
  commandMs: 100,
  reportReadyMs: 100,
  memoryMinimizeMs: 100,
  reportMeasureMs: 100,
  pollIntervalMs: 1,
} as const;

describe('Firefox Remote Agent environment boundary', () => {
  it('removes inherited system access from standard runs', () => {
    const environment = createFirefoxRemoteAgentEnvironment(
      { PATH: '/usr/bin', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      { kind: 'standard' },
    );
    expect(environment.PATH).toBe('/usr/bin');
    expect(environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBeUndefined();
  });

  it('enables system access only for the memory-report mode', () => {
    const environment = createFirefoxRemoteAgentEnvironment(
      { PATH: '/usr/bin', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '0' },
      { kind: 'issue-745-memory-report', port: 45_321 },
    );
    expect(environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBe('1');
  });

  it('derives the Remote Agent argument only from its typed privileged mode', () => {
    expect(createFirefoxRemoteAgentArguments({ kind: 'standard' })).toEqual([]);
    expect(createFirefoxRemoteAgentArguments({
      kind: 'issue-745-memory-report',
      port: 45_321,
    })).toEqual(['--remote-debugging-port=45321']);
  });

  it.each([0, -1, 65_536, 1.5])('refuses an invalid Remote Agent port: %s', port => {
    expect(() => createFirefoxRemoteAgentArguments({
      kind: 'issue-745-memory-report',
      port,
    })).toThrow('integer in [1, 65535]');
  });

  it('reserves an ephemeral loopback port', async () => {
    const port = await acquireFirefoxRemoteAgentPort();
    expect(Number.isSafeInteger(port)).toBe(true);
    expect(port).toBeGreaterThan(0);
    expect(port).toBeLessThanOrEqual(65_535);
  });
});

describe('Firefox privileged memory reporter', () => {
  it('opens about:memory through BiDi and closes only its own report tab', async () => {
    const socket = new FakeBiDiSocket();
    const reporter = await connectFirefoxPrivilegedMemoryReporter(
      45_321,
      '162.0.1',
      { timeouts: shortTimeouts, socketFactory: fakeSocketFactory(socket) },
    );

    const report = await reporter.captureReport('http://localhost:5173/');
    expect(report).toContain('http://localhost:5173');
    expect(report).toContain('explicit');
    expect(report).toContain('window-objects');

    expect(socket.commands.map(command => command.method)).toEqual([
      'session.new',
      'browsingContext.create',
      'browsingContext.navigate',
      'script.evaluate',
      'script.evaluate',
      'script.evaluate',
      'script.evaluate',
      'script.evaluate',
      'script.evaluate',
      'browsingContext.close',
    ]);

    await reporter.close();
    expect(socket.commands.at(-1)?.method).toBe('session.end');
    expect(socket.readyState).toBe(WebSocket.CLOSED);
  });

  it('refuses a BiDi endpoint that identifies a different Firefox version', async () => {
    const socket = new FakeBiDiSocket('161.0.0');
    await expect(connectFirefoxPrivilegedMemoryReporter(
      45_322,
      '162.0.1',
      { timeouts: shortTimeouts, socketFactory: fakeSocketFactory(socket) },
    )).rejects.toThrow('endpoint identity mismatch');
    expect(socket.readyState).toBe(WebSocket.CLOSED);
  });

  it('bounds a non-responsive BiDi command', async () => {
    const socket = new FakeBiDiSocket('162.0.1', ['browsingContext.create']);
    const reporter = await connectFirefoxPrivilegedMemoryReporter(
      45_323,
      '162.0.1',
      {
        timeouts: { ...shortTimeouts, commandMs: 10 },
        socketFactory: fakeSocketFactory(socket),
      },
    );
    await expect(reporter.captureReport('http://localhost:5173/'))
      .rejects.toThrow('browsingContext.create" timed out after 10 ms');
    await reporter.close();
    expect(socket.readyState).toBe(WebSocket.CLOSED);
  });
});
