/**
 * tests/integration/app-bootstrap-lifecycle.test.ts
 *
 * Proves the auth → SyncService connection → tag dictionary startup
 * order and the bootstrap owner's cancellation/disposal contract.
 * The lifecycle owner is pure orchestration; its typed ports are the
 * real service/composable boundaries supplied by useAppBootstrap.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createAppBootstrapLifecycle,
  type AppBootstrapLifecycle,
  type AppBootstrapLifecyclePorts,
} from '../../src/composables/auth-app/app-bootstrap-lifecycle';
import type { SyncServiceConnection } from '../../src/services/sync-service';
import type { AutoSaveHandle } from '../../src/composables/useAutoSaveAnalyses';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (cause: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function resources(): {
  readonly connection: SyncServiceConnection;
  readonly autoSave: AutoSaveHandle;
} {
  return {
    connection: { dispose: vi.fn() },
    autoSave: { stop: vi.fn() },
  };
}

function ports(
  connection: SyncServiceConnection,
  autoSave: AutoSaveHandle,
  overrides: Partial<AppBootstrapLifecyclePorts> = {},
): AppBootstrapLifecyclePorts {
  const defaults: AppBootstrapLifecyclePorts = {
    authenticate: vi.fn(async () => {}),
    connectSync: vi.fn(() => connection),
    loadTagNames: vi.fn(async (): Promise<readonly string[]> => []),
    publishTagNames: vi.fn((_names: readonly string[]) => {}),
    reportTagLoadFailure: vi.fn((_cause: unknown) => {}),
    autoSave,
  };
  return {
    authenticate: overrides.authenticate ?? defaults.authenticate,
    connectSync: overrides.connectSync ?? defaults.connectSync,
    loadTagNames: overrides.loadTagNames ?? defaults.loadTagNames,
    publishTagNames: overrides.publishTagNames ?? defaults.publishTagNames,
    reportTagLoadFailure: overrides.reportTagLoadFailure ?? defaults.reportTagLoadFailure,
    autoSave,
  };
}

describe('App bootstrap lifecycle', () => {
  it('authenticates before connecting, then loads and publishes domain tag names', async () => {
    const { connection, autoSave } = resources();
    const events: string[] = [];
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      authenticate: vi.fn(async () => { events.push('authenticate'); }),
      connectSync: vi.fn(() => {
        events.push('connect');
        return connection;
      }),
      loadTagNames: vi.fn(async () => {
        events.push('load-tags');
        return ['life-and-death', 'tesuji'];
      }),
      publishTagNames: vi.fn((names) => {
        events.push(`publish:${names.join(',')}`);
      }),
    }));

    await lifecycle.start();

    expect(events).toEqual([
      'authenticate',
      'connect',
      'load-tags',
      'publish:life-and-death,tesuji',
    ]);

    lifecycle.dispose();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
  });

  it('keeps tag-fetch failure non-blocking but reports it and retains the connection until disposal', async () => {
    const { connection, autoSave } = resources();
    const failure = new Error('tag endpoint unavailable');
    const reportTagLoadFailure = vi.fn();
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      loadTagNames: vi.fn().mockRejectedValue(failure),
      reportTagLoadFailure,
    }));

    await expect(lifecycle.start()).resolves.toBeUndefined();

    expect(reportTagLoadFailure).toHaveBeenCalledTimes(1);
    expect(reportTagLoadFailure).toHaveBeenCalledWith(failure);
    expect(connection.dispose).not.toHaveBeenCalled();

    lifecycle.dispose();

    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
  });

  it('propagates authentication failure without connecting or fetching tags', async () => {
    const { connection, autoSave } = resources();
    const failure = new Error('authentication failed');
    const connectSync = vi.fn(() => connection);
    const loadTagNames = vi.fn(async () => []);
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      authenticate: vi.fn().mockRejectedValue(failure),
      connectSync,
      loadTagNames,
    }));

    await expect(lifecycle.start()).rejects.toBe(failure);
    expect(connectSync).not.toHaveBeenCalled();
    expect(loadTagNames).not.toHaveBeenCalled();

    lifecycle.dispose();
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
    expect(connection.dispose).not.toHaveBeenCalled();
  });

  it('propagates sync-connection failure without fetching tags', async () => {
    const { connection, autoSave } = resources();
    const failure = new Error('sync connection failed');
    const loadTagNames = vi.fn(async () => []);
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      connectSync: vi.fn(() => { throw failure; }),
      loadTagNames,
    }));

    await expect(lifecycle.start()).rejects.toBe(failure);
    expect(loadTagNames).not.toHaveBeenCalled();

    lifecycle.dispose();
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
    expect(connection.dispose).not.toHaveBeenCalled();
  });

  it('does not connect when disposed while authentication is pending', async () => {
    const { connection, autoSave } = resources();
    const authentication = deferred<void>();
    const connectSync = vi.fn(() => connection);
    const loadTagNames = vi.fn(async () => []);
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      authenticate: () => authentication.promise,
      connectSync,
      loadTagNames,
    }));

    const starting = lifecycle.start();
    expect(connectSync).not.toHaveBeenCalled();

    lifecycle.dispose();
    lifecycle.dispose();
    authentication.resolve();

    await expect(starting).resolves.toBeUndefined();

    expect(connectSync).not.toHaveBeenCalled();
    expect(loadTagNames).not.toHaveBeenCalled();
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
    expect(connection.dispose).not.toHaveBeenCalled();
  });

  it('disposes the connection and ignores a late tag response after unmount', async () => {
    const { connection, autoSave } = resources();
    const tagRequest = deferred<readonly string[]>();
    const publishTagNames = vi.fn();
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      loadTagNames: () => tagRequest.promise,
      publishTagNames,
    }));

    const starting = lifecycle.start();
    await Promise.resolve();
    expect(connection.dispose).not.toHaveBeenCalled();

    lifecycle.dispose();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);

    tagRequest.resolve(['late-tag']);
    await expect(starting).resolves.toBeUndefined();

    expect(publishTagNames).not.toHaveBeenCalled();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
  });

  it('does not report a tag-fetch rejection that arrives after unmount', async () => {
    const { connection, autoSave } = resources();
    const tagRequest = deferred<readonly string[]>();
    const reportTagLoadFailure = vi.fn();
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      loadTagNames: () => tagRequest.promise,
      reportTagLoadFailure,
    }));

    const starting = lifecycle.start();
    await Promise.resolve();
    lifecycle.dispose();
    tagRequest.reject(new Error('late network failure'));

    await expect(starting).resolves.toBeUndefined();

    expect(reportTagLoadFailure).not.toHaveBeenCalled();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
  });

  it('does not misclassify a tag-publication failure as a tag-fetch failure', async () => {
    const { connection, autoSave } = resources();
    const publicationFailure = new Error('store publication failed');
    const reportTagLoadFailure = vi.fn();
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      loadTagNames: vi.fn(async () => ['valid-tag']),
      publishTagNames: vi.fn(() => { throw publicationFailure; }),
      reportTagLoadFailure,
    }));

    await expect(lifecycle.start()).rejects.toBe(publicationFailure);

    expect(reportTagLoadFailure).not.toHaveBeenCalled();
    lifecycle.dispose();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
  });

  it('releases a connection returned by a re-entrant connect after disposal', async () => {
    const { connection, autoSave } = resources();
    const loadTagNames = vi.fn(async () => []);
    let lifecycle: AppBootstrapLifecycle;
    lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      connectSync: vi.fn(() => {
        lifecycle.dispose();
        return connection;
      }),
      loadTagNames,
    }));

    await lifecycle.start();

    expect(loadTagNames).not.toHaveBeenCalled();
    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
  });

  it('does not resurrect the ready phase when tag publication disposes the App', async () => {
    const { connection, autoSave } = resources();
    let lifecycle: AppBootstrapLifecycle;
    lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      publishTagNames: vi.fn(() => lifecycle.dispose()),
    }));

    await lifecycle.start();
    lifecycle.dispose();

    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
  });

  it('does not reject when publication re-entrantly disposes the App before throwing', async () => {
    const { connection, autoSave } = resources();
    const publicationFailure = new Error('publication interrupted by unmount');
    let lifecycle: AppBootstrapLifecycle;
    lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      publishTagNames: vi.fn(() => {
        lifecycle.dispose();
        throw publicationFailure;
      }),
    }));

    await expect(lifecycle.start()).resolves.toBeUndefined();

    expect(connection.dispose).toHaveBeenCalledTimes(1);
    expect(autoSave.stop).toHaveBeenCalledTimes(1);
  });

  it('refuses a second start while already active', async () => {
    const { connection, autoSave } = resources();
    const tagRequest = deferred<readonly string[]>();
    const lifecycle = createAppBootstrapLifecycle(ports(connection, autoSave, {
      loadTagNames: () => tagRequest.promise,
    }));

    const starting = lifecycle.start();
    await Promise.resolve();

    await expect(lifecycle.start()).rejects.toThrow('Cannot start from phase "loading-tags".');

    lifecycle.dispose();
    tagRequest.resolve([]);
    await starting;
  });
});
