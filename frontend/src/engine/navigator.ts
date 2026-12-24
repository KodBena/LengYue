/**
 * src/engine/navigator.ts
 * LCA-based tree traversal with setup and capture tracking.
 * Strictly typed with NodeId and BoardId.
 * License: Public Domain (The Unlicense)
 */

import type { BoardState, GameNode, NodeDelta, NodeId, RootToCurrentPath, RootedPath } from '../types';
import { getActiveVariationPath } from './util';
import { navigateToInTree, type DeltaApplier, type TreeNavigationPort } from './tree-navigation';

/**
 * Walks `targetId` back to root via `parent` and returns the lineage
 * root → target as `RootToCurrentPath` — a mint site for that brand
 * (the other is `rootToCurrentPrefix` below). The position is an
 * explicit parameter by design: "current" in the brand name is the
 * canonical role (the cursor is the usual target), not a hidden read
 * of cursor state. For the active line as a whole (root → leaf), use
 * `getActiveVariationPath` (`engine/util.ts`) — confusing the two
 * shapes is the bug class the brands exist to close (rationale at the
 * declarations in `src/types/game.ts`).
 */
export function getPath(nodes: Record<NodeId, GameNode>, targetId: NodeId): RootToCurrentPath {
  const path: NodeId[] = [];
  let curr: NodeId | null = targetId;
  while (curr) {
    path.unshift(curr);
    curr = nodes[curr].parent;
  }
  // Brand mint, justified: the walk collected `targetId`'s lineage back
  // to root, so `path` is root→target by construction.
  return path as RootToCurrentPath;
}

/**
 * Named re-brand for the prefix of a root-anchored line: the slice of
 * `path` up to and including `indexInclusive` is by construction a
 * root → position path for the node at that index. Array operations
 * (`slice` here) erase the path brands, so this conversion is the
 * sanctioned way to derive a `RootToCurrentPath` from a wider line —
 * an inline `as` at the call site would be the silent widening the
 * brands exist to forbid. The caller owns the claim that
 * `path[indexInclusive]` is the position it means to act at.
 */
export function rootToCurrentPrefix(path: RootedPath, indexInclusive: number): RootToCurrentPath {
  // Brand mint, justified: a prefix of a root-anchored path ending at a
  // named index is root→that-position by construction.
  return path.slice(0, indexInclusive + 1) as RootToCurrentPath;
}

const goTreeNavigationPort: TreeNavigationPort<BoardState, NodeId, GameNode, NodeDelta> = {
  currentNodeId: state => state.currentNodeId,
  pathTo: (state, nodeId) => getPath(state.nodes, nodeId),
  nodeAt: (state, nodeId) => state.nodes[nodeId],
  parentId: node => node.parent,
  childIds: node => node.children,
  deltaFor: node => node.delta ?? null,
  setActiveChildIndex: (node, index) => { node.activeChildIndex = index; },
  setCurrentNodeId: (state, nodeId) => { state.currentNodeId = nodeId; },
  rememberDescendant: (state, ancestorId, targetId) => {
    state.nodes[ancestorId].lastVisitedDescendant = targetId;
  },
};

const goDeltaApplier: DeltaApplier<BoardState, GameNode, NodeDelta, number> = {
  undo(state, delta, node) {
    if (node.move?.type === 'place') {
      delete state.stones[`${node.move.x},${node.move.y}`];
      const enemyColor = node.move.color === 'B' ? 'W' : 'B';
      for (const capKey of delta.captures) {
        state.stones[capKey] = enemyColor;
        state.captures[node.move.color] -= 1;
      }
    }

    for (const [posKey, prevColor] of Object.entries(delta.setupOverwritten ?? {})) {
      if (prevColor === null) delete state.stones[posKey];
      else state.stones[posKey] = prevColor;
    }

    state.koPoint = delta.prevKoPoint;
    state.turn = node.move ? node.move.color : state.turn;
  },

  prepare(state) {
    return parseInt(state.nodes[state.rootNodeId].properties['SZ']?.[0] ?? '19', 10);
  },

  redo(state, delta, node, boardSize) {
    for (const posKey of Object.keys(delta.setupOverwritten ?? {})) {
      const [x, y] = posKey.split(',').map(Number);
      const sgfCoord = String.fromCharCode(97 + x) + String.fromCharCode(97 + (boardSize - 1 - y));

      if (node.properties.AB?.includes(sgfCoord)) state.stones[posKey] = 'B';
      else if (node.properties.AW?.includes(sgfCoord)) state.stones[posKey] = 'W';
      else if (node.properties.AE?.includes(sgfCoord)) delete state.stones[posKey];
    }

    if (node.move) {
      const { x, y, color, type } = node.move;
      if (type === 'place') {
        state.stones[`${x},${y}`] = color;
        for (const capKey of delta.captures) {
          delete state.stones[capKey];
          state.captures[color] += 1;
        }
      }
      state.turn = color === 'B' ? 'W' : 'B';
    }

    state.koPoint = delta.newKoPoint;
  },
};

/** Go-board adapter over the domain-neutral tree traversal. */
export function navigateTo(state: BoardState, targetNodeId: NodeId): void {
  navigateToInTree(state, targetNodeId, goTreeNavigationPort, goDeltaApplier);
}

/**
 * Outcome of relocating a cursor to a fork's mainline position.
 * Missing nodes and non-forks are explicit refusals, not accidental
 * navigation into another board's NodeId namespace.
 */
export type MainlineForkNavigationResult =
  | { readonly kind: 'relocated'; readonly forkNodeId: NodeId }
  | { readonly kind: 'missing-node'; readonly forkNodeId: NodeId }
  | { readonly kind: 'not-a-fork'; readonly forkNodeId: NodeId };

/**
 * Relocate to a fork and select its mainline continuation as one engine
 * operation. navigateTo updates ancestor selections, but deliberately
 * leaves the destination node's own activeChildIndex alone; doing both here
 * closes the collapse -> Next/End -> hidden-variation re-open sequence.
 *
 * The supplied BoardState is the ownership boundary. Callers must select it
 * by BoardId before invoking this operation; NodeIds are board-local.
 */
export function navigateToMainlineAtFork(
  state: BoardState,
  forkNodeId: NodeId,
): MainlineForkNavigationResult {
  const fork = state.nodes[forkNodeId];
  if (!fork) return { kind: 'missing-node', forkNodeId };
  if (fork.children.length < 2) return { kind: 'not-a-fork', forkNodeId };

  fork.activeChildIndex = 0;
  navigateTo(state, forkNodeId);
  return { kind: 'relocated', forkNodeId };
}

/**
 * Walk from `nodeId` upward via `parent` — starting the fork test at
 * `nodeId`'s PARENT, never at `nodeId` itself — to the nearest ANCESTOR
 * with more than one child: the fork `navigateVariation` and
 * `navigateToggleMainLine` both act on. Returns `null` when no ancestor
 * from `nodeId`'s parent up to the root has more than one child (no
 * fork exists to switch at anywhere on the path).
 *
 * 2026-08-06 nav-algebra fix (ledger rows 483/494/497): the prior
 * self-then-ancestor walk tested `nodeId.children.length > 1` on
 * iteration 1, before ever considering an ancestor. That conflates two
 * different questions — "which sibling-line am I in, and what are its
 * neighbours?" (the BREADTH frame `navigateVariation` /
 * `navigateToggleMainLine` need, always answered by an ancestor fork)
 * versus "do I, right here, have more than one way to go deeper?" (a
 * DEPTH fact about the node's own children, irrelevant to a breadth
 * operator, already `navigateNext`'s job). Any node that is
 * simultaneously (i) a branch head chosen at some ancestor fork and
 * (ii) itself a fork got exclusively the depth-frame answer under the
 * old walk — the ancestor fork the breadth operator actually needed
 * was never reached. Starting the test at `nodeId.parent` instead
 * forecloses the self-vs-ancestor ambiguity structurally: a node that
 * is itself a fork no longer masquerades as its own breadth frame.
 * This still generalizes both primitives to fire from anywhere in the
 * current line, not only from a fork's immediate child (the maintainer
 * veto's "switch from anywhere" requirement) — the nearest ANCESTOR
 * fork is the natural reading, unchanged from before; only the
 * self-test that used to run first is gone.
 *
 * Full diagnosis, truth table, and the adjudicated algebra (L1-L5):
 * `.claude/dispatch-reports/nav-algebra-diagnosis.md`.
 */
function findNearestFork(state: BoardState, nodeId: NodeId): GameNode | null {
  let node = state.nodes[nodeId];
  for (;;) {
    if (!node.parent) return null;
    node = state.nodes[node.parent];
    if (node.children.length > 1) return node;
  }
}

/**
 * Outcome of a `navigateVariation` / `navigateToggleMainLine` call.
 * `ok: true` means the cursor moved to a sibling line; `ok: false`
 * names WHY the operation was a no-op — L4 (identity-with-feedback,
 * see the diagnosis) requires every no-op to be loud and to name its
 * reason, never a bare silent `return`. Deliberately a plain return
 * value, not a thrown error or a direct `pushSystemMessage` call from
 * this module: `navigator.ts` is Tier-1 pure logic (no DOM, no
 * services, no fakes — `frontend/tests/CLAUDE.md`), so it reports the
 * fact and leaves surfacing it to the caller. Every existing
 * `pushSystemMessage` call site in this codebase lives in a
 * composable, a service, or a component — never in `src/engine/` —
 * and `useNavigation.ts`'s `variation`/`toggleMainLine` wrappers are
 * where this outcome is turned into a user-visible system message,
 * mirroring `sgf-loader.ts`'s throw-then-`pushSystemMessage`-at-the-
 * caller precedent (see that file's header comment) for the analogous
 * "pure engine signals, composable surfaces" split.
 */
export type BranchSwitchOutcome =
  | { ok: true }
  | { ok: false; reason: 'no-fork' | 'out-of-range' };

/**
 * True iff `nodeId` is `ancestorId` itself or a descendant of it,
 * walked via `parent`. The validity check `resolveBranchTarget` uses
 * to confirm a remembered node still belongs to the subtree it claims
 * to.
 */
function isWithinSubtree(state: BoardState, nodeId: NodeId, ancestorId: NodeId): boolean {
  let curr: NodeId | null = nodeId;
  while (curr) {
    if (curr === ancestorId) return true;
    curr = state.nodes[curr]?.parent ?? null;
  }
  return false;
}

/**
 * Resolve the node a switch onto `branchHead` (a fork's child — the
 * root of one branch) should actually land the cursor on: the
 * branch's remembered cursor position (`GameNode.lastVisitedDescendant`)
 * when one exists, is still present in `state.nodes` (not pruned), and
 * is still genuinely within `branchHead`'s own subtree — the invariant
 * a stale or cross-subtree memory would otherwise violate silently.
 * Falls back to `branchHead` itself (the branch's own head node) in
 * every other case, loudly: a `console.warn` names the fork and the
 * dangling id so a pruned-and-still-referenced remembered node is
 * visible rather than silently sending the cursor to the wrong place
 * (ADR-0002 fail-loudly). Never-visited branches (no memory recorded
 * yet) take this same fallback path with no warning — that is the
 * expected, non-exceptional case.
 *
 * Single home for the restore semantics (ADR-0012 P1): both
 * `navigateVariation` and `navigateToggleMainLine` call this — and
 * only this — to decide where a branch switch lands, so the "restore
 * the actual last node" behavior cannot drift between the two
 * primitives.
 */
function resolveBranchTarget(state: BoardState, branchHead: GameNode): NodeId {
  const remembered = branchHead.lastVisitedDescendant;
  if (remembered === undefined) return branchHead.id;

  const rememberedNode: GameNode | undefined = state.nodes[remembered];
  if (!rememberedNode || !isWithinSubtree(state, remembered, branchHead.id)) {
    console.warn(
      `[navigator] branch-head memory for fork child ${branchHead.id} pointed at ` +
      `${remembered}, which no longer exists in that subtree (pruned?) — falling back ` +
      `to the branch head.`,
    );
    return branchHead.id;
  }
  return remembered;
}

/**
 * The one primitive `navigateVariation` and `navigateToggleMainLine`
 * both route through to actually perform a branch switch, once each
 * has picked `fork` and `targetIdx` by its own selection rule (see
 * their docstrings for how those rules differ). Restores
 * `fork.children[targetIdx]`'s remembered cursor node via
 * `resolveBranchTarget` rather than always landing on the immediate
 * child — the maintainer veto's core fix, applied exactly once so it
 * cannot diverge between the two call sites (ADR-0012 P1: no three
 * parallel implementations).
 */
function switchToBranch(state: BoardState, fork: GameNode, targetIdx: number): void {
  const branchHead = state.nodes[fork.children[targetIdx]];
  navigateTo(state, resolveBranchTarget(state, branchHead));
}

export function navigateNext(state: BoardState) {
  const curr = state.nodes[state.currentNodeId];
  if (curr.children.length > 0) {
    const nextId = curr.children[curr.activeChildIndex] ?? curr.children[0];
    navigateTo(state, nextId);
  }
}

export function navigatePrev(state: BoardState) {
  const curr = state.nodes[state.currentNodeId];
  if (curr.parent) navigateTo(state, curr.parent);
}

/**
 * Move to the adjacent sibling branch at the nearest ANCESTOR fork
 * (never self — see `findNearestFork`), ordered by child index,
 * clamping at the ends (no-op past the first/last sibling; this
 * preserves the primitive's pre-existing convention, the "or clamping
 * per existing convention" half of the maintainer's veto —
 * `navigateToggleMainLine`'s wrap-on-first-use is a distinct,
 * intentional convention for the toggle reading, not something this
 * primitive inherits). "Adjacent" is relative to the fork's
 * `activeChildIndex`, which always names the branch the current
 * node's path actually descends through — `navigateTo`'s forward-
 * replay loop keeps every ancestor's `activeChildIndex` in sync with
 * `currentNodeId` on every call, so no separate indexOf search is
 * needed even when `state.currentNodeId` sits deep inside that branch
 * rather than at its immediate child.
 *
 * Restores the target branch's remembered cursor node via
 * `switchToBranch` (the shared primitive `navigateToggleMainLine` also
 * routes through) rather than always landing on the branch's immediate
 * child — the maintainer veto's core fix, applied identically here.
 *
 * Returns a `BranchSwitchOutcome` (L4): `{ ok: false, reason: 'no-fork' }`
 * when no ancestor fork exists on the path to root; `{ ok: false,
 * reason: 'out-of-range' }` when `direction` steps past the first/last
 * sibling at the fork that WAS found. Both are no-ops on `state` —
 * the cursor and every reactive field it touches are left exactly as
 * they were — but the caller is expected to surface the `false` case
 * loudly (never a silent `return`; `useNavigation.ts`'s `variation`
 * wrapper is the current caller and does this via `pushSystemMessage`).
 */
export function navigateVariation(state: BoardState, direction: number): BranchSwitchOutcome {
  const fork = findNearestFork(state, state.currentNodeId);
  if (!fork) return { ok: false, reason: 'no-fork' };
  const targetIdx = fork.activeChildIndex + direction;
  if (targetIdx < 0 || targetIdx >= fork.children.length) {
    return { ok: false, reason: 'out-of-range' };
  }
  switchToBranch(state, fork, targetIdx);
  return { ok: true };
}

/**
 * Toggle the active line at the nearest ANCESTOR fork (never self —
 * see `findNearestFork`), so this fires from anywhere in the line, not
 * only from a fork's immediate child — between the two most recently
 * distinct branches taken there. The "switch to the nearest
 * alternative branch (uncle/cousin) and back" keybinding semantics
 * (`nav.toggleMainLine`). Shares `findNearestFork`'s parent-first walk
 * and `switchToBranch`'s landing rule EXACTLY with `navigateVariation`
 * (maintainer's binding "toggle and previous/next-variation share
 * EXACT same semantics" ruling) — only the target-index selection
 * policy differs (plain ±1 there, two-value toggle memory here).
 *
 * At the fork, picks the target branch by a plain advance-by-one,
 * wrapping (`(currentIdx + 1) % fork.children.length`) on first use —
 * there is no "other" to return to yet — or the last-remembered "other"
 * branch on a repeat press at the same fork; then restores that
 * branch's remembered cursor node via the shared `switchToBranch`
 * primitive (`navigateVariation` routes through the same primitive) —
 * the exact node the cursor last occupied in that branch, not always
 * its immediate child (2026-08-06 branch-switch-semantics veto: the
 * prior "always land on the immediate child" behavior was the defect
 * this function existed to fix). No-ops when no node from the current
 * position up to the root has more than one child (no fork exists to
 * toggle anywhere on the path).
 *
 * `memory` is keyed `${state.id}::${forkNodeId}` — `NodeId`s are
 * board-local and can collide across boards (see `IDENTIFIERS.md`),
 * so the key must carry the board id; `state.id` supplies it. Each
 * entry records the branch index the toggle switched FROM, so the
 * next press at the SAME fork returns to it — a true two-value
 * toggle between the two most recent choices, not a cycle through
 * every sibling (that's `navigateVariation`'s job, one level only).
 * This memory is deliberately separate from `GameNode.lastVisitedDescendant`
 * (`types/game.ts`): the former is this operation's own two-value
 * toggle history (which branch did the LAST toggle come from), the
 * latter is the per-branch cursor-position fact every navigation
 * write-throughs regardless of which primitive moved the cursor.
 * `navigateVariation`'s plain step doesn't touch this Map — only a
 * toggle press has a "came from" to remember.
 * Caller owns the `Map`'s lifetime (module-scope in
 * `useNavigation.ts`, shared across every `useNavigation()` call site
 * so the toggle history is per-board-per-fork, not per-caller; that
 * module also registers a `closeBoard` teardown handler that drops
 * every entry keyed to the closing board — see its
 * `nav:clear-toggle-memory` registration).
 *
 * Returns a `BranchSwitchOutcome` (L4), the same contract
 * `navigateVariation` returns: `{ ok: false, reason: 'no-fork' }` when
 * no ancestor fork exists on the path to root (toggle's only no-op
 * case — its target-index selection always wraps into range once a
 * fork is found, unlike `navigateVariation`'s clamped step). The
 * caller is expected to surface a `false` outcome loudly, same as
 * `navigateVariation`'s.
 */
export function navigateToggleMainLine(state: BoardState, memory: Map<string, number>): BranchSwitchOutcome {
  const fork = findNearestFork(state, state.currentNodeId);
  if (!fork) return { ok: false, reason: 'no-fork' };

  const key = `${state.id}::${fork.id}`;
  const currentIdx = fork.activeChildIndex;
  const rememberedIdx = memory.get(key);
  const targetIdx = rememberedIdx !== undefined && rememberedIdx !== currentIdx
    ? rememberedIdx
    : (currentIdx + 1) % fork.children.length;
  memory.set(key, currentIdx);
  switchToBranch(state, fork, targetIdx);
  return { ok: true };
}

/**
 * Find the active-path node closest to current where a move
 * placed a stone at the clicked vertex (x, y). Searches backward
 * first — the "where did this stone come from?" reading — then
 * forward to handle empty intersections the active path will play
 * later. Returns null when (x, y) is never played on the active
 * path's move sequence.
 *
 * Notes:
 *   - A stone placed at index N and later captured at N+k leaves
 *     (x, y) visually empty for currentIdx > N+k. Backward search
 *     still returns N (the placement) — the user sees the move
 *     that placed the now-captured stone and can step forward to
 *     observe the capture.
 *   - The active path is the user-selected line via
 *     `navigateVariation`; this helper does not search sibling
 *     variations.
 *   - Root setup stones (AB / AW properties for handicap and
 *     problem-position imports) are not currently in the search
 *     domain. Adding them is a single conditional on the root
 *     node + the SGF-coord encoding navigator's setup-stone path
 *     already uses, when a handicap use case surfaces.
 */
export function findPlacementOnActivePath(
  state: BoardState,
  x: number,
  y: number,
): NodeId | null {
  const path = getActiveVariationPath(state);
  if (path.length === 0) return null;
  const currentIdx = path.indexOf(state.currentNodeId);
  if (currentIdx === -1) return null;

  function isPlacementAt(nodeId: NodeId): boolean {
    const node = state.nodes[nodeId];
    if (!node) return false;
    return node.move?.type === 'place'
        && node.move.x === x
        && node.move.y === y;
  }

  // Backward — inclusive of current so shift-clicking the
  // current-move's own vertex resolves to current (a coherent
  // no-op rather than a fall-through to a forward search).
  for (let i = currentIdx; i >= 0; i--) {
    if (isPlacementAt(path[i])) return path[i];
  }
  // Forward — empty intersection the active path will play later.
  for (let i = currentIdx + 1; i < path.length; i++) {
    if (isPlacementAt(path[i])) return path[i];
  }
  return null;
}
