/**
 * src/engine/sgf-normalize.ts
 * Load-time normalisation of the SGF *initial position*: makes the ROOT
 * node the single home of "the board before the first move".
 *
 * ─── Why this exists (ADR-0000, Rule 2) ──────────────────────────────
 * The initial position used to have two independent projections:
 *   - the loader's `hydrate` applies `AB`/`AW`/`AE` on ANY node, so the
 *     board DISPLAYS a handicap whose `AB` sits in the first child node;
 *   - every engine-facing reader (`getInitialStones`, `getInitialPlayer`
 *     → KataGo `initialStones`/`initialPlayer`, play-from-position,
 *     komi calibration) reads the ROOT only.
 * An SGF that carries `AB` in a leading move-less node (Fox/FoxWQ
 * exports do: root = game info, node 1 = `;AB[pd][dp][dd]`, node 2 =
 * White's first move) therefore rendered correctly and analysed on an
 * empty board — KataGo reported `Illegal move N` once a capture that
 * depended on a handicap stone was replayed. Display/analysis
 * divergence is the class; one normalised root is the type-level
 * answer: after `normalizeLeadingSetup` the root owns the whole initial
 * position, so every root-only reader is correct by construction.
 *
 * Closure statement (ADR-0000 Amendment 2026-07-02):
 *   - Invariant: for a loaded board, the position the UI shows before
 *     the first move equals the position every engine-facing reader
 *     derives from the root.
 *   - Universe covered: `AB`/`AW` and `PL`, in the chain of single-child
 *     move-less nodes directly under the root; all root-only readers
 *     (analysis-service ×2, usePlayFromPosition, useKomiCalibration)
 *     inherit the fix because the data, not each reader, is normalised.
 *   - Deliberately NOT covered (named, not silent): a leading node that
 *     also carries `AE` or any non-setup property (left in place — the
 *     existing `pathHasMidTreeSetup` warning keeps firing for it); a
 *     root with several children (hoisting from one variation would
 *     change the others); setup after a real move (out of scope per
 *     `getInitialStones`' own contract); a point already set in the
 *     root (a conflict is not guessed at); komi scaling (separate
 *     value heuristic, tracked on the issue).
 *
 * Type-only imports: this module is pure data-in/data-out and carries
 * no runtime dependency.
 *
 * License: Public Domain (The Unlicense)
 */

import type { GameNode, NodeId } from '../types';

/** Properties a leading node may carry and still be hoisted losslessly. */
const HOISTABLE_KEYS = new Set(['AB', 'AW', 'PL']);

/**
 * One data-changing step the normaliser took, for the loader's
 * prod-visible record (ADR-0002 level 5).
 */
export interface SgfNormalizationNotice {
  readonly kind: 'hoisted-leading-setup' | 'inferred-first-player';
  readonly detail: string;
}

function isMovelessSetupOnlyNode(node: GameNode): boolean {
  if (node.move) return false;
  const keys = Object.keys(node.properties);
  if (keys.length === 0) return false;
  if (!keys.every(k => HOISTABLE_KEYS.has(k))) return false;
  // At least one of AB/AW — a lone PL node is not "setup" worth hoisting.
  return keys.includes('AB') || keys.includes('AW');
}

function setupPoints(props: Record<string, string[]>): Set<string> {
  return new Set([...(props.AB ?? []), ...(props.AW ?? [])]);
}

/**
 * Hoists `AB`/`AW` (and `PL`) from the leading chain of single-child,
 * move-less, setup-only nodes into the root, splicing the emptied nodes
 * out of the tree, then infers `PL[W]` for a handicap-shaped game whose
 * first move is White's and whose root carries no `PL`.
 *
 * Mutates `nodes` — the loader calls this exactly once, between
 * `transform` (which builds the map) and `hydrate` (which projects
 * stones), before the map is published as a `BoardState`. Idempotent: a
 * second call finds nothing left to hoist and nothing to infer.
 */
export function normalizeLeadingSetup(
  nodes: Record<NodeId, GameNode>,
  rootId: NodeId,
): SgfNormalizationNotice[] {
  const notices: SgfNormalizationNotice[] = [];
  const root = nodes[rootId];
  if (!root) return notices;

  let rootProps: Record<string, string[]> = { ...root.properties };
  let hoistedStones = 0;
  const occupied = setupPoints(rootProps);

  // Walk the chain: root has exactly one child, that child is a
  // setup-only move-less node. Re-read `root.children` each pass because
  // a splice rewires it.
  for (;;) {
    if (root.children.length !== 1) break;
    const child = nodes[root.children[0]];
    if (!child || !isMovelessSetupOnlyNode(child)) break;

    const childPoints = [...(child.properties.AB ?? []), ...(child.properties.AW ?? [])];
    if (childPoints.some(p => occupied.has(p))) break; // conflict: don't guess
    if (new Set(childPoints).size !== childPoints.length) break; // AB/AW overlap inside the node

    for (const key of ['AB', 'AW'] as const) {
      const add = child.properties[key];
      if (add?.length) rootProps[key] = [...(rootProps[key] ?? []), ...add];
    }
    if (child.properties.PL && !rootProps.PL) rootProps.PL = child.properties.PL;
    for (const p of childPoints) occupied.add(p);
    hoistedStones += childPoints.length;

    // Splice the (now empty) node out: its children become the root's.
    root.children = [...child.children];
    root.activeChildIndex = child.activeChildIndex; // keep the remembered branch choice
    for (const gcId of child.children) {
      const gc = nodes[gcId];
      if (gc) nodes[gcId] = { ...gc, parent: rootId };
    }
    delete nodes[child.id];
  }

  if (hoistedStones > 0) {
    notices.push({
      kind: 'hoisted-leading-setup',
      detail: `moved ${hoistedStones} setup stone(s) from leading node(s) into the root`,
    });
  }

  // Infer the starting player for a handicap-shaped game: Black setup
  // stones, no White setup, no PL, first real move is White's. (Moves
  // carry their own colour, so this only fixes the turn-0 position —
  // `initialPlayer` on the wire and `BoardState.turn`.)
  if (!rootProps.PL && (rootProps.AB?.length ?? 0) > 0 && !(rootProps.AW?.length)) {
    const first = firstMoveColor(nodes, root);
    if (first === 'W') {
      rootProps = { ...rootProps, PL: ['W'] };
      notices.push({
        kind: 'inferred-first-player',
        detail: 'root has Black setup stones and White moves first; set PL[W]',
      });
    }
  }

  nodes[rootId] = { ...root, properties: rootProps };
  return notices;
}

/** Colour of the first real move along the active variation, or null. */
function firstMoveColor(nodes: Record<NodeId, GameNode>, root: GameNode): 'B' | 'W' | null {
  let curr: GameNode | undefined = root;
  const seen = new Set<NodeId>();
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    if (curr.move) return curr.move.color;
    if (curr.children.length === 0) return null;
    curr = nodes[curr.children[curr.activeChildIndex] ?? curr.children[0]];
  }
  return null;
}
