/**
 * src/engine/sgf-loader.ts
 * SGF → BoardState loader: the file-trust boundary (ADR-0002).
 *
 * This module is where untrusted *file* data (a parsed SGF tree)
 * becomes internal `BoardState`. Per the umbrella's file-trust
 * calibration, ADR-0002's UI-input-validation exception does NOT apply
 * here: a corrupt file is not a structurally-impossible UI input, so
 * the boundary refuses malformation loudly rather than coercing it.
 * Two failure classes, two channels:
 *
 *   - Unparseable *geometry* (`SZ`) or a malformed *coordinate*
 *     (`sgfToMove`) → throw (loudness level 3). The throw propagates to
 *     each `loadSgf` caller's existing catch; the two user-facing
 *     callers (`useSgfLoader`, `useReviewSession.loadCard`) surface it
 *     via `pushSystemMessage` (level 4). A board that returns from
 *     `loadSgf` is therefore geometry-clean by construction — post-load
 *     re-readers (`getInitialStones` at analysis time) must NOT re-throw
 *     on it, or the boundary moves to the wrong layer.
 *   - An *illegal move* in an otherwise-loadable file (a move on an
 *     occupied point, a ko violation) → per-node `console.warn` (level
 *     5, prod-visible), skipping that one move. The board still renders
 *     minus the bad move; this matches the in-file `decodeBoardArray`
 *     precedent (`engine/util.ts`) for renderable-but-anomalous data.
 *
 * License: Public Domain (The Unlicense)
 */
import { sgfToMove, getInitialPlayer } from './util';
import { generateUUID } from '../lib/utils';
import { validateMove } from './rules';
import { normalizeLeadingSetup } from './sgf-normalize';
import type { BoardState, GameNode, NodeId, StoneColor, Point } from '../types';
import { measureSgfLoadPhase, type SgfLoadObserver } from './sgf-load-observer';
import { allocateNodeId } from './node-id';
import { makeSgfAstNodeCount, type SgfAstNodeCount } from './sgf-node-counts';

/**
 * Thrown when an SGF's board-size (`SZ`) property is present but
 * unparseable. Distinct from `SgfCoordinateError` (a per-point fault) —
 * a bad `SZ` corrupts the *geometry* every coordinate is interpreted
 * against, so there is no salvageable board to return.
 *
 * Why throw here when `getKomi` falls back to 6.5: komi is a scalar
 * scoring parameter — a wrong default degrades one number and the board
 * is still playable. `SZ` is load-bearing geometry: `NaN` propagates
 * into every `sgfToMove` decode, the stones-map keys, and the rules
 * engine's neighbour arithmetic, producing a board that is structurally
 * corrupt rather than merely mis-scored. Guessing "probably 19" for a
 * file that declared a malformed size is exactly the "recover by
 * guessing what the caller meant" anti-pattern ADR-0002 names.
 */
export class SgfSizeError extends Error {
  readonly raw: string;

  constructor(raw: string) {
    super(`Malformed SGF board size SZ[${raw}] — not a positive integer`);
    this.name = 'SgfSizeError';
    this.raw = raw;
  }
}

/**
 * Parse an SGF `SZ` value into a board size, defaulting to 19 only when
 * the property is *absent*. A present-but-unparseable `SZ` (e.g.
 * `SZ[garbage]`) throws `SgfSizeError` rather than coercing to `NaN` —
 * the absent case is legitimately a default (19×19 is SGF's
 * convention), the malformed case is corrupt file data.
 *
 * SGF also permits non-square `SZ[w:h]`; this loader has only ever
 * modelled square boards (the rest of the engine indexes on a single
 * `size`). A `w:h` value is treated as malformed here rather than
 * silently truncated — surfacing the unsupported shape is the
 * fail-loud move. (If non-square support is ever wanted it is a
 * deliberate feature, not a coercion.)
 */
function parseBoardSize(raw: string | undefined): number {
  if (raw === undefined) return 19;
  const size = parseInt(raw, 10);
  // `parseInt` returns NaN for non-numeric input and tolerates trailing
  // garbage (`parseInt('19:13')` → 19), so guard both: reject NaN /
  // non-positive, and reject any value whose round-trip doesn't match
  // (catches `19:13`, `19x`, ` 19 ` with embedded junk).
  if (!Number.isInteger(size) || size <= 0 || String(size) !== raw.trim()) {
    throw new SgfSizeError(raw);
  }
  return size;
}

interface ParsedSgfNode {
  readonly data: Record<string, string[]>;
  readonly children?: readonly unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringListRecord(value: unknown): value is Record<string, string[]> {
  if (!isRecord(value)) return false;
  return Object.values(value).every(
    values => Array.isArray(values) && values.every(item => typeof item === 'string'),
  );
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** Refine the external parser's untyped output at the engine trust boundary. */
function requireParsedSgfNode(value: unknown): ParsedSgfNode {
  if (!isRecord(value) || !isStringListRecord(value.data)) {
    throw new TypeError('Malformed SGF parser output: expected a node with string-list data.');
  }
  if (value.children !== undefined && !isUnknownArray(value.children)) {
    throw new TypeError('Malformed SGF parser output: node children must be an array.');
  }
  return value.children === undefined
    ? { data: value.data }
    : { data: value.data, children: value.children };
}

function requireParsedSgfRoot(value: unknown): ParsedSgfNode {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError('Malformed SGF parser output: expected a non-empty collection.');
  }
  return requireParsedSgfNode(value[0]);
}

export type SgfAstWitness =
  | { readonly kind: 'not-requested' }
  | { readonly kind: 'measured'; readonly firstGameTreeAstNodeCount: SgfAstNodeCount };

export interface SgfLoadResult {
  readonly board: BoardState;
  readonly astWitness: SgfAstWitness;
}

/**
 * Count the first parsed game tree only when a measurement observer is
 * explicitly supplied. This is a separate traversal, isolated from the
 * production transform and reported as its own phase.
 */
function countFirstGameTreeAstNodes(root: ParsedSgfNode): SgfAstNodeCount {
  let count = 0;
  const pending: ParsedSgfNode[] = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    if (node === undefined) throw new Error('SGF AST witness traversal stack underflow.');
    count += 1;
    for (const child of node.children ?? []) {
      pending.push(requireParsedSgfNode(child));
    }
  }
  return makeSgfAstNodeCount(count);
}

export function loadSgfDetailed(
  sabakiOutput: unknown,
  observer?: SgfLoadObserver,
): SgfLoadResult {
  const nodes: Record<NodeId, GameNode> = {};
  // PERF-INSTRUMENTATION: optional phase boundary for AST transformation; parser-root validation and the engine transform retain one measured phase.
  const { rootId, size, sabakiRoot } = measureSgfLoadPhase(observer, 'ast-to-engine-transform', () => {
    const parsedRoot = requireParsedSgfRoot(sabakiOutput);
    const boardSize = parseBoardSize(parsedRoot.data['SZ']?.[0]);
    const transformedRootId = transform(
      parsedRoot,
      null,
      nodes,
      boardSize,
    );
    return { rootId: transformedRootId, size: boardSize, sabakiRoot: parsedRoot };
  });
  // PERF-INSTRUMENTATION: AST witness traversal is opt-in with the observer and separately timed; ordinary file loads do not count or revisit AST nodes.
  const astWitness: SgfAstWitness = observer === undefined
    ? { kind: 'not-requested' }
    : {
        kind: 'measured',
        firstGameTreeAstNodeCount: measureSgfLoadPhase(
          observer,
          'ast-structural-witness',
          () => countFirstGameTreeAstNodes(sabakiRoot),
        ),
      };

  // 0. Make the root the single home of the initial position (ADR-0000
  // display/analysis-divergence class — see `sgf-normalize.ts`). Must
  // run before `hydrate` and before `getInitialPlayer` below, so the
  // projection and every root-only engine reader see the same data.
  // Each data-changing step is recorded prod-visibly (ADR-0002 level 5).
  // PERF-INSTRUMENTATION: optional phase boundary for leading setup normalization; no clock/sampling occurs when observer is absent.
  const normalizationNotices = measureSgfLoadPhase(
    observer,
    'leading-setup-normalization',
    () => normalizeLeadingSetup(nodes, rootId),
  );
  for (const notice of normalizationNotices) {
    console.info(`[SgfLoader] normalised (${notice.kind}): ${notice.detail}`);
  }

  // 1. Calculate the entire tree's deltas
  // PERF-INSTRUMENTATION: optional phase boundary for full graph hydration; no clock/sampling occurs when observer is absent.
  measureSgfLoadPhase(observer, 'full-graph-hydration', () =>
    hydrate(rootId, nodes, {}, null, size),
  );

  // 2. Create the base state. Each loadSgf call mints a fresh
  // clientGameId — two loads of the same SGF produce two distinct
  // game-source groupings on the backend, matching user intent ("I
  // re-imported the file, treat it as a separate session"). The
  // `sourceFileName` field is populated by useSgfLoader after this
  // call returns, since the filename is a File-API artifact the
  // engine layer doesn't see.
  // All required BoardState fields populated up-front; the prior
  // `as unknown as BoardState` cast was hiding (after schema 52)
  // the `games` field — the missing `games`
  // surfaced as a runtime "can't convert undefined to object"
  // when a freshly-loaded board flowed into App.vue's
  // `activeBoardGameHeadIds` computed.
  const state: BoardState = {
    id: generateUUID() as unknown as BoardState['id'], // BoardId is UUID-shaped (migration 24 → 25)
    rootNodeId: rootId, // already branded: `transform` mints NodeId at its single id-construction site
    stones: {},
    captures: { B: 0, W: 0 },
    currentNodeId: rootId,
    nodes,
    koPoint: null,
    turn: 'B', // placeholder — overwritten immediately below via getInitialPlayer
    clientGameId: generateUUID(),
    games: {},
  };

  // Root `PL[W]` (the handicap affordance's own write, `engine/
  // handicap.ts::applyHandicap`, and any other SGF authored with an
  // explicit starting player) overrides the ordinary Black-first
  // default. Absent `PL`, `getInitialPlayer` falls back to 'B',
  // matching every board this codebase creates without a handicap.
  state.turn = getInitialPlayer(state);

  // 3. Project root setup stones (AB/AW on the root node) into the board.
  const rootNode = nodes[rootId];
  if (rootNode.delta?.setupOverwritten) {
    for (const posKey of Object.keys(rootNode.delta.setupOverwritten)) {
      const [x, y] = posKey.split(',').map(Number);
      const sgf = String.fromCharCode(97 + x) + String.fromCharCode(97 + (size - 1 - y));
      if (rootNode.properties.AB?.includes(sgf)) state.stones[posKey] = 'B';
      else if (rootNode.properties.AW?.includes(sgf)) state.stones[posKey] = 'W';
    }
  }

  return { board: state, astWitness };
}

/** Backwards-compatible board-only projection for existing engine consumers. */
export function loadSgf(sabakiOutput: unknown, observer?: SgfLoadObserver): BoardState {
  return loadSgfDetailed(sabakiOutput, observer).board;
}

function transform(
  sabakiNode: ParsedSgfNode,
  parentId: NodeId | null,
  nodes: Record<NodeId, GameNode>,
  size: number,
): NodeId {
  // ADR-0003 band boundary: this Band-3 transform asks the sole production
  // NodeId allocator for a root/child identity. The session-wide sequence
  // prevents cross-board aliasing; the occupied-key guard protects retained
  // legacy graph entries before insertion into this board's node map.
  const id = allocateNodeId(parentId === null ? 'root' : 'node', candidate =>
    Object.hasOwn(nodes, candidate),
  );
  const props = sabakiNode.data;

  let move = null;
  if (props.B) move = sgfToMove(props.B[0], 'B', size);
  else if (props.W) move = sgfToMove(props.W[0], 'W', size);

  // This mutable builder alias remains local to SGF loading. GameNode exposes
  // the completed edge collection as readonly when the rooted graph is returned.
  const children: NodeId[] = [];
  const node: GameNode = {
    id,
    parent: parentId,
    children,
    activeChildIndex: 0,
    properties: props,
    move
  };

  nodes[id] = node;

  if (sabakiNode.children) {
    for (const child of sabakiNode.children) {
      const childId = transform(requireParsedSgfNode(child), id, nodes, size);
      children.push(childId);
    }
  }

  return id;
}

function hydrate(
  nodeId: NodeId,
  nodes: Record<NodeId, GameNode>,
  stones: Record<string, StoneColor>,
  koPoint: Point | null,
  size: number
) {
  const node = nodes[nodeId];
  if (!node) return;

  let nextStones = { ...stones };
  let nextKo: Point | null = null;
  const setupOverwritten: Record<string, StoneColor | null> = {};

  const processSetup = (coords: string[] | undefined, color: StoneColor | null) => {
    if (!coords) return;
    for (const sgfCoord of coords) {
      const move = sgfToMove(sgfCoord, 'B', size); 
      const key = `${move.x},${move.y}`;
      if (!(key in setupOverwritten)) {
        setupOverwritten[key] = stones[key] ?? null;
      }
      if (color) nextStones[key] = color;
      else delete nextStones[key];
    }
  };

  processSetup(node.properties.AB, 'B');
  processSetup(node.properties.AW, 'W');
  processSetup(node.properties.AE, null);

  let captures: string[] = [];
  if (node.move && node.move.type === 'place') {
    const result = validateMove(nextStones, koPoint, node.move.color, node.move.x, node.move.y, size);
    if (result.ok) {
      captures = result.captures;
      nextStones[`${node.move.x},${node.move.y}`] = node.move.color;
      for (const capKey of captures) delete nextStones[capKey];
      nextKo = result.newKoPoint;
    } else {
      // Prod-visible (ADR-0002 level 5): the prior `import.meta.env.DEV`
      // gate meant production silently dropped illegal moves from loaded
      // files. The notice now fires in every environment so the
      // anomaly is recorded where it is retrievable (DevTools console).
      // Per-node detail is kept deliberately — node id, coordinate, and
      // the rules-engine reason — rather than collapsing to a bare count:
      // ADR-0002 Revisit-when #2 warns that aggregating distinct
      // anomalies into one message loses the specificity that makes the
      // record actionable. The move is skipped, not coerced; the board
      // still renders minus this move (the renderable-but-anomalous
      // class, as with `decodeBoardArray` in engine/util.ts).
      console.warn(
        `[SgfLoader] illegal move skipped at node=${nodeId} ` +
        `(${node.move.x},${node.move.y}, ${node.move.color}) — ${result.reason ?? 'rejected by rules engine'}`,
      );
    }
  }

  node.delta = { captures, setupOverwritten, prevKoPoint: koPoint, newKoPoint: nextKo };

  for (const childId of node.children) {
    hydrate(childId, nodes, nextStones, nextKo, size);
  }
}
