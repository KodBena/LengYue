/**
 * src/composables/useAppDialogs.ts
 *
 * Promise-based replacement for native `window.prompt` / `confirm` /
 * `alert` (ADR-0019 audit S14). The two application-level dialog
 * components are mounted once at App.vue; this module owns arbitration
 * for every caller and exposes only the active resolver-free request view.
 *
 * The application API has a different cardinality from a component-local
 * modal: multiple independent callers must be preserved. Requests therefore
 * enter a FIFO queue. Each internal queue entry owns its own resolver; the
 * renderer receives an immutable request plus an opaque id, and settlement
 * must match both the active kind and id. Queue advancement occurs before
 * the completed caller's resolver is invoked, so stale/double events cannot
 * accidentally settle the next request.
 *
 * `alert()` is a `confirm()` whose `cancelLabel` is `null` — the
 * component renders one OK button. Cancellation always resolves rather
 * than rejects (`false` / `null`), preserving the native primitive's
 * no-op cancellation behavior at all converted call sites.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, shallowRef, type ComputedRef } from 'vue';
import { useI18n } from 'vue-i18n';

export interface ConfirmDialogOptions {
  readonly title?: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  /** Styles the confirm button as destructive (C10 guard affordance). */
  readonly danger?: boolean;
}

export interface AlertDialogOptions {
  readonly title?: string;
  readonly message: string;
  readonly okLabel?: string;
}

export interface PromptDialogOptions {
  readonly title?: string;
  readonly message?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
}

const dialogRequestIdBrand: unique symbol = Symbol('DialogRequestId');

/** Opaque identity used to bind a rendered action to the request it represents. */
export interface DialogRequestId {
  readonly [dialogRequestIdBrand]: true;
}

function createDialogRequestId(): DialogRequestId {
  const requestId: DialogRequestId = { [dialogRequestIdBrand]: true };
  return Object.freeze(requestId);
}

export interface ConfirmRequest {
  readonly id: DialogRequestId;
  readonly kind: 'confirm';
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  /** `null` renders a single OK button — the alert() shape. */
  readonly cancelLabel: string | null;
  readonly danger: boolean;
}

export interface PromptRequest {
  readonly id: DialogRequestId;
  readonly kind: 'prompt';
  readonly title: string;
  readonly message: string;
  readonly defaultValue: string;
  readonly placeholder: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
}

export type DialogRequest = ConfirmRequest | PromptRequest | null;

type PendingConfirmRequest = {
  readonly kind: 'confirm';
  readonly request: ConfirmRequest;
  readonly resolve: (value: boolean) => void;
};

type PendingPromptRequest = {
  readonly kind: 'prompt';
  readonly request: PromptRequest;
  readonly resolve: (value: string | null) => void;
};

type PendingDialogRequest = PendingConfirmRequest | PendingPromptRequest;

type DialogQueueState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'active';
      readonly active: PendingDialogRequest;
      readonly waiting: readonly PendingDialogRequest[];
    };

const queue = shallowRef<DialogQueueState>({ status: 'idle' });

/** Active render model only; resolver callbacks remain private to the queue. */
export const currentDialogRequest: ComputedRef<DialogRequest> = computed(() => {
  const state = queue.value;
  return state.status === 'idle' ? null : state.active.request;
});

function enqueue(request: PendingDialogRequest): void {
  const current = queue.value;
  if (current.status === 'idle') {
    queue.value = { status: 'active', active: request, waiting: [] };
    return;
  }

  queue.value = {
    status: 'active',
    active: current.active,
    waiting: [...current.waiting, request],
  };
}

/**
 * Claim only the exact active request and advance the queue before invoking
 * its resolver. A late event from the previous DOM/request is a no-op.
 */
function takeActiveRequest(
  expectedKind: 'confirm' | 'prompt',
  requestId: DialogRequestId,
): PendingDialogRequest | null {
  const current = queue.value;
  if (current.status === 'idle') return null;

  const active = current.active;
  if (active.kind !== expectedKind || active.request.id !== requestId) return null;

  const [next, ...waiting] = current.waiting;
  queue.value = next === undefined
    ? { status: 'idle' }
    : { status: 'active', active: next, waiting };
  return active;
}

/** Called by AppConfirmDialog on the matching request's OK path. */
export function settleConfirm(requestId: DialogRequestId, value: boolean): void {
  const active = takeActiveRequest('confirm', requestId);
  if (active?.kind !== 'confirm') return;
  active.resolve(value);
}

/** Called by AppPromptDialog on the matching request's OK path. */
export function settlePrompt(requestId: DialogRequestId, value: string | null): void {
  const active = takeActiveRequest('prompt', requestId);
  if (active?.kind !== 'prompt') return;
  active.resolve(value);
}

/**
 * In-app replacements for window.confirm / alert / prompt.
 * Called from a component's script setup (uses useI18n() for default labels).
 * Calls from any component enter the same application-wide FIFO.
 */
export function useAppDialogs() {
  const { t } = useI18n();

  function confirm(options: ConfirmDialogOptions): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const request: ConfirmRequest = Object.freeze<ConfirmRequest>({
        id: createDialogRequestId(),
        kind: 'confirm',
        title: options.title ?? '',
        message: options.message,
        confirmLabel: options.confirmLabel ?? t('dialogs.confirm.defaultConfirm'),
        cancelLabel: options.cancelLabel ?? t('dialogs.confirm.defaultCancel'),
        danger: options.danger ?? false,
      });
      enqueue({ kind: 'confirm', request, resolve });
    });
  }

  function alert(options: AlertDialogOptions): Promise<void> {
    return new Promise<void>((resolve) => {
      const request: ConfirmRequest = Object.freeze<ConfirmRequest>({
        id: createDialogRequestId(),
        kind: 'confirm',
        title: options.title ?? t('dialogs.alert.defaultTitle'),
        message: options.message,
        confirmLabel: options.okLabel ?? t('dialogs.alert.defaultOk'),
        cancelLabel: null,
        danger: false,
      });
      enqueue({ kind: 'confirm', request, resolve: () => resolve() });
    });
  }

  function prompt(options: PromptDialogOptions): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      const request: PromptRequest = Object.freeze<PromptRequest>({
        id: createDialogRequestId(),
        kind: 'prompt',
        title: options.title ?? '',
        message: options.message ?? '',
        defaultValue: options.defaultValue ?? '',
        placeholder: options.placeholder ?? '',
        confirmLabel: options.confirmLabel ?? t('dialogs.prompt.defaultConfirm'),
        cancelLabel: options.cancelLabel ?? t('dialogs.prompt.defaultCancel'),
      });
      enqueue({ kind: 'prompt', request, resolve });
    });
  }

  return { confirm, alert, prompt };
}