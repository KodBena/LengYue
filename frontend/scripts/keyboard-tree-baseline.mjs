#!/usr/bin/env node
/**
 * scripts/keyboard-tree-baseline.mjs
 *
 * Pure Node baseline for issue #734. It loads the same variation-rich SGF
 * through the production parser, measures production tree navigation and
 * the pure expansion/filter/layout primitives, and emits structural witnesses.
 * It intentionally excludes keyboard dispatch, Vue rendering, DOM, layout,
 * and paint; those are the browser-side deltas, not simulated Node work.
 *
 * Usage (from frontend/):
 *   node scripts/keyboard-tree-baseline.mjs
 *     [--fixture public/performance/sgf-load/fixtures/shared/variation-rich.sgf]
 *     [--navigation-steps COUNT|auto] [--warmups 1] [--repetitions 5] [--cycles 10]
 *     [--json-out .benchmarks/keyboard-tree/node-baseline.json]
 *
 * License: Public Domain (The Unlicense)
 */
import { createServer } from 'vite';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
import { spawnSync } from 'node:child_process';
import { readFlagValue } from './sgf-load-cli.mjs';
import { errorToMessage } from '../src/lib/error-message.ts';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(frontendRoot, '..');
const args = process.argv.slice(2);

function option(name, fallback) {
  return readFlagValue(args, name, fallback);
}

function integerOption(name, fallback, minimum) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`--${name} must be a safe integer >= ${minimum}; received ${raw}.`);
  }
  return value;
}

function navigationStepsOption() {
  const raw = option('navigation-steps', 'auto');
  if (raw === 'auto') return null;
  if (!/^(0|[1-9][0-9]*)$/u.test(raw)) {
    throw new TypeError(
      `--navigation-steps must be 'auto' or a non-negative safe integer; received ${JSON.stringify(raw)}. ` +
      `Omit the option or use 'auto' to select the complete fixture mainline.`,
    );
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`--navigation-steps exceeds the safe integer range; received ${raw}.`);
  }
  return value;
}

function percentile(values, fraction) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function summarize(values) {
  return {
    sampleCount: values.length,
    medianMs: percentile(values, 0.5),
    p90Ms: percentile(values, 0.9),
    rawSamplesMs: values,
  };
}

function gitObservation(args) {
  const result = spawnSync('git', args, { cwd: repositoryRoot, encoding: 'utf8' });
  return result.error === undefined && result.status === 0
    ? result.stdout.trim()
    : null;
}

const fixturePath = resolve(process.cwd(), option(
  'fixture',
  'public/performance/sgf-load/fixtures/shared/variation-rich.sgf',
));
const warmupCount = integerOption('warmups', 1, 0);
const repetitionCount = integerOption('repetitions', 5, 5);
const cycles = integerOption('cycles', 10, 1);
const requestedNavigationSteps = navigationStepsOption();
const outputPath = resolve(process.cwd(), option(
  'json-out',
  '.benchmarks/keyboard-tree/node-baseline.json',
));

let vite;
try {
  const content = await readFile(fixturePath, 'utf8');
  vite = await createServer({
    root: frontendRoot,
    configFile: resolve(frontendRoot, 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });

  const [
    { parseAndLoadSgf },
    { getSgfGraphWitness },
    { getActiveVariationPath },
    { navigateNext, navigateTo, getPath },
    { computeLayout, filterToExpandedSubtree },
    { useTreeExpansion },
    { getTreeLayoutWitness },
  ] = await Promise.all([
    vite.ssrLoadModule('/src/engine/sgf-load.ts'),
    vite.ssrLoadModule('/src/engine/sgf-load-witness.ts'),
    vite.ssrLoadModule('/src/engine/util.ts'),
    vite.ssrLoadModule('/src/engine/navigator.ts'),
    vite.ssrLoadModule('/src/engine/tree.ts'),
    vite.ssrLoadModule('/src/composables/forest/useTreeExpansion.ts'),
    vite.ssrLoadModule('/src/composables/perf/issue-734/tree-layout-witness.ts'),
  ]);

  async function runOnce(label) {
    const loadStartedAt = performance.now();
    const loaded = parseAndLoadSgf(content);
    const fixtureLoadMs = performance.now() - loadStartedAt;
    const board = loaded.board;
    const graphWitness = getSgfGraphWitness(board, loaded.firstGameTreeAstNodeCount);
    const path = getActiveVariationPath(board);
    if (path.length < 2) throw new Error('Issue #734 fixture has no navigable mainline.');

    const availableNavigationSteps = path.length - 1;
    const navigationSteps = requestedNavigationSteps ?? availableNavigationSteps;
    if (navigationSteps > availableNavigationSteps) {
      throw new RangeError(
        `--navigation-steps (${navigationSteps}) exceeds the fixture mainline (${availableNavigationSteps}).`,
      );
    }
    navigateTo(board, path[0]);
    const navigationStepDurationsMs = [];
    const navigationStartedAt = performance.now();
    for (let step = 0; step < navigationSteps; step += 1) {
      const stepStartedAt = performance.now();
      navigateNext(board);
      navigationStepDurationsMs.push(performance.now() - stepStartedAt);
    }
    const navigationMs = performance.now() - navigationStartedAt;
    const finalCursorMatchesExpectedPath = board.currentNodeId === path[navigationSteps];
    const resultingCursorPathIndices = getPath(board.nodes, board.currentNodeId)
      .map(nodeId => path.indexOf(nodeId));
    if (
      resultingCursorPathIndices.some(index => index < 0) ||
      resultingCursorPathIndices.length !== navigationSteps + 1 ||
      resultingCursorPathIndices.some((index, cursorIndex) => index !== cursorIndex)
    ) {
      throw new Error('Pure navigation baseline did not produce the requested mainline cursor-path prefix.');
    }
    if (!finalCursorMatchesExpectedPath) {
      throw new Error('Pure navigation baseline did not reach the requested active-mainline prefix.');
    }

    // Expansion starts at the root, so a collapse cannot relocate the cursor
    // and both Node and browser exercise the same collapsed default.
    navigateTo(board, path[0]);
    const forkId = path.find(nodeId => board.nodes[nodeId]?.children.length > 1);
    if (!forkId) throw new Error('Issue #734 fixture has no variation fork on the mainline.');
    const fork = board.nodes[forkId];
    if (!fork || fork.children.length < 3) {
      throw new Error(
        `Issue #734 selected fork must have at least two variation children; found ${fork?.children.length ?? 0}.`,
      );
    }

    const currentPath = getPath(board.nodes, board.rootNodeId);
    const expansion = useTreeExpansion();
    const collapsedNodes = filterToExpandedSubtree(board.nodes, () => false, board.rootNodeId);
    const collapsedLayout = computeLayout(collapsedNodes, board.rootNodeId);
    const collapsedWitness = getTreeLayoutWitness(collapsedNodes, collapsedLayout);
    const expansionSamples = [];
    let expandedWitness = null;

    for (let cycle = 0; cycle < cycles; cycle += 1) {
      const expandToggleStartedAt = performance.now();
      const opened = expansion.toggle(board.nodes, forkId, currentPath);
      const expandToggleMs = performance.now() - expandToggleStartedAt;
      if (opened.kind !== 'expanded') {
        throw new Error(`Pure expansion baseline could not expand selected fork: ${opened.kind}.`);
      }

      const expandLayoutStartedAt = performance.now();
      const expandedNodes = filterToExpandedSubtree(
        board.nodes,
        expansion.isBranchRevealed,
        board.rootNodeId,
      );
      const expandedLayout = computeLayout(expandedNodes, board.rootNodeId);
      const currentExpandedWitness = getTreeLayoutWitness(expandedNodes, expandedLayout);
      const expandLayoutMs = performance.now() - expandLayoutStartedAt;
      if (!expandedWitness) expandedWitness = currentExpandedWitness;
      if (
        currentExpandedWitness.layoutChecksum !== expandedWitness.layoutChecksum ||
        currentExpandedWitness.visibleNodeCount !== expandedWitness.visibleNodeCount ||
        currentExpandedWitness.visibleEdgeCount !== expandedWitness.visibleEdgeCount
      ) {
        throw new Error('Pure expanded-tree witness changed between cycles.');
      }

      const collapseToggleStartedAt = performance.now();
      const collapsed = expansion.toggle(board.nodes, forkId, currentPath);
      const collapseToggleMs = performance.now() - collapseToggleStartedAt;
      if (collapsed.kind !== 'collapsed') {
        throw new Error(`Pure expansion baseline could not collapse selected fork: ${collapsed.kind}.`);
      }

      const collapseLayoutStartedAt = performance.now();
      const nextCollapsedNodes = filterToExpandedSubtree(
        board.nodes,
        expansion.isBranchRevealed,
        board.rootNodeId,
      );
      const nextCollapsedLayout = computeLayout(nextCollapsedNodes, board.rootNodeId);
      const nextCollapsedWitness = getTreeLayoutWitness(nextCollapsedNodes, nextCollapsedLayout);
      const collapseLayoutMs = performance.now() - collapseLayoutStartedAt;
      if (
        nextCollapsedWitness.layoutChecksum !== collapsedWitness.layoutChecksum ||
        nextCollapsedWitness.visibleNodeCount !== collapsedWitness.visibleNodeCount ||
        nextCollapsedWitness.visibleEdgeCount !== collapsedWitness.visibleEdgeCount
      ) {
        throw new Error('Pure collapsed-tree witness changed after collapse.');
      }

      expansionSamples.push({
        expandToggleMs,
        expandFilterLayoutMs: expandLayoutMs,
        collapseToggleMs,
        collapseFilterLayoutMs: collapseLayoutMs,
      });
    }

    if (!expandedWitness) throw new Error('Pure expansion baseline produced no expanded witness.');
    return {
      label,
      fixtureLoadMs,
      graphWitness,
      mainlineNodeCount: path.length,
      availableNavigationSteps,
      navigationSteps,
      navigationMs,
      navigationStepDurationsMs,
      resultingCursorPathIndices,
      finalCursorMatchesExpectedPath,
      forkId,
      forkChildCount: fork.children.length,
      variationChildCount: fork.children.length - 1,
      cycles,
      collapsedWitness,
      expandedWitness,
      expansionSamples,
      expansionSummary: {
        expandToggleMs: summarize(expansionSamples.map(sample => sample.expandToggleMs)),
        expandFilterLayoutMs: summarize(expansionSamples.map(sample => sample.expandFilterLayoutMs)),
        collapseToggleMs: summarize(expansionSamples.map(sample => sample.collapseToggleMs)),
        collapseFilterLayoutMs: summarize(expansionSamples.map(sample => sample.collapseFilterLayoutMs)),
      },
    };
  }

  const warmups = [];
  for (let index = 0; index < warmupCount; index += 1) {
    warmups.push(await runOnce(`warmup-${index + 1}`));
  }

  const measuredRuns = [];
  for (let index = 0; index < repetitionCount; index += 1) {
    measuredRuns.push(await runOnce(`measured-${index + 1}`));
  }

  const reference = measuredRuns[0];
  if (!reference) throw new Error('Pure Node baseline produced no measured runs.');
  for (const run of measuredRuns) {
    if (
      run.graphWitness.structuralChecksum !== reference.graphWitness.structuralChecksum ||
      run.collapsedWitness.layoutChecksum !== reference.collapsedWitness.layoutChecksum ||
      run.expandedWitness.layoutChecksum !== reference.expandedWitness.layoutChecksum ||
      run.forkChildCount !== reference.forkChildCount ||
      run.navigationSteps !== reference.navigationSteps
    ) {
      throw new Error('Pure Node structural witness changed between measured repetitions.');
    }
  }

  const report = {
    schemaVersion: 1,
    benchmark: 'issue-734-keyboard-tree-node-baseline',
    generatedAt: new Date().toISOString(),
    fixture: relative(process.cwd(), fixturePath).split(sep).join('/'),
    warmupCount,
    repetitionCount,
    cyclesPerRepetition: cycles,
    runtime: {
      node: process.versions.node,
      v8: process.versions.v8,
      platform: process.platform,
      architecture: process.arch,
      cpuModel: cpus()[0]?.model ?? null,
      availableParallelism: typeof globalThis.navigator?.hardwareConcurrency === 'number'
        ? globalThis.navigator.hardwareConcurrency
        : null,
    },
    source: {
      gitHead: gitObservation(['rev-parse', 'HEAD']),
      frontendGitStatus: gitObservation(['status', '--porcelain=v2', '--', 'frontend']),
    },
    comparability: {
      navigation: 'exactly navigationSteps production navigateNext operations over the same active-mainline prefix; auto selects the complete fixture mainline; excludes keyboard dispatch and Vue/browser work',
      expansion: 'production useTreeExpansion.toggle + filterToExpandedSubtree + computeLayout; excludes Vue rendering, DOM, style/layout, and paint',
      layoutWitness: 'NodeId-independent visible grid coordinates and edge/node counts',
    },
    structuralWitness: {
      graph: reference.graphWitness,
      mainlineNodeCount: reference.mainlineNodeCount,
      availableNavigationSteps: reference.availableNavigationSteps,
      navigationSteps: reference.navigationSteps,
      resultingCursorPathIndices: reference.resultingCursorPathIndices,
      forkId: reference.forkId,
      forkChildCount: reference.forkChildCount,
      variationChildCount: reference.variationChildCount,
      collapsed: reference.collapsedWitness,
      expanded: reference.expandedWitness,
    },
    warmups: warmups.map(run => ({
      label: run.label,
      fixtureLoadMs: run.fixtureLoadMs,
      navigationMs: run.navigationMs,
      expansionSummary: run.expansionSummary,
    })),
    measuredRuns,
    summary: {
      fixtureLoadMs: summarize(measuredRuns.map(run => run.fixtureLoadMs)),
      navigationMs: summarize(measuredRuns.map(run => run.navigationMs)),
      navigationStepMs: summarize(measuredRuns.flatMap(run => run.navigationStepDurationsMs)),
      expandToggleMs: summarize(measuredRuns.flatMap(run =>
        run.expansionSamples.map(sample => sample.expandToggleMs),
      )),
      expandFilterLayoutMs: summarize(measuredRuns.flatMap(run =>
        run.expansionSamples.map(sample => sample.expandFilterLayoutMs),
      )),
      collapseToggleMs: summarize(measuredRuns.flatMap(run =>
        run.expansionSamples.map(sample => sample.collapseToggleMs),
      )),
      collapseFilterLayoutMs: summarize(measuredRuns.flatMap(run =>
        run.expansionSamples.map(sample => sample.collapseFilterLayoutMs),
      )),
    },
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(
    `[perf:#734:node] nodes=${reference.graphWitness.engineNodeCount} ` +
    `mainlineSteps=${reference.navigationSteps} ` +
    `forkChildren=${reference.forkChildCount} cycles=${cycles} ` +
    `checksum=${reference.graphWitness.structuralChecksum}`,
  );
  console.log(`[perf:#734:node] wrote ${outputPath}`);
} catch (error) {
  console.error(`[perf:#734:node] FAILED: ${errorToMessage(error)}`);
  process.exitCode = 1;
} finally {
  if (vite) await vite.close();
}
