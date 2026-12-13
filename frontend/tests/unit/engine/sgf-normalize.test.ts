// @vitest-environment node
/**
 * tests/unit/engine/sgf-normalize.test.ts
 *
 * Tier-1 tests for `src/engine/sgf-normalize.ts` through the real
 * loader. Pins the ADR-0000 invariant: the position the UI shows before
 * the first move equals what every ROOT-only engine reader (the
 * KataGo `initialStones`/`initialPlayer` source) derives from the root.
 *
 * Regression origin: a FoxWQ 3-stone handicap game whose `AB` sits in
 * the first child node (`;AB[pd][dp][dd];W[dc]...`). Analysis ran on an
 * empty board and KataGo reported `Illegal move 65: Q15`.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, it, expect } from 'vitest';
// @ts-ignore — @sabaki/sgf has no published types declaration (same
// suppression as sgf-loader.test.ts).
import sgf from '@sabaki/sgf';

import { loadSgf } from '../../../src/engine/sgf-loader';
import { getInitialStones, getInitialPlayer, getActiveVariationPath, sgfToMove } from '../../../src/engine/util';
import { validateMove } from '../../../src/engine/rules';
import type { BoardState, Point } from '../../../src/types';

const load = (source: string): BoardState => loadSgf(sgf.parse(source));

// FoxWQ export (9d vs 9d, HA[3], RU[Chinese]); root = game info only.
const FOX_HEAD = '(;GM[1]FF[4]SZ[19]GN[]DT[2026-12-13]PB[b]PW[w]HA[3]RU[Chinese]KM[0]AP[foxwq]RL[0]';
const FOX_MOVES = ';AB[pd][dp][dd];W[dc];B[ec];W[cc];B[ed];W[be];B[pp];W[jc];B[nc];W[qf];B[hc];W[hd];B[id];W[ic];B[he];W[gd];B[gc];W[mc];B[nd];W[ge];B[ie];W[gf];B[ke];W[md];B[me];W[nb];B[ob];W[mb];B[df];W[ne];B[mf];W[nf];B[ng];W[og];B[nh];W[pb];B[pc];W[oa];B[pf];W[of];B[pg];W[oh];B[qg];W[ni];B[lh];W[oc];B[od];W[kf];B[lf];W[kg];B[lg];W[mh];B[mg];W[oi];B[qi];W[qj];B[rj];W[pe];B[qe];W[qd];B[oe];W[qc];B[ob];W[lj];B[ji];W[oc];B[pe];W[gi];B[jk];W[eh];B[db];W[cb];B[fb];W[cg];B[ib];W[jb];B[ca];W[ba];B[da];W[qk];B[rk];W[ri];B[pi];W[rl];B[rh];W[ok];B[ll];W[ml];B[mm];W[kl];B[kk];W[lk];B[lm];W[kh];B[ig];W[je];B[jd];W[ld];B[gg];W[le];B[fg];W[cn];B[fq];W[sk];B[si];W[en];B[co];W[bn];B[nq];W[gp];B[gq];W[hp];B[hq];W[jp];B[ip];W[io];B[iq];W[jn];B[ko];W[kn];B[lo];W[jo];B[hl];W[jl];B[hj];W[fk];B[gn];W[ln];B[mn];W[mo];B[no];W[mp];B[mq];W[lq];B[np];W[lp];B[pm];W[qm];B[pl];W[ql];B[em];W[do];B[ek];W[ep];B[dq];W[fp];B[fj];W[ej];B[fl];W[dk];B[gk];W[rp];B[ro];W[qp];B[qo];W[pq])';
const FOX = FOX_HEAD + '\n' + FOX_MOVES;

/** Replays the active path from root-derived initial stones only — what KataGo is sent. */
function replayFromRootOnly(board: BoardState): number | null {
  const stones: Record<string, 'B' | 'W'> = {};
  for (const [color, gtp] of getInitialStones(board)) {
    // GTP → internal key via the same decode the engine uses.
    const col = 'ABCDEFGHJKLMNOPQRST'.indexOf(gtp[0]);
    stones[`${col},${parseInt(gtp.slice(1), 10) - 1}`] = color;
  }
  let ko: Point | null = null;
  const path = getActiveVariationPath(board);
  let i = 0;
  for (const id of path) {
    const m = board.nodes[id].move;
    if (!m || m.type !== 'place') continue;
    const r = validateMove(stones, ko, m.color, m.x, m.y, 19);
    if (!r.ok) return i;
    stones[`${m.x},${m.y}`] = m.color;
    for (const c of r.captures) delete stones[c];
    ko = r.newKoPoint;
    i++;
  }
  return null;
}

describe('normalizeLeadingSetup — FoxWQ handicap SGF (AB in the first child node)', () => {
  const board = load(FOX);

  it('hoists the handicap stones into the root', () => {
    const root = board.nodes[board.rootNodeId];
    expect(root.properties.AB).toEqual(['pd', 'dp', 'dd']);
    expect(getInitialStones(board)).toEqual([['B', 'Q16'], ['B', 'D4'], ['B', 'D16']]);
  });

  it('splices the emptied setup node out: root\'s child is now White\'s first move', () => {
    const root = board.nodes[board.rootNodeId];
    expect(root.children).toHaveLength(1);
    const first = board.nodes[root.children[0]];
    expect(first.move?.color).toBe('W');
    expect(first.parent).toBe(board.rootNodeId);
  });

  it('infers PL[W] so the wire initialPlayer and BoardState.turn are White', () => {
    expect(getInitialPlayer(board)).toBe('W');
    expect(board.turn).toBe('W');
  });

  it('every move is legal when replayed from root-only initial stones (the KataGo view)', () => {
    expect(replayFromRootOnly(board)).toBeNull();
  });

  it('keeps the displayed stones identical to the root-derived position at the first move', () => {
    const root = board.nodes[board.rootNodeId];
    expect(Object.keys(board.stones).sort()).toEqual(
      (root.properties.AB ?? []).map(c => { const m = sgfToMove(c, 'B', 19); return `${m.x},${m.y}`; }).sort(),
    );
  });
});

describe('normalizeLeadingSetup — what it must leave alone', () => {
  it('is a no-op for a root-AB handicap file (already normalised)', () => {
    const b = load('(;GM[1]SZ[19]HA[2]AB[pd][dp]PL[W];W[dc];B[ec])');
    expect(getInitialStones(b)).toEqual([['B', 'Q16'], ['B', 'D4']]);
    expect(b.nodes[b.rootNodeId].children).toHaveLength(1);
  });

  it('does not hoist setup that follows a real move (mid-game setup stays out of scope)', () => {
    const b = load('(;GM[1]SZ[19];B[dd];AB[pp];W[dp])');
    expect(b.nodes[b.rootNodeId].properties.AB).toBeUndefined();
  });

  it('does not hoist from a root with several children (variations)', () => {
    const b = load('(;GM[1]SZ[19](;AB[pd];W[dc])(;B[dd]))');
    expect(b.nodes[b.rootNodeId].properties.AB).toBeUndefined();
  });

  it('does not hoist a leading node that carries AE or other properties', () => {
    const b = load('(;GM[1]SZ[19];AB[pd]C[note];W[dc])');
    expect(b.nodes[b.rootNodeId].properties.AB).toBeUndefined();
  });

  it('does not guess on a point already set in the root', () => {
    const b = load('(;GM[1]SZ[19]AB[pd];AB[pd];W[dc])');
    expect(b.nodes[b.rootNodeId].properties.AB).toEqual(['pd']);
  });

  it('does not infer PL[W] when Black moves first', () => {
    const b = load('(;GM[1]SZ[19];AB[pd];B[dc])');
    expect(getInitialPlayer(b)).toBe('B');
  });

  it('yields the same normalised root on the Fox fixture (AB and PL both present)', () => {
    const once = load(FOX);
    const root = once.nodes[once.rootNodeId];
    expect(root.properties.AB).toEqual(['pd', 'dp', 'dd']);
    expect(root.properties.PL).toEqual(['W']);
  });
});
