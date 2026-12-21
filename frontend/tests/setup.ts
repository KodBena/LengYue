/**
 * tests/setup.ts
 *
 * Minimal compatibility setup shared by the Node unit and E2E projects.
 * These projects do not create a browser DOM. A few production modules in
 * their import paths use window timers, localStorage, or animation-frame
 * scheduling, so this file supplies only those narrow host aliases when
 * Node lacks them. The jsdom integration project and jsdom-marked unit tests
 * already provide these APIs; the guards below are no-ops there.
 *
 * License: Public Domain (The Unlicense)
 */

if (typeof globalThis.window === 'undefined') {
  // Node's experimental global localStorage accessor emits an
  // ExperimentalWarning when read without --localstorage-file. These
  // tests require an ephemeral per-worker store, not Node persistence,
  // so install the intended host capability without evaluating the getter.
  (globalThis as { window?: unknown }).window = globalThis;

  const _store = new Map<string, string>();
  const storage: Storage = {
    getItem: (key) => _store.get(key) ?? null,
    setItem: (key, value) => { _store.set(key, value); },
    removeItem: (key) => { _store.delete(key); },
    clear: () => { _store.clear(); },
    get length() { return _store.size; },
    key: (index) => [..._store.keys()][index] ?? null,
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: storage,
  });
}

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  // Production code uses rAF to coalesce ledger version-ref bumps
  // and to drive activity-decay / scoped-scroll animations. Under
  // node-env there's no display refresh to align to; setTimeout(0)
  // preserves the "defer to next tick" semantic that the production
  // code relies on, which is what the analysis-ledger flush actually
  // needs (the visual cadence is a no-op when there's no display).
  (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (
    cb: (ts: number) => void,
  ): number => setTimeout(() => cb(Date.now()), 0) as unknown as number;
  (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = (
    id: number,
  ): void => clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
}

export {};
