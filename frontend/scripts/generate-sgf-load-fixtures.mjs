/**
 * Generate the deterministic, synthetic SGF workload for issue #733.
 *
 * Run from frontend/:
 *   node scripts/generate-sgf-load-fixtures.mjs
 *   node scripts/generate-sgf-load-fixtures.mjs --check
 *
 * The generated games contain no third-party or user game content.
 * License: Public Domain (The Unlicense).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixtureRoot = resolve(frontendRoot, 'performance/sgf-load/fixtures');
const checkOnly = process.argv.includes('--check');
const BOARD_SIZE = 19;
const MAINLINE_DECISIONS = 300;
const VARIATION_BRANCHES = 3;
const VARIATION_LENGTH = 10;
const HIGH_FANOUT_PREFIX_MOVES = 16;
const HIGH_FANOUT_MAINLINE_TAIL_MOVES = 8;
const HIGH_FANOUT_VARIATION_MOVES = 8;
const HIGH_FANOUT_VARIATION_BRANCHES = 128;

function point(index) {
  const x = index % BOARD_SIZE;
  const y = Math.floor(index / BOARD_SIZE);
  const column = String.fromCharCode(97 + x);
  const row = String.fromCharCode(97 + (BOARD_SIZE - 1 - y));
  return column + row;
}

function move(color, index) {
  return `;${color}[${point(index)}]`;
}
/** Coordinates on an even-spaced 10×10 lattice; each branch is legal in isolation. */
function spacedPoint(index) {
  const x = (index % 10) * 2;
  const y = Math.floor(index / 10) * 2;
  const column = String.fromCharCode(97 + x);
  const row = String.fromCharCode(97 + (BOARD_SIZE - 1 - y));
  return column + row;
}

function spacedMove(color, index) {
  return ';' + color + '[' + spacedPoint(index) + ']';
}

/**
 * A single fork with many sibling variations. Every sibling deliberately uses
 * the same legal coordinate sequence: siblings are mutually exclusive paths,
 * so the fixture isolates fan-out and layout occupancy rather than position
 * legality or variation-content diversity.
 */
function highFanoutVariation(decision) {
  const firstColor = decision % 2 === 1 ? 'W' : 'B';
  let result = '';
  for (let offset = 0; offset < HIGH_FANOUT_VARIATION_MOVES; offset += 1) {
    const color = offset % 2 === 0
      ? firstColor
      : firstColor === 'B' ? 'W' : 'B';
    result += spacedMove(
      color,
      HIGH_FANOUT_PREFIX_MOVES + HIGH_FANOUT_MAINLINE_TAIL_MOVES + offset,
    );
  }
  return '(' + result + ')';
}

function highFanoutMainline(decision = 1) {
  const color = decision % 2 === 1 ? 'B' : 'W';
  let result = spacedMove(color, decision - 1);
  if (decision < HIGH_FANOUT_PREFIX_MOVES) {
    return result + '(' + highFanoutMainline(decision + 1) + ')';
  }

  let mainlineTail = '';
  for (let offset = 0; offset < HIGH_FANOUT_MAINLINE_TAIL_MOVES; offset += 1) {
    const tailDecision = decision + offset + 1;
    const tailColor = tailDecision % 2 === 1 ? 'B' : 'W';
    mainlineTail += spacedMove(tailColor, HIGH_FANOUT_PREFIX_MOVES + offset);
  }
  result += '(' + mainlineTail + ')';
  for (let branch = 0; branch < HIGH_FANOUT_VARIATION_BRANCHES; branch += 1) {
    result += highFanoutVariation(decision);
  }
  return result;
}

function variation(decision, branch) {
  const firstColor = decision % 2 === 1 ? 'W' : 'B';
  let result = '';
  for (let offset = 0; offset < VARIATION_LENGTH; offset += 1) {
    const color = (offset % 2 === 0) ? firstColor : (firstColor === 'B' ? 'W' : 'B');
    result += move(color, 301 + branch * VARIATION_LENGTH + offset);
  }
  return `(${result})`;
}

function mainline(decision) {
  const color = decision % 2 === 1 ? 'B' : 'W';
  let result = move(color, decision - 1);
  if (decision <= MAINLINE_DECISIONS) {
    // The first SGF child is the continuing main line; the remaining three
    // children are independent alternatives from this exact position.
    result += `(${mainline(decision + 1)})`;
    for (let branch = 0; branch < VARIATION_BRANCHES; branch += 1) {
      result += variation(decision, branch);
    }
  }
  return result;
}

function makeRoot(mainlineBody) {
  // The leading AB/PL node intentionally exercises loader normalisation.
  return `(;FF[4]GM[1]CA[UTF-8]SZ[${BOARD_SIZE}]KM[6.5]RU[Japanese];AB[sa]PL[B]${mainlineBody})`;
}

const variationRich = makeRoot(mainline(1));
let controlBody = '';
for (let decision = 1; decision <= MAINLINE_DECISIONS + 1; decision += 1) {
  const color = decision % 2 === 1 ? 'B' : 'W';
  controlBody += move(color, decision - 1);
}
const mainlineControl = makeRoot(controlBody);
const highFanout = makeRoot(highFanoutMainline());
const small = '(;FF[4]GM[1]CA[UTF-8]SZ[9]KM[6.5]RU[Japanese];AB[ee]PL[B];B[aa](;W[bb];B[cc])(;W[bc];B[cb]))';

const fixtures = new Map([
  ['shared/variation-rich.sgf', variationRich],
  ['shared/mainline-control.sgf', mainlineControl],
  ['shared/high-fanout.sgf', highFanout],
  ['self-test/small.sgf', small],
]);

let failed = false;
for (const [relativePath, content] of fixtures) {
  const path = resolve(fixtureRoot, relativePath);
  if (checkOnly) {
    const existing = await readFile(path, 'utf8').catch(() => null);
    if (existing !== content + '\n') {
      console.error(`[sgf-fixtures] mismatch: ${relativePath}`);
      failed = true;
    } else {
      console.log(`[sgf-fixtures] verified: ${relativePath}`);
    }
  } else {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content + '\n', 'utf8');
    console.log(`[sgf-fixtures] wrote: ${relativePath}`);
  }
}
if (failed) process.exitCode = 1;
