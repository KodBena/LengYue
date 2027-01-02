#!/usr/bin/env node
/**
 * frontend/scripts/first-visit-sweep.mjs
 *
 * Time the first visit to a secondary branch of a given SGF, in a real
 * browser, at a given commit and every descendant of it on any ref or reflog (#787).
 *
 *   node frontend/scripts/first-visit-sweep.mjs <file.sgf> <commit> [options]
 *
 * stdout: one line per commit, "<short sha>\t<milliseconds | FAIL: why>",
 * parents before children. Progress and details go to stderr.
 *
 * Options:
 *   --repo DIR         repository to read (default: the current directory)
 *   --work DIR         scratch folder (default: ~/.cache/first-visit-sweep)
 *   --runs N           fresh page loads per commit, median reported (3)
 *   --fork N           use the Nth fork (0-based, in SGF pre-order) instead of
 *                      the one with the longest secondary line
 *   --headed           visible window, real compositor and vsync
 *   --browser NAME     chromium (default) or firefox
 *   --executable PATH  browser binary (chromium default: a system install)
 *   --list             print the commits that would be measured, then exit
 *
 * The user's checkout is never modified: commits are checked out in a shared
 * clone under --work. Dependencies are installed there once per distinct
 * package-lock.json. Every request or WebSocket that does not target the
 * script's own Vite server is answered inside the browser, so no backend or
 * engine is contacted even if one is running.
 *
 * What is timed: the store mutation the tree's node click performs, until the
 * main thread has painted and then stayed free of frame gaps over 50 ms for
 * 600 ms. It does not include mouse event dispatch.
 *
 * License: Public Domain (The Unlicense)
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = 'usage: node first-visit-sweep.mjs <file.sgf> <commit> [--repo DIR] [--work DIR] [--runs N] [--fork N] [--headed] [--browser chromium|firefox] [--executable PATH] [--list]';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    repo: { type: 'string', default: '.' },
    work: { type: 'string', default: join(homedir(), '.cache', 'first-visit-sweep') },
    runs: { type: 'string', default: '3' },
    fork: { type: 'string' },
    headed: { type: 'boolean', default: false },
    browser: { type: 'string', default: 'chromium' },
    executable: { type: 'string' },
    list: { type: 'boolean', default: false },
  },
});

function die(message) {
  console.error(message);
  process.exit(2);
}

if (positionals.length !== 2) die(USAGE);
const runs = Number(opt.runs);
const forkIndex = opt.fork === undefined ? null : Number(opt.fork);
if (!Number.isInteger(runs) || runs < 1) die('--runs must be a positive integer');
if (forkIndex !== null && (!Number.isInteger(forkIndex) || forkIndex < 0)) die('--fork must be a non-negative integer');
if (!['chromium', 'firefox'].includes(opt.browser)) die('--browser must be chromium or firefox');

const log = (message) => console.error(message);
const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();
const git = (cwd, ...args) => run('git', args, cwd);

const sgfText = readFileSync(resolve(positionals[0]), 'utf8');
const repo = git(resolve(opt.repo), 'rev-parse', '--show-toplevel');
const base = git(repo, 'rev-parse', '--verify', `${positionals[1]}^{commit}`);
const descendants = git(repo, 'rev-list', '--all', '--reflog', '--ancestry-path', '--topo-order', '--reverse', `^${base}`)
  .split('\n').filter(Boolean);
const commits = [base, ...descendants];

log(`${commits.length} commits (${base.slice(0, 8)} and its descendants on all refs and reflogs)`);
if (opt.list) {
  for (const sha of commits) console.log(git(repo, 'log', '-1', '--format=%h\t%s', sha));
  process.exit(0);
}

const work = resolve(opt.work);
const tree = join(work, 'tree');
const frontend = join(tree, 'frontend');
const modulesStore = join(work, 'modules');
const tools = join(work, 'tools');
for (const dir of [work, modulesStore, tools]) mkdirSync(dir, { recursive: true });

if (!existsSync(join(tree, '.git'))) git(work, 'clone', '--quiet', '--shared', '--no-checkout', repo, tree);
const alternates = readFileSync(join(tree, '.git', 'objects', 'info', 'alternates'), 'utf8');
const commonDir = resolve(repo, git(repo, 'rev-parse', '--git-common-dir'));
if (!alternates.includes(join(commonDir, 'objects'))) die(`${work} belongs to another repository; pass a different --work`);

if (!existsSync(join(tools, 'node_modules', 'playwright-core'))) {
  log('installing playwright-core into the work folder');
  run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--engine-strict=false', 'playwright-core@1.66.1'], tools);
}
const playwright = createRequire(join(tools, 'package.json'))('playwright-core');

const systemChromium = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']
  .find((path) => existsSync(path));
const browser = await playwright[opt.browser].launch({
  headless: !opt.headed,
  executablePath: opt.executable ?? (opt.browser === 'chromium' ? systemChromium : undefined),
});

// Written into each checked-out commit so that Vite resolves the app's own
// module instances. Older API shapes fail here with a named reason.
const HARNESS = `
import sgf from '@sabaki/sgf';
import { loadSgf } from './src/engine/sgf-loader';
import * as storeModule from './src/store';
import { navigateTo } from './src/engine/navigator';

const { store, addBoard, mutateBoard } = storeModule;

export function load(text, forkIndex) {
  const board = loadSgf(sgf.parse(text));
  const nodes = board.nodes;
  const forks = [];
  const pending = [board.rootNodeId];
  while (pending.length) {
    const id = pending.pop();
    const children = nodes[id].children;
    if (children.length > 1) forks.push(id);
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
  }
  if (!forks.length) throw new Error('the SGF has no secondary branch');
  const lineLength = (id) => { let n = 0; for (; id; id = nodes[id].children[0]) n++; return n; };
  const longest = (fork) => nodes[fork].children.slice(1)
    .reduce((a, b) => (lineLength(b) > lineLength(a) ? b : a));
  let fork;
  if (forkIndex === null) {
    fork = forks.reduce((a, b) => (lineLength(longest(b)) > lineLength(longest(a)) ? b : a));
  } else {
    fork = forks[forkIndex];
    if (!fork) throw new Error('--fork out of range, the SGF has ' + forks.length + ' forks');
  }
  const target = longest(fork);
  addBoard(board);
  store.workspaceLoadState = { kind: 'loaded' };
  mutateBoard(board.id, (draft) => navigateTo(draft, fork));
  return {
    boardId: board.id, fork, target,
    nodes: Object.keys(nodes).length, forks: forks.length, lineLength: lineLength(target),
  };
}

export function visit(boardId, nodeId) {
  mutateBoard(boardId, (draft) => navigateTo(draft, nodeId));
  store.workspaceLoadState = { kind: 'loaded' };
}
`;

/** Resolves with ms from `action` to the end of the last slow frame. */
const MEASURE = `
window.__settle = (action) => new Promise((done, fail) => {
  const QUIET = 600, SLOW = 50, LIMIT = 60000;
  requestAnimationFrame(() => setTimeout(() => {
    const start = performance.now();
    try { action(); } catch (error) { fail(error); return; }
    let previous = start, busyUntil = start, painted = false;
    const frame = () => {
      const now = performance.now();
      if (!painted) { painted = true; busyUntil = now; }
      else if (now - previous > SLOW) busyUntil = now;
      previous = now;
      if (now - busyUntil >= QUIET || now - start > LIMIT) done(busyUntil - start);
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(() => setTimeout(frame, 0));
  }, 0));
});
`;

const freePort = () => new Promise((done, fail) => {
  const server = createServer();
  server.once('error', fail);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

let vite = null;
function stopVite() {
  vite?.kill('SIGKILL');
  vite = null;
}

async function startVite() {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  let output = '';
  vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: frontend });
  vite.stdout.on('data', (chunk) => { output += chunk; });
  vite.stderr.on('data', (chunk) => { output += chunk; });
  for (let i = 0; i < 240; i++) {
    if (vite.exitCode !== null) break;
    try {
      if ((await fetch(origin)).ok) return origin;
    } catch { /* not listening yet */ }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`vite did not start: ${output.slice(-300)}`);
}

/** Answer every non-local request in the browser. Hashing gets fake hashes. */
async function isolate(context, origin) {
  const cors = {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  await context.route((url) => url.origin !== origin && url.protocol.startsWith('http'), async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith('/positions/hash-batch')) {
      const { raw_contents: raw } = request.postDataJSON();
      const content_hashes = raw.map((text) => createHash('sha256').update(text).digest('hex'));
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ content_hashes }) });
    }
    return route.fulfill({ status: 503, headers: cors, contentType: 'application/json', body: '{"detail":"offline"}' });
  });
  await context.routeWebSocket((url) => url.host !== new URL(origin).host, (socket) => socket.close());
}

async function measureOnce(origin) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block' });
  try {
    await isolate(context, origin);
    await context.addInitScript(MEASURE);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(origin, { waitUntil: 'networkidle', timeout: 120000 });
    const explain = (what) => {
      const cause = errors.find((e) => !e.includes('[API]') && !e.startsWith('Failed to load resource')) ?? errors.at(-1);
      return new Error(`${what}${cause ? `; page said: ${cause}` : ''}`);
    };
    // Size of the element that holds the drawn nodes; 0 when no tree is shown.
    const drawn = () => page.evaluate(() => document.querySelector('.active-ring')?.parentNode.querySelectorAll('circle').length ?? 0);
    const loaded = await page.evaluate(async ([text, fork]) => {
      const harness = await import('/__first_visit_harness.js');
      window.__harness = harness;
      let info;
      await window.__settle(() => { info = harness.load(text, fork); });
      return info;
    }, [sgfText, forkIndex]);
    const before = await drawn();
    if (!before) throw explain('game tree not rendered');
    const first = await page.evaluate(
      ({ boardId, target }) => window.__settle(() => window.__harness.visit(boardId, target)),
      loaded,
    );
    // The branch must actually have appeared, or the number means nothing.
    if ((await drawn()) <= before) throw explain('the visit did not reveal any tree node');
    return { first, loaded };
  } finally {
    await context.close();
  }
}

/** Identity of everything under frontend/ that can reach the served app. */
function appKey(sha) {
  const parts = ['src', 'public', 'index.html', 'package-lock.json', 'vite.config.ts'].map((path) => {
    try { return git(repo, 'rev-parse', '--verify', '--quiet', `${sha}:frontend/${path}`); } catch { return '-'; }
  });
  return parts.join(':');
}

const installed = join(frontend, 'node_modules');
let installedKey = null;
function releaseModules() {
  if (installedKey && existsSync(installed)) renameSync(installed, join(modulesStore, installedKey));
  installedKey = null;
}

function prepare(sha) {
  releaseModules();
  git(tree, 'checkout', '--quiet', '--force', '--detach', sha);
  git(tree, 'clean', '--quiet', '-fdx');
  if (!existsSync(join(frontend, 'package-lock.json'))) throw new Error('no frontend/package-lock.json');
  const key = createHash('sha256').update(readFileSync(join(frontend, 'package-lock.json'))).digest('hex').slice(0, 16);
  const cached = join(modulesStore, key);
  if (existsSync(cached)) renameSync(cached, installed);
  else {
    log(`  npm ci (new lockfile ${key})`);
    try {
      run('npm', ['ci', '--no-audit', '--no-fund', '--engine-strict=false'], frontend);
    } catch (error) {
      rmSync(installed, { recursive: true, force: true });
      throw error;
    }
  }
  installedKey = key;
  rmSync(join(installed, '.vite'), { recursive: true, force: true });
  writeFileSync(join(frontend, '__first_visit_harness.js'), HARNESS);
}

async function measureCommit(sha) {
  prepare(sha);
  const origin = await startVite();
  try {
    // Vite optimises dependencies on first use and may reload the page while
    // doing so; this unrecorded pass absorbs that.
    await measureOnce(origin).catch(() => {});
    const samples = [];
    for (let i = 0; i < runs; i++) samples.push(await measureOnce(origin));
    const times = samples.map((s) => s.first).sort((a, b) => a - b);
    const { nodes, forks, lineLength } = samples[0].loaded;
    log(`  samples ${times.map((t) => t.toFixed(0)).join(' ')} ms; ${nodes} nodes, ${forks} forks, line of ${lineLength}`);
    const mid = Math.floor(times.length / 2);
    return (times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2).toFixed(0);
  } finally {
    stopVite();
  }
}

process.on('exit', () => { stopVite(); releaseModules(); });
process.on('SIGINT', () => process.exit(130));
releaseModulesLeftBehind();

/** A killed run can leave a node_modules in the tree; it is rebuilt, not reused. */
function releaseModulesLeftBehind() {
  rmSync(installed, { recursive: true, force: true });
}

const measured = new Map();
try {
  for (const [index, sha] of commits.entries()) {
    const short = sha.slice(0, 8);
    log(`[${index + 1}/${commits.length}] ${git(repo, 'log', '-1', '--format=%h %s', sha)}`);
    const key = appKey(sha);
    if (!measured.has(key)) {
      try {
        measured.set(key, await measureCommit(sha));
      } catch (error) {
        const reason = String(error.stderr || error.message).replace(/\s+/g, ' ').trim().slice(0, 200);
        measured.set(key, `FAIL: ${reason}`);
      }
    } else log('  same app sources as an earlier commit; reusing its result');
    console.log(`${short}\t${measured.get(key)}`);
  }
} finally {
  await browser.close();
}
