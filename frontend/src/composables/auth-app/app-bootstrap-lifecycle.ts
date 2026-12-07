/**
 * src/composables/auth-app/app-bootstrap-lifecycle.ts
 *
 * Owns the asynchronous cold-start sequence and its non-Vue resources.
 * The lifecycle state makes connection ownership and terminal disposal
 * mutually exclusive; continuations may publish only while their phase
 * remains live.
 *
 * License: Public Domain (The Unlicense)
 */
import type { SyncServiceConnection } from '../../services/sync-service';
import type { AutoSaveHandle } from '../useAutoSaveAnalyses';

type ConnectionRelease =
  | { readonly kind: 'none' }
  | { readonly kind: 'owned'; readonly connection: SyncServiceConnection };

type AppBootstrapState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'authenticating' }
  | { readonly kind: 'authentication-failed'; readonly cause: unknown }
  | { readonly kind: 'connection-failed'; readonly cause: unknown }
  | { readonly kind: 'loading-tags'; readonly connection: SyncServiceConnection }
  | { readonly kind: 'ready'; readonly connection: SyncServiceConnection }
  | {
      readonly kind: 'tag-publication-failed';
      readonly connection: SyncServiceConnection;
      readonly cause: unknown;
    }
  | {
      readonly kind: 'tag-load-failed';
      readonly connection: SyncServiceConnection;
      readonly cause: unknown;
    }
  | { readonly kind: 'disposed' };

export interface AppBootstrapLifecycle {
  /** Run the auth → sync connection → tag dictionary startup sequence once. */
  start(): Promise<void>;
  /** Release every resource owned by this bootstrap, at most once. */
  dispose(): void;
}

export interface AppBootstrapLifecyclePorts {
  readonly authenticate: () => Promise<void>;
  readonly connectSync: () => SyncServiceConnection;
  /** Returns domain tag names; wire decoding remains in BackendService. */
  readonly loadTagNames: () => Promise<readonly string[]>;
  readonly publishTagNames: (names: readonly string[]) => void;
  readonly reportTagLoadFailure: (cause: unknown) => void;
  readonly autoSave: AutoSaveHandle;
}

/**
 * Construct the cold-start owner. The tag request has no cancellation
 * surface in BackendService, so disposal is logical: a late success or
 * failure is ignored and cannot publish into the unmounted application.
 */
export function createAppBootstrapLifecycle(
  ports: AppBootstrapLifecyclePorts,
): AppBootstrapLifecycle {
  let state: AppBootstrapState = { kind: 'idle' };

  // Read through a function boundary after external calls/awaits. A host
  // callback may dispose this owner while a Promise is pending; a direct
  // read of the narrowed local variable would hide that mutation from TS.
  function readState(): AppBootstrapState {
    return state;
  }

  async function start(): Promise<void> {
    if (state.kind === 'disposed') return;
    if (state.kind !== 'idle') {
      throw new Error(`[app-bootstrap] Cannot start from phase "${state.kind}".`);
    }

    state = { kind: 'authenticating' };
    try {
      await ports.authenticate();
    } catch (cause) {
      if (readState().kind === 'disposed') return;
      state = { kind: 'authentication-failed', cause };
      throw cause;
    }

    if (readState().kind === 'disposed') return;

    let connection: SyncServiceConnection;
    try {
      connection = ports.connectSync();
    } catch (cause) {
      if (readState().kind === 'disposed') return;
      state = { kind: 'connection-failed', cause };
      throw cause;
    }

    // connectSync is synchronous but may synchronously trigger application
    // teardown through one of its observers. Do not acquire a connection
    // after that teardown without immediately releasing it.
    if (readState().kind === 'disposed') {
      connection.dispose();
      return;
    }
    state = { kind: 'loading-tags', connection };

    let names: readonly string[];
    try {
      names = await ports.loadTagNames();
    } catch (cause) {
      const afterTagFailure = readState();
      if (afterTagFailure.kind === 'disposed') return;
      if (afterTagFailure.kind !== 'loading-tags' || afterTagFailure.connection !== connection) {
        throw new Error('[app-bootstrap] Tag-load failure arrived outside its owning phase.');
      }
      state = { kind: 'tag-load-failed', connection, cause };
      ports.reportTagLoadFailure(cause);
      return;
    }

    const afterTagLoad = readState();
    if (afterTagLoad.kind === 'disposed') return;
    if (afterTagLoad.kind !== 'loading-tags' || afterTagLoad.connection !== connection) {
      throw new Error('[app-bootstrap] Tag-load result arrived outside its owning phase.');
    }

    // Publication is deliberately outside the fetch catch: a store-write
    // failure is not misclassified as a recoverable tag-network failure.
    try {
      ports.publishTagNames(names);
    } catch (cause) {
      if (readState().kind !== 'disposed') {
        state = { kind: 'tag-publication-failed', connection, cause };
      }
      throw cause;
    }
    const afterTagPublication = readState();
    if (afterTagPublication.kind === 'disposed') return;
    if (afterTagPublication.kind !== 'loading-tags' || afterTagPublication.connection !== connection) {
      throw new Error('[app-bootstrap] Tag publication completed outside its owning phase.');
    }
    state = { kind: 'ready', connection };
  }

  function dispose(): void {
    if (state.kind === 'disposed') return;

    const previous = state;
    state = { kind: 'disposed' };

    let connectionRelease: ConnectionRelease;
    switch (previous.kind) {
      case 'loading-tags':
      case 'ready':
      case 'tag-load-failed':
      case 'tag-publication-failed':
        connectionRelease = { kind: 'owned', connection: previous.connection };
        break;
      case 'idle':
      case 'authenticating':
      case 'authentication-failed':
      case 'connection-failed':
        connectionRelease = { kind: 'none' };
        break;
    }

    try {
      ports.autoSave.stop();
    } finally {
      if (connectionRelease.kind === 'owned') {
        connectionRelease.connection.dispose();
      }
    }
  }

  return { start, dispose };
}
