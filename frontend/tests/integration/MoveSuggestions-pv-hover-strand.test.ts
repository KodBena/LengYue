// @vitest-environment jsdom
/**
 * tests/integration/MoveSuggestions-pv-hover-strand.test.ts
 *
 * Pins PV hover target identity and activation-owner teardown against the
 * real MoveSuggestions SFC, Vue's keyed SVG child lifecycle, and the real
 * analysis ledger. Mounting the SFC is required here: a composable-only test
 * cannot witness the missing mouseleave when Vue removes a keyed SVG group.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';
import MoveSuggestions from '../../src/components/board/MoveSuggestions.vue';
import { i18n } from '../../src/i18n';
import { createInitialBoard } from '../../src/store/board-factory';
import { nodeIdForTest } from '../helpers/node-id';
import { addBoard, resetWorkspace } from '../../src/store';
import { deriveBoardAnalysisViewContext } from '../../src/state/analysis-config';
import { ledger } from '../../src/state/analysis-ledger';
import { BOARD_PX } from '../../src/engine/constants';
import type { BoardAnalysisViewContext, BoardState, RawAnalysis } from '../../src/types';

interface Fixture {
  readonly board: BoardState;
  readonly context: Extract<BoardAnalysisViewContext, { readonly kind: 'ready' }>;
}

function fixture(): Fixture {
  const board = createInitialBoard();
  addBoard(board);
  const context = deriveBoardAnalysisViewContext(board.id);
  if (context.kind !== 'ready') {
    throw new Error('test board did not resolve a ready analysis context');
  }
  return { board, context };
}

function rawPacket(visits: number, moveInfos: RawAnalysis['moveInfos']): RawAnalysis {
  return {
    id: 'pv-hover-test',
    turnNumber: 0,
    isDuringSearch: false,
    moveInfos,
    rootInfo: {
      winrate: 0.5,
      scoreLead: 0,
      visits,
      currentPlayer: 'B',
    },
  };
}

function moveInfo(
  move: string,
  pv: readonly string[],
  order: number,
  visits: number,
): RawAnalysis['moveInfos'][number] {
  return { move, pv, order, visits, winrate: 0.5, scoreLead: 0 };
}

function publish(
  state: Fixture,
  visits: number,
  moves: RawAnalysis['moveInfos'],
): void {
  ledger.recordRaw(state.context.rawKey, state.board.currentNodeId, rawPacket(visits, moves));
}

function mountSuggestions(
  state: Fixture,
  mode: 'instant' | 'sequential' = 'instant',
): VueWrapper {
  const wrapper = mount(MoveSuggestions, {
    props: {
      boardId: state.board.id,
      currentNodeId: state.board.currentNodeId,
      boardSize: 19,
      analysisViewContext: state.context,
      pvConfig: { mode, stepDelayMs: 100 },
    },
    global: { plugins: [i18n] },
  });
  onTestFinished(() => wrapper.unmount());
  return wrapper;
}

async function settlePacket(): Promise<void> {
  // The ledger stores packet data synchronously but coalesces later reactive
  // notifications through requestAnimationFrame.
  await vi.advanceTimersByTimeAsync(20);
  await nextTick();
}

function expectFirstPvMove(wrapper: VueWrapper, gtp: string): void {
  const column = 'ABCDEFGHJKLMNOPQRSTUVWXYZ'.indexOf(gtp[0]);
  const row = Number.parseInt(gtp.slice(1), 10) - 1;
  const pad = BOARD_PX / 20;
  const cell = (BOARD_PX - 2 * pad) / 18;
  const expectedX = pad + column * cell;
  const expectedY = pad + (18 - row) * cell;
  const circle = wrapper.find('.pv-stone-group circle');
  expect(circle.exists()).toBe(true);
  expect(Number(circle.attributes('cx'))).toBeCloseTo(expectedX);
  expect(Number(circle.attributes('cy'))).toBeCloseTo(expectedY);
}

beforeEach(() => {
  vi.useFakeTimers();
  resetWorkspace();
  ledger.purgeAll();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllTimers();
  vi.useRealTimers();
  resetWorkspace();
  ledger.purgeAll();
});

describe('MoveSuggestions PV hover lifecycle', () => {
  it('resolves a hovered coordinate against the reordered current packet instead of aliasing its former index', async () => {
    const state = fixture();
    publish(state, 1000, [
      moveInfo('Q16', ['D4', 'E4'], 0, 800),
      moveInfo('R16', ['K10', 'K11'], 1, 200),
    ]);
    const wrapper = mountSuggestions(state);
    const groups = wrapper.findAll('.suggestion-group');
    expect(groups).toHaveLength(2);

    await groups[0].trigger('mouseenter');
    expectFirstPvMove(wrapper, 'D4');
    expect((groups[1].element as SVGElement).style.pointerEvents).toBe('none');

    // Q16 moves from packet index 0 to index 1. Its replacement PV is C3;
    // index 0 now belongs to R16 and must never be used for the retained hover.
    publish(state, 1200, [
      moveInfo('R16', ['K10', 'K11'], 1, 300),
      moveInfo('Q16', ['C3', 'C4'], 0, 900),
    ]);
    await settlePacket();

    expectFirstPvMove(wrapper, 'C3');
    expect(wrapper.emitted('pv-preview-active')).toEqual([[true]]);
  });

  it('invalidates a target when its node or exact analysis-view identity changes', async () => {
    const state = fixture();
    publish(state, 1000, [moveInfo('Q16', ['D4'], 0, 1000)]);
    const wrapper = mountSuggestions(state);

    await wrapper.find('.suggestion-group').trigger('mouseenter');
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(1);

    // A different node is a different target domain even when the board and
    // analysis context are otherwise unchanged.
    await wrapper.setProps({ currentNodeId: nodeIdForTest('other-node') });
    await nextTick();
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);

    // Re-enter on the original node, then replace the exact ready context
    // object. Equal ledger keys do not make a newly resolved view the same
    // hover target.
    await wrapper.setProps({ currentNodeId: state.board.currentNodeId });
    await wrapper.find('.suggestion-group').trigger('mouseenter');
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(1);

    const replacementContext = deriveBoardAnalysisViewContext(state.board.id);
    expect(replacementContext.kind).toBe('ready');
    await wrapper.setProps({ analysisViewContext: replacementContext });
    await nextTick();

    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);
    expect(wrapper.emitted('pv-preview-active')).toEqual([
      [true], [false], [true], [false],
    ]);
  });

  it('tears down when the target is removed without receiving mouseleave', async () => {
    const state = fixture();
    publish(state, 1000, [
      moveInfo('Q16', ['D4', 'E4'], 0, 800),
      moveInfo('R16', ['K10'], 1, 200),
    ]);
    const wrapper = mountSuggestions(state);
    const hoveredGroup = wrapper.findAll('.suggestion-group')[0];
    const leave = vi.fn();
    hoveredGroup.element.addEventListener('mouseleave', leave);

    await hoveredGroup.trigger('mouseenter');
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(2);

    // Replacing moveInfos removes the keyed Q16 group. DOM removal itself
    // must not be required to dispatch a mouseleave event for correctness.
    publish(state, 1200, [moveInfo('R16', ['K10'], 0, 1200)]);
    await settlePacket();

    expect(leave).not.toHaveBeenCalled();
    expect(wrapper.findAll('.suggestion-group')).toHaveLength(1);
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);
    expect(wrapper.emitted('pv-preview-active')).toEqual([[true], [false]]);
  });

  it('middle-click paste builds the PV through the current stable target', async () => {
    const state = fixture();
    publish(state, 1000, [moveInfo('Q16', ['D4', 'E4'], 0, 1000)]);
    const wrapper = mountSuggestions(state);
    const group = wrapper.find('.suggestion-group');
    const event = new MouseEvent('mousedown', {
      button: 1,
      bubbles: true,
      cancelable: true,
    });

    group.element.dispatchEvent(event);
    await nextTick();

    expect(event.defaultPrevented).toBe(true);
    expect(wrapper.emitted('paste-pv')).toEqual([[
      [
        { x: 3, y: 3, color: 'B', moveNumber: 1 },
        { x: 4, y: 3, color: 'W', moveNumber: 2 },
      ],
    ]]);
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);
  });

  it('does not resurrect a preview when a later packet arrives after a normal leave', async () => {
    const state = fixture();
    publish(state, 1000, [moveInfo('Q16', ['D4'], 0, 1000)]);
    const wrapper = mountSuggestions(state);
    const group = wrapper.find('.suggestion-group');

    await group.trigger('mouseenter');
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(1);
    await group.trigger('mouseleave');
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);

    // This later packet is observed only after the ledger's rAF notification.
    publish(state, 1300, [moveInfo('Q16', ['C3', 'C4'], 0, 1300)]);
    await settlePacket();

    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);
    expect(wrapper.emitted('pv-preview-active')).toEqual([[true], [false]]);
  });

  it('cancels a resumed manual-preview schedule on target loss and permits a new target', async () => {
    const state = fixture();
    publish(state, 1000, [
      moveInfo('Q16', ['D4', 'E4', 'F4'], 0, 800),
      moveInfo('R16', ['K10', 'K11'], 1, 200),
    ]);
    const wrapper = mountSuggestions(state, 'sequential');
    const groups = wrapper.findAll('.suggestion-group');

    await groups[0].trigger('mouseenter', { shiftKey: true });
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(3);

    // The target vanishes with Shift/manual mode active. Hover teardown first
    // exits manual mode (which resumes paused actions), then stopPv must cancel
    // that resumed schedule and release the entire PV source.
    publish(state, 1200, [moveInfo('R16', ['K10', 'K11'], 0, 1200)]);
    await settlePacket();
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(0);

    // Recoverability: a fresh suggestion can acquire a new target after the
    // lost-leave teardown, and its own line becomes visible normally.
    const remaining = wrapper.find('.suggestion-group');
    await remaining.trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(10);
    await nextTick();
    expect(wrapper.findAll('.pv-stone-group')).toHaveLength(2);
    expect((wrapper.find('.pv-stone-group circle').element as SVGCircleElement).style.opacity).toBe('1');
  });

  it('terminally disposes a cycling window preview when unmounted during Shift preview', async () => {
    const state = fixture();
    publish(state, 1000, [moveInfo('Q16', ['D4', 'E4', 'F4'], 0, 1000)]);
    const showChild = ref(true);
    const parentActive = ref(false);
    const Host = defineComponent({
      setup() {
        return () => h('div', showChild.value
          ? h(MoveSuggestions, {
              boardId: state.board.id,
              currentNodeId: state.board.currentNodeId,
              boardSize: 19,
              analysisViewContext: state.context,
              pvConfig: {
                mode: 'window',
                stepDelayMs: 100,
                windowDurationMs: 250,
                cycle: true,
              },
              onPvPreviewActive: (active: boolean) => { parentActive.value = active; },
            })
          : null);
      },
    });
    const wrapper = mount(Host, { global: { plugins: [i18n] } });
    onTestFinished(() => wrapper.unmount());

    await wrapper.find('.suggestion-group').trigger('mouseenter', { shiftKey: true });
    expect(parentActive.value).toBe(true);

    // Shift acquisition captures all remaining window deadlines in manual
    // state, so the scheduler owns no live timers while the pointer is held.
    expect(vi.getTimerCount()).toBe(0);

    showChild.value = false;
    await nextTick();

    expect(parentActive.value).toBe(false);
    // The later manual-navigation unmount hook must not resume the captured
    // cycle callback after the playback owner has been disposed.
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    await nextTick();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the parent-owned activation mirror when the child is unmounted', async () => {
    const state = fixture();
    publish(state, 1000, [moveInfo('Q16', ['D4'], 0, 1000)]);
    const showChild = ref(true);
    const parentActive = ref(false);
    const Host = defineComponent({
      setup() {
        return () => h('div', showChild.value
          ? h(MoveSuggestions, {
              boardId: state.board.id,
              currentNodeId: state.board.currentNodeId,
              boardSize: 19,
              analysisViewContext: state.context,
              pvConfig: { mode: 'instant' },
              onPvPreviewActive: (active: boolean) => { parentActive.value = active; },
            })
          : null);
      },
    });
    const wrapper = mount(Host, { global: { plugins: [i18n] } });
    onTestFinished(() => wrapper.unmount());

    await wrapper.find('.suggestion-group').trigger('mouseenter');
    expect(parentActive.value).toBe(true);

    showChild.value = false;
    await nextTick();
    expect(parentActive.value).toBe(false);
  });
});
