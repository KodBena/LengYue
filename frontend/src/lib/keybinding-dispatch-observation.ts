/**
 * src/lib/keybinding-dispatch-observation.ts
 *
 * Opt-in observation of real keybinding handler invocations. The keyboard
 * dispatcher calls the recorder only from an import.meta.env.DEV branch.
 * Exactly one owner may observe at a time; the returned disposer releases
 * that lease. No event or allocation is produced when there is no observer.
 *
 * License: Public Domain (The Unlicense)
 */
import type { KeybindingActionId } from '../types';
import type { KeybindingDispatchMode } from './keybindings';

export interface KeybindingHandlerInvocation {
  readonly actionId: KeybindingActionId;
  readonly key: string;
  readonly repeat: boolean;
  readonly dispatchMode: KeybindingDispatchMode;
  readonly sourceEvent: KeyboardEvent;
}

export type KeybindingHandlerInvocationObserver =
  (invocation: KeybindingHandlerInvocation) => void;

let activeObserver: KeybindingHandlerInvocationObserver | null = null;

/** Acquire the sole invocation-observation lease; disposal is idempotent. */
export function observeKeybindingHandlerInvocations(
  observer: KeybindingHandlerInvocationObserver,
): () => void {
  if (activeObserver !== null) {
    throw new Error(
      'A keybinding handler invocation observer is already active; concurrent capture would make ownership ambiguous.',
    );
  }
  activeObserver = observer;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (activeObserver !== observer) {
      throw new Error('Keybinding handler invocation observer ownership changed before disposal.');
    }
    activeObserver = null;
  };
}

/**
 * Record an invocation only for an active observer. The caller is the
 * production dispatcher, immediately before it invokes the declared handler.
 */
export function recordKeybindingHandlerInvocation(
  actionId: KeybindingActionId,
  key: string,
  repeat: boolean,
  dispatchMode: KeybindingDispatchMode,
  sourceEvent: KeyboardEvent,
): void {
  const observer = activeObserver;
  if (observer === null) return;
  observer({ actionId, key, repeat, dispatchMode, sourceEvent });
}
