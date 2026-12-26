/**
 * src/engine/sgf-load-witness.ts
 *
 * Stable, content-minimising graph witnesses shared by Node and browser runs.
 * Random NodeIds and free-text SGF properties are deliberately excluded.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BoardState, GameNode, NodeId } from '../types';

export interface SgfGraphWitness {
  readonly firstGameTreeAstNodeCount: number;
  readonly engineNodeCount: number;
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

export function getSgfGraphWitness(
  board: BoardState,
  firstGameTreeAstNodeCount: number,
): SgfGraphWitness {
  const root = board.nodes[board.rootNodeId];
  if (!root) throw new Error('SGF graph witness: BoardState root node is missing.');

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
    if (!current) throw new Error('SGF graph witness: traversal stack underflow.');
    if (visited.has(current.id)) {
      throw new Error(`SGF graph witness: cycle or shared child at ${current.id}.`);
    }
    const node = board.nodes[current.id];
    if (!node) throw new Error(`SGF graph witness: missing child node ${current.id}.`);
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
      if (!childId) throw new Error(`SGF graph witness: empty child id at ${current.id}.`);
      stack.push({ id: childId, depth: current.depth + 1 });
    }
  }

  const engineNodeCount = Object.keys(board.nodes).length;
  if (visited.size !== engineNodeCount) {
    throw new Error(
      `SGF graph witness: reached ${visited.size} of ${engineNodeCount} engine nodes.`,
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
    firstGameTreeAstNodeCount,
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
