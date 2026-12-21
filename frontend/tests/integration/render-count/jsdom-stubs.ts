import { afterAll, beforeAll } from 'vitest';

/**
 * tests/integration/render-count/jsdom-stubs.ts
 *
 * Environment capabilities for render-count and full-App integration
 * subjects that mount under jsdom: theme CSS custom properties, a no-op
 * `ResizeObserver`, scroll support, and narrow CodeMirror Range geometry.
 * Kept in one place so each owning suite uses an explicit install/remove
 * boundary rather than a global setup mutation.
 *
 * jsdom does not load `src/assets/css/theme.css`, so `themeColor(…)`
 * (which reads CSS custom properties off `document.documentElement` and
 * throws loudly per ADR-0002 when one is empty) fails inside any
 * component render that resolves a chrome anchor. The render-count
 * harness needs the render to *run* (that is the quantity under test),
 * so the colours must resolve to a non-empty value.
 *
 * This stub sets the custom properties the mounted subjects read as
 * inline properties on the document root (jsdom's `getComputedStyle`
 * surfaces inline custom properties). Most values are non-empty test
 * placeholders; player-role colors mirror the default theme.css values
 * because chart adapters consume them as actual color strings. These
 * suites assert component behavior, not browser CSS cascade or layout.
 *
 * License: Public Domain (The Unlicense)
 */

/**
 * Chrome anchors read by suites using this jsdom host fixture (extend as
 * needed).
 * Rows 1478/1479/1481/1497 retired `--text-1`/`--text-2` as text-
 * emphasis tiers (theme.css's "Text tier retirement" docstring) —
 * `--text-1` had no direct successor (its former consumers now read
 * `--text-0`, the sole readable-text tier) and its entry here is
 * simply dropped; `--text-2`'s entry becomes `--text-disabled` (the
 * minted disabled/inactive-control tone), matching what the current
 * render-count subjects (BoardTab.vue, TreeWidget.vue,
 * ToolbarEngineMetrics.vue) actually reference post-migration.
 */
const STUBBED_VARS: Record<string, string> = {
  '--border-2': '#666666',
  '--border-3': '#888888',
  '--accent-primary': '#4aaef0',
  // theme.css role aliases (CSS is intentionally disabled in Vitest).
  '--player-black': '#4aaef0',
  '--player-white': '#f04a4a',
  '--surface-0': '#101010',
  '--surface-1': '#181818',
  '--surface-3': '#303030',
  '--text-0': '#ffffff',
  '--text-disabled': '#a0a0a0',
};

/**
 * jsdom ships no `ResizeObserver`. The imperative-escape composables the
 * green arc introduced (`useViewportFollow`, the canvas RO-cached-dims
 * shape) construct one in `onMounted`, so a render-count mount throws
 * without it. This no-op stand-in lets the component mount; render-count
 * tests do not depend on observer callbacks firing (they drive nav /
 * structure changes explicitly), so a no-op is sufficient and keeps the
 * harness from depending on layout that jsdom cannot produce anyway.
 */
class NoopResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let previousResizeObserverDescriptor: PropertyDescriptor | undefined;
let resizeObserverStubInstalled = false;
let previousScrollToDescriptor: PropertyDescriptor | undefined;
let scrollToStubInstalled = false;

export function installRenderEnvStubs(): void {
  for (const [name, value] of Object.entries(STUBBED_VARS)) {
    document.documentElement.style.setProperty(name, value);
  }
  if (typeof (globalThis as { ResizeObserver?: unknown }).ResizeObserver === 'undefined') {
    previousResizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = NoopResizeObserver;
    resizeObserverStubInstalled = true;
  }
  // jsdom implements no `Element.prototype.scrollTo`. The viewport-follow
  // watcher (an imperative-escape composable) calls it on the cursor
  // change a navigation produces; without it the watcher rejects. The
  // render-count assertion is on render frequency, not scroll behaviour,
  // so a no-op is sufficient.
  if (typeof Element.prototype.scrollTo !== 'function') {
    previousScrollToDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');
    Element.prototype.scrollTo = function scrollTo(): void {
      /* no-op jsdom shim */
    };
    scrollToStubInstalled = true;
  }
}

export function removeRenderEnvStubs(): void {
  for (const name of Object.keys(STUBBED_VARS)) {
    document.documentElement.style.removeProperty(name);
  }

  if (resizeObserverStubInstalled) {
    if (previousResizeObserverDescriptor === undefined) {
      if (!Reflect.deleteProperty(globalThis, 'ResizeObserver')) {
        throw new Error('Could not restore the absent ResizeObserver global');
      }
    } else {
      Object.defineProperty(globalThis, 'ResizeObserver', previousResizeObserverDescriptor);
    }
    previousResizeObserverDescriptor = undefined;
    resizeObserverStubInstalled = false;
  }

  if (scrollToStubInstalled) {
    if (previousScrollToDescriptor === undefined) {
      if (!Reflect.deleteProperty(Element.prototype, 'scrollTo')) {
        throw new Error('Could not restore the absent Element.prototype.scrollTo');
      }
    } else {
      Object.defineProperty(Element.prototype, 'scrollTo', previousScrollToDescriptor);
    }
    previousScrollToDescriptor = undefined;
    scrollToStubInstalled = false;
  }
}


/**
 * CodeMirror caches a module-level `scratchRange` in its DOM adapter.
 * Patching Document.createRange() is insufficient once that object has
 * already been created by an earlier editor/test in the same Vitest worker.
 *
 * The capability belongs to the owning jsdom Window's Range prototype:
 * patching it repairs both the cached instance and every later Range from
 * this document. Zero/empty geometry is intentional; jsdom does not model
 * layout. The adapter is installed only by suites that mount CodeMirror.
 */
export function installCodeMirrorJSDOMRangeGeometry(): () => void {
  const rangeConstructor = document.defaultView?.Range;
  if (rangeConstructor === undefined) {
    throw new Error('Cannot install CodeMirror geometry: document has no owning Window.Range constructor.');
  }

  const prototype = rangeConstructor.prototype;
  const clientRectsDescriptor = Object.getOwnPropertyDescriptor(prototype, 'getClientRects');
  const boundingRectDescriptor = Object.getOwnPropertyDescriptor(prototype, 'getBoundingClientRect');

  const emptyClientRects = (): DOMRectList => {
    const rects: DOMRect[] = [];
    return Object.assign(rects, {
      item: (index: number): DOMRect | null => rects[index] ?? null,
    }) as DOMRectList;
  };

  let restored = false;
  const restore = (): void => {
    if (restored) return;
    restored = true;

    if (clientRectsDescriptor === undefined) {
      if (!Reflect.deleteProperty(prototype, 'getClientRects')) {
        throw new Error('Could not restore the absent Window.Range.prototype.getClientRects method.');
      }
    } else {
      Object.defineProperty(prototype, 'getClientRects', clientRectsDescriptor);
    }

    if (boundingRectDescriptor === undefined) {
      if (!Reflect.deleteProperty(prototype, 'getBoundingClientRect')) {
        throw new Error('Could not restore the absent Window.Range.prototype.getBoundingClientRect method.');
      }
    } else {
      Object.defineProperty(prototype, 'getBoundingClientRect', boundingRectDescriptor);
    }
  };

  try {
    Object.defineProperties(prototype, {
      getClientRects: {
        configurable: true,
        enumerable: false,
        writable: true,
        value: emptyClientRects,
      },
      getBoundingClientRect: {
        configurable: true,
        enumerable: false,
        writable: true,
        value: (): DOMRect => new DOMRect(0, 0, 0, 0),
      },
    });

    // Probe a fresh instance, and verify an instance cached before adapter
    // installation also sees the same prototype capability.
    const freshRange = document.createRange();
    const cachedRangeProbe = document.createRange();
    if (
      typeof freshRange.getClientRects !== 'function' ||
      typeof freshRange.getBoundingClientRect !== 'function' ||
      freshRange.getClientRects().length !== 0 ||
      freshRange.getBoundingClientRect().width !== 0 ||
      cachedRangeProbe.getClientRects().length !== 0
    ) {
      throw new Error('CodeMirror Range geometry adapter failed its host-capability contract.');
    }
  } catch (error) {
    restore();
    throw error;
  }

  return restore;
}


/**
 * Register the suite-scoped CodeMirror geometry capability and own its
 * teardown. The two-frame drain is a CodeMirror/jsdom lifecycle heuristic;
 * keeping it here prevents editor suites from silently diverging.
 *
 * The owning suite must unmount its editor wrappers before afterAll. The
 * helper then drains already-queued measurements before restoring Range.
 */
export function installCodeMirrorJSDOMRangeGeometryForSuite(): void {
  let restore: (() => void) | undefined;

  beforeAll(() => {
    restore = installCodeMirrorJSDOMRangeGeometry();
  });

  afterAll(async () => {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    restore?.();
    restore = undefined;
  });
}
