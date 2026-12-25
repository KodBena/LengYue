/**
 * src/store/board-factory.ts
 * Pure factory functions for board state construction.
 *
 * All exports are pure functions — no side effects, no reactive state,
 * no Vue imports. This module can be tested in isolation with plain
 * TypeScript and has no runtime dependencies beyond the domain types
 * and the engine's pure helpers.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BoardState, GameNode, BoardId, NodeId } from '../types';
import { generateUUID } from '../lib/utils';
import { normalizeKomiForRuleset } from '../engine/katago/komi-calibration';
import { allocateNodeId } from '../engine/node-id';

// ── Newtype constructors ───────────────────────────────────────────────────────
// These are identity functions at runtime; their value is purely in the
// type system — preventing BoardId and NodeId from being interchanged.

export const asBoardId = (s: string): BoardId => s as BoardId; // brand factory: sole BoardId mint
export const asNodeId  = (s: string): NodeId  => s as NodeId; // explicit identity adapter for deterministic fixtures

// ── Factory ───────────────────────────────────────────────────────────────────

/**
 * Produces a blank 19×19 board with a single root node.
 *
 * Every call returns a fresh object graph with no shared references. The root node contains the minimal set of SGF properties
 * needed for downstream consumers (SZ, GM, FF). `clientGameId` gets a
 * fresh RFC4122 v4 UUID — that's the dedup handle the mint flow sends
 * to the backend so subsequent mints from this board's lifetime resolve
 * to the same game_source row.
 *
 * **Komi (ledger row 1146):** the root's `RU` is authored as
 * `'Tromp-Taylor'` (see the comment inline below), so its `KM` is
 * authored here too, rather than left absent to fall through to
 * `getKomi`'s bare 6.5 fallback (`engine/util.ts`) — a half-integer
 * value that is not in Tromp-Taylor's own komi domain (integers only).
 * `normalizeKomiForRuleset` (`engine/katago/komi-calibration.ts`) is the
 * single per-ruleset domain function this fact lives in; applying it to
 * the same 6.5 baseline every other ruleset would default to yields the
 * conventional Tromp-Taylor komi of 7.
 */
export function createInitialBoard(): BoardState {
  const rootId = allocateNodeId('root');

  const rootNode: GameNode = {
    id: rootId,
    parent: null,
    children: [],
    activeChildIndex: 0,
    // RU: ['Tromp-Taylor'] — commissioner adjudication on the flagged
    // fresh-board consequence of the ruleset ruling (rulesets-build.md
    // addendum): this authors the root's own RU record at creation
    // time (RulesetName's canonical spelling), it does not coerce any
    // input, so a fresh board resolves with `source: 'ru'` by
    // construction (see `getRulesetResolution` /
    // `normalizeRuleset` in `engine/rulesets.ts`) rather than falling
    // through to the defaulted-Tromp-Taylor path a board with no RU
    // at all would take.
    //
    // KM: authored through `normalizeKomiForRuleset` against the same
    // 'Tromp-Taylor' name above (ledger row 1146) — see the doc comment
    // above this function.
    properties: {
      SZ: ['19'],
      GM: ['1'],
      FF: ['4'],
      RU: ['Tromp-Taylor'],
      KM: [String(normalizeKomiForRuleset(6.5, 'Tromp-Taylor'))],
    },
    move: null,
  };

  return {
    id: asBoardId(generateUUID()),
    rootNodeId: rootId,
    currentNodeId: rootId,
    stones: {},
    captures: { B: 0, W: 0 },
    nodes: { [rootId]: rootNode },
    koPoint: null,
    turn: 'B',
    clientGameId: generateUUID(),
    games: {},
  };
}
