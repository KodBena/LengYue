/**
 * src/lib/keybinding-dispatch-observation.ts
 *
 * Opt-in observation of the keybinding dispatch boundary. A single owner
 * observes both the registry's synchronous claim and the later invocation
 * of the action handler; latest-wins coalescing therefore remains visible
 * as a difference between the two events.
 *
 * The dispatcher calls the recorders only from compile-time DEV branches.
 * With no active observer, each recorder returns without allocating a record.
 *
 * License: Public Domain (The Unlicense)
 */
import type { KeybindingActionId } from '../../../types';
import type { KeybindingDispatchMode } from '../../../lib/keybindings';

export interface KeybindingEventClaim {
  readonly actionId: KeybindingActionId;
  readonly key: string;
  readonly repeat: boolean;
  readonly sourceEvent: KeyboardEvent;
}

export interface KeybindingHandlerInvocation extends KeybindingEventClaim {
  readonly dispatchMode: KeybindingDispatchMode;
}

export interface KeybindingDispatchObserver {
  onEventClaim(claim: KeybindingEventClaim): void;
  onHandlerInvocation(invocation: KeybindingHandlerInvocation): void;
}

let activeObserver: KeybindingDispatchObserver | null = null;

export function observeKeybindingDispatch(
  observer: KeybindingDispatchObserver,
): () => void {
  if (activeObserver !== null) {
    throw new Error(
      'A keybinding dispatch observer is already active; concurrent capture would make ownership ambiguous.',
    );
  }
  activeObserver = observer;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (activeObserver !== observer) {
      throw new Error('Keybinding dispatch observer ownership changed before disposal.');
    }
    activeObserver = null;
  };
}

export function recordKeybindingEventClaim(
  actionId: KeybindingActionId,
  key: string,
  repeat: boolean,
  sourceEvent: KeyboardEvent,
): void {
  const observer = activeObserver;
  if (observer === null) return;
  observer.onEventClaim({ actionId, key, repeat, sourceEvent });
}

export function recordKeybindingHandlerInvocation(
  actionId: KeybindingActionId,
  key: string,
  repeat: boolean,
  dispatchMode: KeybindingDispatchMode,
  sourceEvent: KeyboardEvent,
): void {
  const observer = activeObserver;
  if (observer === null) return;
  observer.onHandlerInvocation({ actionId, key, repeat, dispatchMode, sourceEvent });
}
