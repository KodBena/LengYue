/**
 * tests/integration/render-count/jsdom-stubs.ts
 *
 * Environment stubs the render-count subjects need to mount under jsdom:
 * theme CSS custom properties, and a no-op `ResizeObserver`. Kept in one
 * place so each render-count test calls a single install/remove pair.
 *
 * jsdom does not load `src/assets/css/theme.css`, so `themeColor(…)`
 * (which reads CSS custom properties off `document.documentElement` and
 * throws loudly per ADR-0002 when one is empty) fails inside any
 * component render that resolves a chrome anchor. The render-count
 * harness needs the render to *run* (that is the quantity under test),
 * so the colours must resolve to a non-empty value.
 *
 * This stub sets the custom properties the render-count subjects read,
 * as inline properties on the document root (jsdom's `getComputedStyle`
 * surfaces inline custom properties). Values are arbitrary non-empty
 * placeholders — render-count tests assert on render *frequency*, not on
 * resolved colour, so the exact value is immaterial; only non-emptiness
 * matters.
 *
 * License: Public Domain (The Unlicense)
 */

/**
 * Chrome anchors read by the render-count subjects (extend as needed).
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
 * CodeMirror reads geometry from the Range returned by the owning
 * Document.createRange() call. jsdom has no layout engine and does not
 * supply the Range geometry methods CodeMirror expects.
 *
 * Adapt the factory rather than guessing which ambient Range constructor
 * owns the returned instances: every Range handed to CodeMirror receives
 * the narrow "no rendered rectangles" capability. This is not a layout
 * simulator; it reports empty/zero geometry only. Install in editor-mounting
 * suites and restore the exact Document.createRange descriptor afterwards.
 */
export function installCodeMirrorJSDOMRangeGeometry(): () => void {
  const createRangeDescriptor = Object.getOwnPropertyDescriptor(document, 'createRange');
  const createRange = document.createRange.bind(document);
  let restored = false;

  const restore = (): void => {
    if (restored) return;
    restored = true;

    if (createRangeDescriptor === undefined) {
      if (!Reflect.deleteProperty(document, 'createRange')) {
        throw new Error('Could not restore the inherited Document.createRange method.');
      }
    } else {
      Object.defineProperty(document, 'createRange', createRangeDescriptor);
    }
  };

  const getClientRects = (): DOMRectList => {
    const rects: DOMRect[] = [];
    return Object.assign(rects, {
      item: (index: number): DOMRect | null => rects[index] ?? null,
    }) as DOMRectList;
  };

  try {
    Object.defineProperty(document, 'createRange', {
      configurable: true,
      enumerable: createRangeDescriptor?.enumerable ?? false,
      writable: true,
      value: (): Range => {
        const range = createRange();
        Object.defineProperties(range, {
          getClientRects: {
            configurable: true,
            enumerable: false,
            writable: true,
            value: getClientRects,
          },
          getBoundingClientRect: {
            configurable: true,
            enumerable: false,
            writable: true,
            value: (): DOMRect => new DOMRect(0, 0, 0, 0),
          },
        });

        if (
          typeof range.getClientRects !== 'function' ||
          typeof range.getBoundingClientRect !== 'function'
        ) {
          throw new Error('CodeMirror Range geometry adapter failed to provide its typed host capability.');
        }
        return range;
      },
    });

    // Exercise the same factory that CodeMirror uses. A mismatch fails at
    // installation time rather than producing asynchronous editor errors.
    const probe = document.createRange();
    if (probe.getClientRects().length !== 0 || probe.getBoundingClientRect().width !== 0) {
      throw new Error('CodeMirror Range geometry adapter must report empty/zero geometry.');
    }
  } catch (error) {
    restore();
    throw error;
  }

  return restore;
}
