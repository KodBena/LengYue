/**
 * src/composables/board/useEngineMatch.ts
 *
 * Coordinates the engine-vs-engine modal and match session. The modal
 * owns form state; usePlayMatch owns execution state and delegates the
 * WebSocket lifetime to playEngineMatch. This module owns only the
 * workflow boundary: open eligibility, configuration resolution, and
 * failure presentation through injected collaborators.
 *
 * License: Public Domain (The Unlicense)
 */

import type { ComputedRef, Ref } from 'vue';
import type { BoardId } from '../../types';
import {
  usePlayMatch,
  type PlayEngineMatchSide,
  type PlayMatchState,
} from './usePlayFromPosition';

export interface EngineMatchStartOptions {
  readonly numMoves: number;
  readonly black: PlayEngineMatchSide;
  readonly white: PlayEngineMatchSide;
}

/** The only part of the modal instance the workflow is allowed to use. */
export interface EngineMatchDialogPort {
  open(): void;
}

export interface EngineMatchDependencies {
  readonly boardIdRef: Readonly<Ref<BoardId | null>>;
  readonly dialog: Ref<EngineMatchDialogPort | null>;
  /** Resolve the profile URL at start time, not when the app mounts. */
  readonly resolveKatagoUrl: () => string;
  /** The application shell owns localization and user-visible messaging. */
  readonly reportFailure: (error: Error) => void;
}

export interface EngineMatchHandle {
  readonly state: ComputedRef<PlayMatchState>;
  readonly isRunning: ComputedRef<boolean>;
  openDialog(): void;
  /** Event-facing, handled operation; failures are reported, never dropped. */
  start(options: EngineMatchStartOptions): void;
  stop(): void;
}

export function useEngineMatch(dependencies: EngineMatchDependencies): EngineMatchHandle {
  const session = usePlayMatch(dependencies.boardIdRef);

  function openDialog(): void {
    if (dependencies.boardIdRef.value !== null) {
      dependencies.dialog.value?.open();
    }
  }

  function start(options: EngineMatchStartOptions): void {
    void session.start({
      katagoUrl: dependencies.resolveKatagoUrl(),
      numMoves: options.numMoves,
      black: options.black,
      white: options.white,
    }).catch(dependencies.reportFailure);
  }

  function stop(): void {
    session.stop();
  }

  return {
    state: session.state,
    isRunning: session.isRunning,
    openDialog,
    start,
    stop,
  };
}
