/**
 * src/engine/sgf-load-witness.ts
 *
 * Stable, content-minimising graph witnesses shared by Node and browser runs.
 * Random NodeIds and free-text SGF properties are deliberately excluded.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BoardState, GameNode, NodeId } from '../types';
import { makeEngineNodeCount, makeSgfAstNodeCount, type EngineNodeCount, type SgfAstNodeCount } from './sgf-node-counts';

export interface EngineGraphWitness {
  readonly engineNodeCount: EngineNodeCount;
  readonly mainLineMoveCount: number;
  readonly mainLineNodeCount: number;
  readonly variationNodeCount: number;
  readonly branchingNodeCount: number;
  readonly fanOutDistribution: Readonly<Record<string, number>>;
  readonly maximumDepth: number;
  readonly moveNodeCount: number;
  readonly setupOnlyNodeCount: number;
  readonly otherNodeCount: number;
  readonly structuralChecksum: string;
}

export interface SgfGraphWitness extends EngineGraphWitness {
  /** Syntactic node count before loader normalization; not an engine-node count. */
  readonly firstGameTreeAstNodeCount: SgfAstNodeCount;
}

function canonicalNodeToken(node: GameNode): string {
  const move = node.move
    ? `${node.move.type}:${node.move.color}:${node.move.x}:${node.move.y}`
    : '-';
  const properties = ['AB', 'AW', 'AE', 'PL', 'SZ']
    .map(key => {
      const values = node.properties[key];
      return values ? `${key}=${[...values].sort().join(',')}` : '';
    })
    .filter(Boolean)
    .join(';');
  return `${move}|a=${node.activeChildIndex}|c=${node.children.length}|${properties}\n`;
}

function fnv1a64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Witness the normalized engine graph without inventing a parser-layer count.
 * This is the correct boundary for SPA scenarios whose board already exists
 * and whose SGF AST has intentionally been discarded.
 */
export function getEngineGraphWitness(board: BoardState): EngineGraphWitness {
  const root = board.nodes[board.rootNodeId];
  if (!root) throw new Error('Engine graph witness: BoardState root node is missing.');

  const visited = new Set<NodeId>();
  const fanOut: Record<string, number> = {};
  const stack: Array<{ readonly id: NodeId; readonly depth: number }> = [
    { id: board.rootNodeId, depth: 0 },
  ];
  let maximumDepth = 0;
  let branchingNodeCount = 0;
  let moveNodeCount = 0;
  let setupOnlyNodeCount = 0;
  let otherNodeCount = 0;
  let canonicalGraph = '';

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) throw new Error('Engine graph witness: traversal stack underflow.');
    if (visited.has(current.id)) {
      throw new Error(`Engine graph witness: cycle or shared child at ${current.id}.`);
    }
    const node = board.nodes[current.id];
    if (!node) throw new Error(`Engine graph witness: missing child node ${current.id}.`);
    visited.add(current.id);
    maximumDepth = Math.max(maximumDepth, current.depth);
    const childCount = node.children.length;
    fanOut[String(childCount)] = (fanOut[String(childCount)] ?? 0) + 1;
    if (childCount > 1) branchingNodeCount += 1;
    if (node.move) moveNodeCount += 1;
    else if (node.properties.AB || node.properties.AW || node.properties.AE) setupOnlyNodeCount += 1;
    else otherNodeCount += 1;
    canonicalGraph += canonicalNodeToken(node);
    for (let index = node.children.length - 1; index >= 0; index -= 1) {
      const childId = node.children[index];
      if (!childId) throw new Error(`Engine graph witness: empty child id at ${current.id}.`);
      stack.push({ id: childId, depth: current.depth + 1 });
    }
  }

  const engineNodeCount = makeEngineNodeCount(Object.keys(board.nodes).length);
  if (visited.size !== engineNodeCount) {
    throw new Error(
      `Engine graph witness: reached ${visited.size} of ${engineNodeCount} engine nodes.`,
    );
  }

  let mainLineMoveCount = 0;
  let mainLineNodeCount = 0;
  let mainLineNode: GameNode | undefined = root;
  while (mainLineNode) {
    mainLineNodeCount += 1;
    if (mainLineNode.move) mainLineMoveCount += 1;
    const nextId: NodeId | undefined = mainLineNode.children[0];
    mainLineNode = nextId === undefined ? undefined : board.nodes[nextId];
  }

  const fanOutDistribution = Object.fromEntries(
    Object.entries(fanOut).sort(([left], [right]) => Number(left) - Number(right)),
  );

  return {
    engineNodeCount,
    mainLineMoveCount,
    mainLineNodeCount,
    variationNodeCount: engineNodeCount - mainLineNodeCount,
    branchingNodeCount,
    fanOutDistribution,
    maximumDepth,
    moveNodeCount,
    setupOnlyNodeCount,
    otherNodeCount,
    structuralChecksum: fnv1a64(canonicalGraph),
  };
}

/**
 * Add the parser's pre-normalization AST count to an engine graph witness.
 * The count is a different representation-layer quantity and is validated
 * independently; callers cannot silently substitute engineNodeCount.
 */
export function getSgfGraphWitness(
  board: BoardState,
  firstGameTreeAstNodeCount: SgfAstNodeCount,
): SgfGraphWitness {
  return {
    firstGameTreeAstNodeCount: makeSgfAstNodeCount(firstGameTreeAstNodeCount),
    ...getEngineGraphWitness(board),
  };
}
