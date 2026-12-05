/**
 * tests/integration/ModalShell.test.ts
 *
 * ModalShell owns the cross-dialog presentation contract. These witnesses
 * cover structure, accessible naming, dismissal, placement, wizard layout,
 * and the shared CSS policy. Domain contracts remain in each consumer suite.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ModalShell from '../../src/components/modals/ModalShell.vue';
import type { ModalAccessibleName, ModalClosePolicy } from '../../src/components/modals/modal-shell-policy';

type ShellProps = {
  open: boolean;
  accessibleName: ModalAccessibleName;
  closePolicy: ModalClosePolicy;
  size?: 'compact' | 'standard' | 'wide';
  placement?: 'local' | 'body';
  presentation?: 'dialog' | 'wizard';
};

const source = readFileSync(resolve(process.cwd(), 'src/components/modals/ModalShell.vue'), 'utf-8');
const wrappers: VueWrapper[] = [];

function mountShell(overrides: Partial<ShellProps> = {}, slots: Record<string, string> = {}): VueWrapper {
  const props: ShellProps = {
    open: true,
    accessibleName: { kind: 'title', id: 'shell-title' },
    closePolicy: { kind: 'header-button', label: 'Close dialog' },
    ...overrides,
  };
  const wrapper = mount(ModalShell, {
    props,
    slots: {
      title: 'Dialog title',
      default: '<p>Dialog body content</p>',
      footer: '<button type="button">Confirm</button>',
      ...slots,
    },
  });
  wrappers.push(wrapper);
  return wrapper;
}

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
  document.body.querySelectorAll(':scope > .modal-backdrop').forEach(element => element.remove());
});

describe('ModalShell structure and accessibility', () => {
  it('renders a named dialog with one scroll body and a footer sibling', () => {
    const wrapper = mountShell();
    const dialog = wrapper.get('[role="dialog"]');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(dialog.attributes('aria-labelledby')).toBe('shell-title');
    expect(dialog.attributes('aria-label')).toBeUndefined();
    expect(wrapper.get('#shell-title').text()).toBe('Dialog title');
    expect(wrapper.get('[data-modal-scroll-owner="dialog-body"]').text()).toContain('Dialog body content');
    expect(Array.from(dialog.element.children).map(node => node.className)).toEqual([
      'modal-header', 'modal-body', 'modal-footer',
    ]);
  });

  it('uses the accessible label when no visible title exists', () => {
    const wrapper = mountShell({
      accessibleName: { kind: 'label', text: 'Discard these changes?' },
      closePolicy: { kind: 'primary-action-only' },
    }, { title: '' });
    const dialog = wrapper.get('[role="dialog"]');
    expect(dialog.attributes('aria-label')).toBe('Discard these changes?');
    expect(dialog.attributes('aria-labelledby')).toBeUndefined();
    expect(wrapper.find('.modal-header').exists()).toBe(false);
    expect(wrapper.find('.close-btn').exists()).toBe(false);
  });

type ModalPointerEventName = 'pointerdown' | 'pointerup' | 'pointercancel';

function dispatchPointer(
  target: Element,
  name: ModalPointerEventName,
  pointerId: number,
): void {
  const event = new Event(name, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    isPrimary: { value: true },
    button: { value: 0 },
    clientX: { value: 10 },
    clientY: { value: 10 },
  });
  target.dispatchEvent(event);
}

function withHitTestTarget<T>(target: Element, run: () => T): T {
  const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    writable: true,
    value: () => target,
  });
  try {
    return run();
  } finally {
    if (original) {
      Object.defineProperty(document, 'elementFromPoint', original);
    } else {
      Reflect.deleteProperty(document, 'elementFromPoint');
    }
  }
}

  it('dismisses on close-button or completed backdrop click, not pointer-down or dialog content', async () => {
    const wrapper = mountShell();
    await wrapper.get('.modal-body').trigger('click');
    await wrapper.get('.modal-backdrop').trigger('mousedown');
    expect(wrapper.emitted('dismiss')).toBeUndefined();

    await wrapper.get('.close-btn').trigger('click');
    await wrapper.get('.modal-backdrop').trigger('click');
    expect(wrapper.emitted('dismiss')).toHaveLength(2);
  });

  it('dismisses only when the primary pointer starts and physically releases on the backdrop', () => {
    const wrapper = mountShell();
    const backdrop = wrapper.get('.modal-backdrop').element;
    withHitTestTarget(backdrop, () => {
      dispatchPointer(backdrop, 'pointerdown', 1);
      dispatchPointer(backdrop, 'pointerup', 1);
    });
    expect(wrapper.emitted('dismiss')).toHaveLength(1);
  });

  it('does not dismiss when a backdrop press releases over the dialog, even if pointerup is retargeted', () => {
    const wrapper = mountShell();
    const backdrop = wrapper.get('.modal-backdrop').element;
    const dialog = wrapper.get('[role="dialog"]').element;

    // Simulate pointer capture: pointerup is dispatched to the backdrop,
    // but the hit-test says the pointer physically ended over the dialog.
    withHitTestTarget(dialog, () => {
      dispatchPointer(backdrop, 'pointerdown', 2);
      dispatchPointer(backdrop, 'pointerup', 2);
    });
    expect(wrapper.emitted('dismiss')).toBeUndefined();

    // The reverse drag also cannot dismiss: the press began inside the dialog.
    withHitTestTarget(backdrop, () => {
      dispatchPointer(dialog, 'pointerdown', 3);
      dispatchPointer(backdrop, 'pointerup', 3);
    });
    expect(wrapper.emitted('dismiss')).toBeUndefined();
  });

  it('cancels a matching pointer sequence and ignores unrelated pointer ids', () => {
    const wrapper = mountShell();
    const backdrop = wrapper.get('.modal-backdrop').element;
    withHitTestTarget(backdrop, () => {
      dispatchPointer(backdrop, 'pointerdown', 4);
      dispatchPointer(backdrop, 'pointerup', 5);
      dispatchPointer(backdrop, 'pointercancel', 4);
      dispatchPointer(backdrop, 'pointerup', 4);
    });
    expect(wrapper.emitted('dismiss')).toBeUndefined();
  });

  it('supports a one-positive-action surface without adding a close button', () => {
    const wrapper = mountShell({ closePolicy: { kind: 'primary-action-only' } });
    expect(wrapper.find('.close-btn').exists()).toBe(false);
    expect(wrapper.find('.modal-footer button').text()).toBe('Confirm');
  });
});

describe('ModalShell placement and wizard presentation', () => {
  it('keeps App-root dialogs local by default', () => {
    const wrapper = mountShell();
    expect(wrapper.find('.modal-backdrop').exists()).toBe(true);
    expect(document.body.querySelector(':scope > .modal-backdrop')).toBeNull();
  });

  it('teleports a declared nested modal directly under body', () => {
    const wrapper = mountShell({ placement: 'body' });
    expect(wrapper.find('.modal-backdrop').exists()).toBe(false);
    expect(document.body.querySelector(':scope > .modal-backdrop')).not.toBeNull();
  });

  it('keeps wizard indicator between the header and shared body, with footer after body', () => {
    const wrapper = mountShell(
      { presentation: 'wizard', size: 'wide' },
      { 'pre-body': '<nav class="step-indicator">Steps</nav>' },
    );
    const card = wrapper.get('.wizard-card');
    expect(Array.from(card.element.children).map(node => node.className)).toEqual([
      'modal-header wizard-header',
      'step-indicator',
      'modal-body wizard-body',
      'modal-footer wizard-footer',
    ]);
    expect(card.classes()).toContain('modal-content--wide');
  });
});

describe('ModalShell shared CSS policy', () => {
  it('uses a transparent full-viewport click-capture backdrop', () => {
    const rule = source.match(/\.modal-backdrop\s*\{[^}]*\}/);
    expect(rule).not.toBeNull();
    expect(rule![0]).toMatch(/position:\s*fixed/);
    expect(rule![0]).toMatch(/inset:\s*0/);
    expect(rule![0]).toMatch(/background:\s*transparent/);
    expect(rule![0]).not.toMatch(/rgba|color-mix|opacity\s*:/);
  });

  it('bounds the surface and gives only the body the scroll contract', () => {
    const surface = source.match(/\.modal-content\s*\{[^}]*\}/);
    const body = source.match(/\.modal-body\s*\{[^}]*\}/);
    const footer = source.match(/\.modal-footer\s*\{[^}]*\}/);
    expect(surface).not.toBeNull();
    expect(body).not.toBeNull();
    expect(footer).not.toBeNull();
    expect(surface![0]).toMatch(/max-width:\s*92vw/);
    expect(surface![0]).toMatch(/max-height:\s*88vh/);
    expect(surface![0]).toMatch(/overflow:\s*hidden/);
    expect(body![0]).toMatch(/flex:\s*1\s+1\s+auto/);
    expect(body![0]).toMatch(/min-height:\s*0/);
    expect(body![0]).toMatch(/overflow-y:\s*auto/);
    expect(footer![0]).toMatch(/flex:\s*none/);
  });
});
