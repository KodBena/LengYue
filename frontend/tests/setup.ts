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
  // Production code uses `window.setTimeout` / `window.setInterval`
  // which work identically to bare `setTimeout` in node. Aliasing
  // `window` to `globalThis` makes those calls resolve against
  // node's globals without patching production code for a test
  // environment concern.
  (globalThis as { window?: unknown }).window = globalThis;
}

if (typeof globalThis.localStorage === 'undefined') {
  const _store: Record<string, string> = {};
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => _store[k] ?? null,
    setItem: (k: string, v: string) => { _store[k] = v; },
    removeItem: (k: string) => { delete _store[k]; },
    clear: () => { for (const k of Object.keys(_store)) delete _store[k]; },
    get length() { return Object.keys(_store).length; },
    key: (i: number) => Object.keys(_store)[i] ?? null,
  };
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
