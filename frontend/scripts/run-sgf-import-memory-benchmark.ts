/**
 * Launch the standalone SGF import witness under its typed V8 memory contract.
 * The lightweight launcher stays outside the constrained child process.
 *
 * License: Public Domain (The Unlicense)
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SGF_IMPORT_V8_MEMORY_LIMITS } from './sgf-import-memory-contract.ts';

const benchmarkPath = fileURLToPath(
  new URL('./sgf-import-memory-benchmark.mjs', import.meta.url),
);
const child = spawnSync(
  process.execPath,
  [
    '--max-old-space-size=' + SGF_IMPORT_V8_MEMORY_LIMITS.oldSpaceLimitMiB,
    '--max-semi-space-size=' + SGF_IMPORT_V8_MEMORY_LIMITS.semiSpaceLimitMiB,
    benchmarkPath,
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit' },
);

if (child.error !== undefined) {
  console.error('[sgf-import-node] failed to start the benchmark process:', child.error);
  process.exitCode = 1;
} else if (child.signal !== null) {
  console.error('[sgf-import-node] benchmark process terminated by ' + child.signal + '.');
  process.exitCode = 1;
} else {
  process.exitCode = child.status ?? 1;
}
