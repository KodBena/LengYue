/**
 * tests/integration/useEngineMatch.test.ts
 *
 * Tier-3 workflow integration tests for the engine-vs-engine modal/session
 * coordinator. They exercise the real usePlayMatch -> playEngineMatch ->
 * KataGoClient path against a step-driven WebSocket. Each response is
 * released explicitly so the stop/disposal tests suspend inside a real turn.
 *
 * License: Public Domain (The Unlicense)
 */

import { afterEach, beforeEach, describe, expect, it, vi, onTestFinished } from 'vitest';
import { effectScope, ref } from 'vue';
import { flushPromises } from '@vue/test-utils';

import { addBoard, resetWorkspace, store } from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import {
  useEngineMatch,
  type EngineMatchDialogPort,
  type EngineMatchStartOptions,
} from '../../src/composables/board/useEngineMatch';
import type { BoardId } from '../../src/types';

interface SentQuery {
  readonly id?: string;
  readonly analyzeTurns?: readonly number[];
  readonly [key: string]: unknown;
}

const GTP_ALPHABET = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';
const KATAGO_URL = 'ws://engine-match-test';

function gtpForTurn(turn: number): string {
  return `${GTP_ALPHABET[(turn * 2) % GTP_ALPHABET.length]}1`;
}

class MatchWebSocket {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static last: MatchWebSocket | null = null;

  readyState = MatchWebSocket.CLOSED;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;
  readonly sent: SentQuery[] = [];
  private readonly pending: Array<{ id: string; expectedTurn: number }> = [];

  constructor(readonly url: string) {
    MatchWebSocket.last = this;
    queueMicrotask(() => {
      this.readyState = MatchWebSocket.OPEN;
      this.onopen?.();
    });
  }

  send(data: string): void {
    const query = JSON.parse(data) as SentQuery;
    this.sent.push(query);
    const turns = query.analyzeTurns;
    if (!Array.isArray(turns) || turns.length === 0) return;
    this.pending.push({ id: String(query.id), expectedTurn: turns[0] });
  }

  hasPending(): boolean {
    return this.pending.length > 0;
  }

  deliverNext(validMove = true): boolean {
    const next = this.pending.shift();
    if (!next) return false;
    this.onmessage?.({
      data: JSON.stringify({
        id: next.id,
        turnNumber: next.expectedTurn,
        isDuringSearch: false,
        moveInfos: validMove
          ? [{ order: 0, move: gtpForTurn(next.expectedTurn), visits: 100 }]
          : [],
        rootInfo: { currentPlayer: 'B', visits: 100, winrate: 0.5, scoreLead: 0 },
      }),
    });
    return true;
  }

  close(): void {
    this.readyState = MatchWebSocket.CLOSED;
    this.onclose?.({ code: 1000, reason: 'test-complete' });
  }
}

function setup() {
  resetWorkspace();
  const board = createInitialBoard();
  addBoard(board);
  const boardIdRef = ref<BoardId | null>(board.id);
  const dialogOpen = vi.fn();
  const dialog = ref<EngineMatchDialogPort | null>({ open: dialogOpen });
  const reportFailure = vi.fn<(error: Error) => void>();
  const scope = effectScope();
  const coordinator = scope.run(() => useEngineMatch({
    boardIdRef,
    dialog,
    resolveKatagoUrl: () => KATAGO_URL,
    reportFailure,
  }));
  if (!coordinator) throw new Error('useEngineMatch must be created inside its owning effect scope');
  onTestFinished(() => scope.stop());
  return {
    boardId: board.id,
    boardIdRef,
    dialogOpen,
    dialog,
    reportFailure,
    coordinator,
    scope,
    options: {
      numMoves: 2,
      black: { model: 'black-model', maxVisits: 64 },
      white: { model: 'white-model', maxVisits: 96 },
    },
  };
}

async function deliverMoves(ws: MatchWebSocket, count: number): Promise<void> {
  for (let move = 0; move < count; move++) {
    for (let attempt = 0; attempt < 50 && !ws.hasPending(); attempt++) {
      await flushPromises();
    }
    if (!ws.deliverNext()) {
      throw new Error(`deliverMoves: no pending engine query at move ${move}`);
    }
    await flushPromises();
  }
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', MatchWebSocket);
  MatchWebSocket.last = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useEngineMatch dialog port', () => {
  it('opens only while a board is selected and the modal port exists', () => {
    const fixture = setup();

    fixture.coordinator.openDialog();
    expect(fixture.dialogOpen).toHaveBeenCalledOnce();

    fixture.coordinator.openDialog();
    expect(fixture.dialogOpen).toHaveBeenCalledTimes(2);

    fixture.dialog.value = null;
    fixture.coordinator.openDialog();
    expect(fixture.dialogOpen).toHaveBeenCalledTimes(2);
  });

  it('does not open when no board is selected', () => {
    const fixture = setup();
    fixture.boardIdRef.value = null;

    fixture.coordinator.openDialog();

    expect(fixture.dialogOpen).not.toHaveBeenCalled();
  });
});

describe('useEngineMatch execution transitions', () => {
  it('runs the actual match service path and returns to idle after normal completion', async () => {
    const fixture = setup();
    const before = Object.keys(store.boards.find(board => board.id === fixture.boardId)!.nodes).length;

    fixture.coordinator.start(fixture.options);
    await flushPromises();

    const ws = MatchWebSocket.last;
    expect(ws).not.toBeNull();
    expect(ws?.url).toBe(KATAGO_URL);
    expect(fixture.coordinator.state.value).toEqual({ kind: 'running' });
    await deliverMoves(ws!, fixture.options.numMoves);
    await flushPromises();

    expect(fixture.coordinator.state.value).toEqual({ kind: 'idle' });
    expect(fixture.coordinator.isRunning.value).toBe(false);
    expect(Object.keys(store.boards.find(board => board.id === fixture.boardId)!.nodes)).toHaveLength(before + 2);
    expect(ws?.readyState).toBe(MatchWebSocket.CLOSED);
    expect(fixture.reportFailure).not.toHaveBeenCalled();
  });

  it('rejects re-entry while the existing session remains active', async () => {
    const fixture = setup();
    fixture.coordinator.start({ ...fixture.options, numMoves: 1 });
    await flushPromises();

    const activeSocket = MatchWebSocket.last!;
    fixture.coordinator.start({ ...fixture.options, numMoves: 1 });
    await flushPromises();

    expect(fixture.coordinator.state.value).toEqual({ kind: 'running' });
    expect(fixture.reportFailure).toHaveBeenCalledOnce();
    expect(fixture.reportFailure.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(MatchWebSocket.last).toBe(activeSocket);
    expect(activeSocket.sent.filter(query => query.analyzeTurns !== undefined)).toHaveLength(1);

    expect(activeSocket.deliverNext()).toBe(true);
    await flushPromises();
    expect(fixture.coordinator.state.value).toEqual({ kind: 'idle' });
    expect(activeSocket.readyState).toBe(MatchWebSocket.CLOSED);
  });

  it('transitions to stopping, finishes the in-flight turn, and issues no further query', async () => {
    const fixture = setup();
    fixture.coordinator.start({ ...fixture.options, numMoves: 4 });
    await flushPromises();

    const ws = MatchWebSocket.last!;
    expect(ws.hasPending()).toBe(true);
    fixture.coordinator.stop();
    expect(fixture.coordinator.state.value).toEqual({ kind: 'stopping' });

    expect(ws.deliverNext()).toBe(true);
    await flushPromises();

    expect(fixture.coordinator.state.value).toEqual({ kind: 'idle' });
    expect(ws.sent.filter(query => query.analyzeTurns !== undefined)).toHaveLength(1);
    expect(ws.readyState).toBe(MatchWebSocket.CLOSED);
  });

  it('records and reports a typed failure, while still closing the connection', async () => {
    const fixture = setup();
    fixture.coordinator.start({ ...fixture.options, numMoves: 1 });
    await flushPromises();

    const ws = MatchWebSocket.last!;
    expect(ws.deliverNext(false)).toBe(true);
    await flushPromises();

    expect(fixture.coordinator.state.value.kind).toBe('failed');
    if (fixture.coordinator.state.value.kind !== 'failed') {
      throw new Error('Expected the match lifecycle to retain its failed state');
    }
    expect(fixture.coordinator.state.value.error).toBeInstanceOf(Error);
    expect(fixture.reportFailure).toHaveBeenCalledOnce();
    expect(fixture.reportFailure.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(ws.readyState).toBe(MatchWebSocket.CLOSED);

    // A failed state permits an explicit retry. The retry gets its
    // own connection and follows the same running -> idle path.
    fixture.coordinator.start({ ...fixture.options, numMoves: 1 });
    await flushPromises();
    const retrySocket = MatchWebSocket.last!;
    expect(retrySocket).not.toBe(ws);
    expect(fixture.coordinator.state.value).toEqual({ kind: 'running' });
    await deliverMoves(retrySocket, 1);
    await flushPromises();

    expect(fixture.coordinator.state.value).toEqual({ kind: 'idle' });
    expect(retrySocket.readyState).toBe(MatchWebSocket.CLOSED);
    expect(fixture.reportFailure).toHaveBeenCalledOnce();
  });

  it('requests cooperative stop when the owning effect scope is disposed', async () => {
    const fixture = setup();
    fixture.coordinator.start({ ...fixture.options, numMoves: 4 });
    await flushPromises();

    const ws = MatchWebSocket.last!;
    expect(ws.hasPending()).toBe(true);
    fixture.scope.stop();

    expect(ws.deliverNext()).toBe(true);
    await flushPromises();

    expect(ws.sent.filter(query => query.analyzeTurns !== undefined)).toHaveLength(1);
    expect(ws.readyState).toBe(MatchWebSocket.CLOSED);
  });
});
