/**
 * tests/integration/with-setup.ts
 *
 * Run a composable inside a real Vue component instance without creating a
 * browser DOM. The custom renderer below is an in-memory host: it supplies
 * the component-instance and lifecycle machinery (setup, mounted hooks,
 * scoped effects, unmount hooks) that composable tests need, while making
 * DOM operations explicit and impossible to mistake for browser behavior.
 *
 * Tests that exercise actual DOM nodes, layout, browser events, or component
 * rendering continue to use jsdom and their own appropriate mount harness.
 *
 * Unmount is registered with onTestFinished so cleanup runs after both a
 * passing and a failing test.
 *
 * License: Public Domain (The Unlicense)
 */
import { createRenderer, onUnmounted, type RendererOptions } from 'vue';
import { onTestFinished } from 'vitest';

interface HostParentBase {
  parent: HostParent | null;
  children: HostNode[];
}

interface HostRoot extends HostParentBase {
  readonly kind: 'root';
}

interface HostElement extends HostParentBase {
  readonly kind: 'element';
  readonly tag: string;
  readonly props: Record<string, unknown>;
}

type HostParent = HostRoot | HostElement;

interface HostText {
  readonly kind: 'text';
  parent: HostParent | null;
  text: string;
}

interface HostComment {
  readonly kind: 'comment';
  parent: HostParent | null;
  text: string;
}

type HostNode = HostParent | HostText | HostComment;

function detach(node: HostNode): void {
  const parent = node.parent;
  if (parent === null) return;

  const index = parent.children.indexOf(node);
  if (index >= 0) parent.children.splice(index, 1);
  node.parent = null;
}

function insert(node: HostNode, parent: HostParent, anchor: HostNode | null = null): void {
  detach(node);

  const index = anchor === null ? parent.children.length : parent.children.indexOf(anchor);
  if (index < 0) {
    throw new Error('The in-memory Vue renderer received an anchor outside its parent.');
  }

  parent.children.splice(index, 0, node);
  node.parent = parent;
}

function remove(node: HostNode): void {
  detach(node);
}

const hostOptions: RendererOptions<HostNode, HostParent> = {
  patchProp(element, key, _previous, next) {
    if (element.kind !== 'element') {
      throw new Error('The in-memory Vue renderer cannot patch properties on its root container.');
    }
    if (next === null || next === undefined) delete element.props[key];
    else element.props[key] = next;
  },
  insert,
  remove,
  createElement(tag, _namespace, _isCustomizedBuiltIn, props) {
    return {
      kind: 'element',
      tag,
      props: { ...(props ?? {}) },
      parent: null,
      children: [],
    };
  },
  createText(text) {
    return { kind: 'text', text, parent: null };
  },
  createComment(text) {
    return { kind: 'comment', text, parent: null };
  },
  setText(node, text) {
    if (node.kind !== 'text' && node.kind !== 'comment') {
      throw new Error('The in-memory Vue renderer can only set text on text/comment nodes.');
    }
    node.text = text;
  },
  setElementText(element, text) {
    for (const child of element.children) child.parent = null;
    element.children = text.length === 0
      ? []
      : [{ kind: 'text', text, parent: element }];
  },
  parentNode(node) {
    return node.parent;
  },
  nextSibling(node) {
    const parent = node.parent;
    if (parent === null) return null;
    const index = parent.children.indexOf(node);
    return index < 0 ? null : parent.children[index + 1] ?? null;
  },
};

const lifecycleRenderer = createRenderer<HostNode, HostParent>(hostOptions);

export function withSetup<T>(composable: () => T): T {
  let result!: T;
  const app = lifecycleRenderer.createApp({
    setup() {
      result = composable();
      // Render nothing. The test reads the composable's return value.
      return () => null;
    },
  });
  const root: HostRoot = {
    kind: 'root',
    parent: null,
    children: [],
  };

  app.mount(root);
  onTestFinished(() => app.unmount());
  return result;
}


/** A resource whose lifetime must not exceed the temporary host component. */
export interface ScopeDisposable {
  dispose(): void;
}

/**
 * Create a disposable resource inside a Vue scope and bind its disposal to
 * that scope's unmount. This is for non-Vue resources (timers, subscriptions)
 * whose lifetime is not automatically covered by stopping Vue's effect scope.
 */
export function withSetupAndDispose<T extends ScopeDisposable>(create: () => T): T {
  return withSetup(() => {
    const resource = create();
    onUnmounted(() => resource.dispose());
    return resource;
  });
}
