/**
 * Firefox about:memory byte-tree decoder shared by capture admission and analysis.
 *
 * Firefox may compress an ancestry chain into one row label, e.g.
 * "window-objects/top(https://app.example/, id=20)". Path segments are
 * therefore decoded independently of byte rows and retained as typed roles.
 *
 * License: Public Domain (The Unlicense)
 */

export type AboutMemoryPathSegment =
  | { readonly kind: 'window-objects' }
  | { readonly kind: 'top'; readonly origin: string | null }
  | { readonly kind: 'other'; readonly value: string };

export interface AboutMemoryNode {
  readonly lineIndex: number;
  readonly depth: number;
  readonly bytes: number;
  readonly percent: string;
  readonly label: string;
  readonly pathSegments: readonly AboutMemoryPathSegment[];
}

export interface AboutMemoryAppOriginRoot {
  readonly node: AboutMemoryNode;
  readonly descendants: readonly AboutMemoryNode[];
}

export interface AboutMemoryWindowObjectsTree {
  readonly node: AboutMemoryNode;
  readonly appOriginRoots: readonly AboutMemoryAppOriginRoot[];
}

export interface AboutMemoryProcessTree {
  readonly root: AboutMemoryNode;
  readonly windowObjects: readonly AboutMemoryWindowObjectsTree[];
}

export interface FirefoxAboutMemoryTree {
  readonly processTrees: readonly AboutMemoryProcessTree[];
}

const MEMORY_SIZE_PATTERN = /([0-9]+(?:\.[0-9]+)?)\s*(bytes?|B|KiB|MiB|GiB|KB|MB|GB)\s+\(([^)]*)\)\s+(?:--|──)\s+(.+)\s*$/iu;

function sizeToBytes(value: number, unitValue: string): number {
  const unit = unitValue.toLowerCase();
  const multiplier = unit === 'b' || unit === 'byte' || unit === 'bytes'
    ? 1
    : unit === 'kib' || unit === 'kb'
      ? 1024
      : unit === 'mib' || unit === 'mb'
        ? 1024 ** 2
        : unit === 'gib' || unit === 'gb'
          ? 1024 ** 3
          : null;
  if (multiplier === null) {
    throw new TypeError('Unsupported about:memory size unit: ' + unitValue);
  }
  const bytes = Math.round(value * multiplier);
  if (!Number.isSafeInteger(bytes) || bytes < 0) {
    throw new RangeError('about:memory byte value is outside the safe integer range.');
  }
  return bytes;
}

/**
 * Split the slash-separated memory reporter path without splitting URL slashes
 * or slashes nested inside parenthesized reporter labels.
 */
function splitAboutMemoryPath(label: string): readonly string[] {
  const segments: string[] = [];
  let segmentStart = 0;
  let parenthesisDepth = 0;
  for (let index = 0; index < label.length; index += 1) {
    const character = label[index];
    if (character === '(') {
      parenthesisDepth += 1;
    } else if (character === ')') {
      // Parentheses in reporter labels are not a global syntax constraint.
      // An unmatched close is literal text, not a path delimiter.
      if (parenthesisDepth > 0) parenthesisDepth -= 1;
    } else if (character === '/' && parenthesisDepth === 0) {
      segments.push(label.slice(segmentStart, index).trim());
      segmentStart = index + 1;
    }
  }
  // If a non-structural reporter label has an unmatched opening parenthesis,
  // keep its remaining suffix opaque. Structural ancestors already decoded
  // before that suffix remain usable; malformed top(...) itself cannot match
  // decodePathSegment's closed-segment grammar.
  segments.push(label.slice(segmentStart).trim());
  return segments.filter(segment => segment.length > 0);
}

function isCompleteTopPathSegment(segment: string): boolean {
  if (!segment.startsWith('top(') || !segment.endsWith(')')) return false;
  let parenthesisDepth = 1;
  for (let index = 'top('.length; index < segment.length; index += 1) {
    const character = segment[index];
    if (character === '(') {
      parenthesisDepth += 1;
    } else if (character === ')') {
      parenthesisDepth -= 1;
      if (parenthesisDepth < 0 || (
        parenthesisDepth === 0 && index !== segment.length - 1
      )) return false;
    }
  }
  return parenthesisDepth === 0;
}

function decodePathSegment(segment: string): AboutMemoryPathSegment {
  if (segment === 'window-objects') return { kind: 'window-objects' };
  if (isCompleteTopPathSegment(segment)) {
    const rawTarget = segment
      .slice('top('.length, -1)
      .replace(/,\s*id=\d+$/u, '')
      .trim();
    let origin: string | null = null;
    try {
      origin = new URL(rawTarget).origin;
    } catch {
      // Non-URL top() targets (for example internal reporter pages) remain
      // typed as top segments but cannot match a web app origin.
    }
    return { kind: 'top', origin };
  }
  return { kind: 'other', value: segment };
}

function parseAboutMemoryNodes(
function parseAboutMemoryNodes(reportText: string): readonly AboutMemoryNode[] {
  const nodes: AboutMemoryNode[] = [];
  reportText.split(/\r?\n/u).forEach((line, lineIndex) => {
    const match = MEMORY_SIZE_PATTERN.exec(line);
    if (match === null) return;
    const value = Number(match[1]);
    const unit = match[2];
    const percent = match[3];
    const label = match[4];
    if (
      !Number.isFinite(value) || unit === undefined ||
      percent === undefined || label === undefined
    ) return;
    const prefix = line.slice(0, match.index);
    const depth = (prefix.match(/[│├└]/gu) ?? []).length;
    const normalizedLabel = label.trim();
    nodes.push({
      lineIndex,
      depth,
      bytes: sizeToBytes(value, unit),
      percent,
      label: normalizedLabel,
      pathSegments: splitAboutMemoryPath(normalizedLabel).map(decodePathSegment),
    });
  });
  return nodes;
}

function firstDescendantEnd(
  nodes: readonly AboutMemoryNode[],
  rootIndex: number,
  rootDepth: number,
  limit: number,
): number {
  for (let index = rootIndex + 1; index < limit; index += 1) {
    const node = nodes[index];
    if (node !== undefined && node.depth <= rootDepth) return index;
  }
  return limit;
}

/**
 * Decode process/window/app-origin relationships once for both the capture
 * boundary and the offline analyzer. A compressed path segment can assign
 * more than one structural role to the same byte-valued row.
 */
export function decodeFirefoxAboutMemoryTree(
  reportText: string,
  expectedOrigin: string,
): FirefoxAboutMemoryTree {
  const normalizedOrigin = new URL(expectedOrigin).origin;
  if (normalizedOrigin !== expectedOrigin) {
    throw new TypeError('about:memory expected app origin must be a normalized URL origin.');
  }

  const nodes = parseAboutMemoryNodes(reportText);
  const explicitRootIndexes = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => node.depth === 0 && node.label === 'explicit')
    .map(({ index }) => index);

  const processTrees: AboutMemoryProcessTree[] = [];
  for (const [treeOffset, rootIndex] of explicitRootIndexes.entries()) {
    const root = nodes[rootIndex];
    if (root === undefined) {
      throw new RangeError('about:memory explicit root index is inconsistent.');
    }
    const rootEnd = explicitRootIndexes[treeOffset + 1] ?? nodes.length;
    const windowObjects: AboutMemoryWindowObjectsTree[] = [];

    for (let index = rootIndex + 1; index < rootEnd; index += 1) {
      const node = nodes[index];
      if (
        node === undefined ||
        node.depth <= root.depth ||
        !node.pathSegments.some(segment => segment.kind === 'window-objects')
      ) continue;

      const windowEnd = firstDescendantEnd(nodes, index, node.depth, rootEnd);
      const appOriginRoots: AboutMemoryAppOriginRoot[] = [];
      for (let candidateIndex = index; candidateIndex < windowEnd; candidateIndex += 1) {
        const candidate = nodes[candidateIndex];
        if (
          candidate === undefined ||
          (candidateIndex > index && candidate.depth <= node.depth) ||
          !candidate.pathSegments.some(
            segment => segment.kind === 'top' && segment.origin === normalizedOrigin,
          )
        ) continue;

        const candidateEnd = firstDescendantEnd(
          nodes,
          candidateIndex,
          candidate.depth,
          windowEnd,
        );
        appOriginRoots.push({
          node: candidate,
          descendants: nodes.slice(candidateIndex + 1, candidateEnd),
        });
      }
      windowObjects.push({ node, appOriginRoots });
    }
    processTrees.push({ root, windowObjects });
  }

  return { processTrees };
}
