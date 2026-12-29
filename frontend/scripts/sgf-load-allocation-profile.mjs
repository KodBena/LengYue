/**
 * Aggregate a V8 sampling heap profile without conflating displayed hot frames
 * with the total number of sampled allocation bytes.
 * License: Public Domain (The Unlicense).
 */

/**
 * @typedef {{
 *   functionName: string;
 *   url: string | null;
 *   lineNumber: number | null;
 *   columnNumber: number | null;
 *   sampledBytes: number;
 * }} AllocationFrame
 */

/**
 * @typedef {{
 *   callFrame?: {
 *     functionName?: string;
 *     url?: string;
 *     lineNumber?: number;
 *     columnNumber?: number;
 *   };
 *   selfSize?: number;
 *   children?: AllocationProfileNode[];
 * }} AllocationProfileNode
 */

/**
 * @param {{ head?: AllocationProfileNode } | null | undefined} profile
 * @returns {{ sampledBytes: number; hotFrames: AllocationFrame[] }}
 */
export function summarizeAllocationProfile(profile) {
  if (!profile?.head) return { sampledBytes: 0, hotFrames: [] };

  /** @type {Map<string, AllocationFrame>} */
  const totals = new Map();
  /** @type {AllocationProfileNode[]} */
  const stack = [profile.head];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    const frame = node.callFrame ?? {};
    const key = [
      frame.functionName || '(anonymous)',
      frame.url || '',
      frame.lineNumber ?? -1,
      frame.columnNumber ?? -1,
    ].join('|');
    const current = totals.get(key) ?? {
      functionName: frame.functionName || '(anonymous)',
      url: frame.url || null,
      lineNumber: frame.lineNumber ?? null,
      columnNumber: frame.columnNumber ?? null,
      sampledBytes: 0,
    };
    current.sampledBytes += node.selfSize ?? 0;
    totals.set(key, current);
    for (const child of node.children ?? []) stack.push(child);
  }

  const allFrames = [...totals.values()];
  return {
    sampledBytes: allFrames.reduce((total, frame) => total + frame.sampledBytes, 0),
    hotFrames: allFrames
      .sort((left, right) => right.sampledBytes - left.sampledBytes)
      .slice(0, 30),
  };
}
