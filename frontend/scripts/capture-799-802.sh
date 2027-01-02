#!/usr/bin/env bash
# One-command, matched SPA outcome capture for LengYue #799 and #802.
# Usage from any directory inside the repository checkout:
#   bash frontend/scripts/capture-799-802.sh
# Or run it without checkout from the published runner branch:
#   git fetch origin perf/784-outcome-captures && PERF784_RUNNER_REF=origin/perf/784-outcome-captures bash <(git show origin/perf/784-outcome-captures:frontend/scripts/capture-799-802.sh)
# Creates detached temporary worktrees only; never checks out or modifies the caller's branch.
set -Eeuo pipefail

# ------------------------------ fixed design ------------------------------
readonly PRE_799="3b84ed0c8568f56b36e4f171fa77cbefc62d68a9"
readonly POST_799="5a97b0502498355b86781301c6ef5ce454a20761"
readonly PRE_802="5a97b0502498355b86781301c6ef5ce454a20761"
readonly POST_802="fd883e90bbbe5b7fb835cf33303e68f45e892658"
readonly HIGH_FANOUT="frontend/performance/sgf-load/fixtures/shared/high-fanout.sgf"
readonly CAPTURE_API_ORIGIN="http://lengyue-capture.invalid"
readonly PORT_PRE799="5174"
readonly PORT_POST799="5175"
readonly PORT_POST802="5176"
readonly SAMPLING_INTERVAL_BYTES="16384"
readonly RUNNER_REF="${PERF784_RUNNER_REF:-HEAD}"

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "ERROR: run this script from inside a LengYue Git checkout." >&2
  exit 2
}

NODE_BIN="${NODE_BIN:-node}"
NPM_BIN="${NPM_BIN:-npm}"
PYTHON_BIN="${PYTHON_BIN:-python3}"
CURL_BIN="${CURL_BIN:-curl}"

NODE_VERSION="$("$NODE_BIN" --version)"
if [[ ! "$NODE_VERSION" =~ ^v26\. ]]; then
  echo "ERROR: this capture requires Node 26; found $NODE_VERSION." >&2
  exit 2
fi

if [[ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
  echo "ERROR: headed capture requires an active graphical display (DISPLAY or WAYLAND_DISPLAY)." >&2
  exit 2
fi

CHROME_BIN="${CHROME_BIN:-}"
if [[ -z "$CHROME_BIN" ]]; then
  for candidate in google-chrome google-chrome-stable chromium chromium-browser; do
    if command -v "$candidate" >/dev/null 2>&1; then
      CHROME_BIN="$(command -v "$candidate")"
      break
    fi
  done
fi
if [[ -z "$CHROME_BIN" || ! -x "$CHROME_BIN" ]]; then
  echo "ERROR: Chromium/Chrome executable not found. Set CHROME_BIN=/absolute/path/to/chrome." >&2
  exit 2
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="${OUT_DIR:-$HOME/w/capture_output/799-802-$STAMP}"
if [[ -e "$OUT_DIR" ]]; then
  echo "ERROR: output directory already exists: $OUT_DIR" >&2
  exit 2
fi
mkdir -p "$OUT_DIR"
readonly OUT_DIR
readonly TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lengyue-799-802.XXXXXX")"
readonly WT_PRE799="$TMP_DIR/pre-799"
readonly WT_POST799="$TMP_DIR/post-799"
readonly WT_POST802="$TMP_DIR/post-802"
readonly CONFIG_PRE799="$TMP_DIR/vite-pre-799.mjs"
readonly CONFIG_POST799="$TMP_DIR/vite-post-799.mjs"
readonly CONFIG_POST802="$TMP_DIR/vite-post-802.mjs"
readonly MANIFEST="$OUT_DIR/run-manifest.tsv"
: > "$MANIFEST"

SERVER_PIDS=()
WORKTREES=()
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  for pid in "${SERVER_PIDS[@]:-}"; do
    kill "$pid" >/dev/null 2>&1 || true
  done
  for pid in "${SERVER_PIDS[@]:-}"; do
    wait "$pid" >/dev/null 2>&1 || true
  done
  for wt in "${WORKTREES[@]:-}"; do
    git -C "$ROOT" worktree remove --force "$wt" >/dev/null 2>&1 || true
  done
  rm -rf "$TMP_DIR"
  if [[ $status -eq 0 ]]; then
    echo
    echo "Capture artifacts: $OUT_DIR"
  else
    echo >&2
    echo "CAPTURE FAILED (exit $status). Partial artifacts and logs are retained at: $OUT_DIR" >&2
    echo "No missing measurement will be represented as a successful result." >&2
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

log() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
fail() { echo "ERROR: $*" >&2; exit 1; }

# ---------------------------- source admission ----------------------------
for sha in "$PRE_799" "$POST_799" "$POST_802"; do
  if ! git -C "$ROOT" cat-file -e "$sha^{commit}" 2>/dev/null; then
    log "Fetching missing source object $sha from origin"
    git -C "$ROOT" fetch --no-tags origin "$sha"
  fi
  git -C "$ROOT" cat-file -e "$sha^{commit}" 2>/dev/null || fail "source commit unavailable: $sha"
done

lock_hash() { git -C "$ROOT" show "$1:frontend/package-lock.json" | sha256sum | awk '{print $1}'; }
fixture_hash() { git -C "$ROOT" show "$1:$HIGH_FANOUT" | git hash-object --stdin; }
LOCK_PRE="$(lock_hash "$PRE_799")"
LOCK_POST="$(lock_hash "$POST_799")"
LOCK_802="$(lock_hash "$POST_802")"
[[ "$LOCK_PRE" == "$LOCK_POST" && "$LOCK_PRE" == "$LOCK_802" ]] || fail "package-lock.json differs across source points; refusing a cross-install comparison."
package_hash() { git -C "$ROOT" show "$1:frontend/package.json" | sha256sum | awk '{print $1}'; }
PACKAGE_PRE="$(package_hash "$PRE_799")"
PACKAGE_POST="$(package_hash "$POST_799")"
PACKAGE_802="$(package_hash "$POST_802")"
[[ "$PACKAGE_PRE" == "$PACKAGE_POST" && "$PACKAGE_PRE" == "$PACKAGE_802" ]] || fail "package.json differs across source points; refusing a cross-install comparison."
FIXTURE_PRE="$(fixture_hash "$PRE_799")"
FIXTURE_POST="$(fixture_hash "$POST_799")"
[[ "$FIXTURE_PRE" == "$FIXTURE_POST" ]] || fail "#799 high-fan-out fixture changed between pre/post source points."

log "Source admission passed (runner tooling ref: $RUNNER_REF)"
printf '  #799 before: %s\n  #799 after:  %s\n  #802 before: %s\n  #802 after:  %s\n  package-lock SHA256: %s\n  package.json SHA256:   %s\n  #799 fixture Git blob: %s\n' \
  "$PRE_799" "$POST_799" "$PRE_802" "$POST_802" "$LOCK_PRE" "$PACKAGE_PRE" "$FIXTURE_PRE" | tee "$OUT_DIR/source-admission.txt"

# ------------------------- detached source worktrees ----------------------
log "Creating detached temporary worktrees"
git -C "$ROOT" worktree add --detach "$WT_PRE799" "$PRE_799" >/dev/null
WORKTREES+=("$WT_PRE799")
git -C "$ROOT" worktree add --detach "$WT_POST799" "$POST_799" >/dev/null
WORKTREES+=("$WT_POST799")
git -C "$ROOT" worktree add --detach "$WT_POST802" "$POST_802" >/dev/null
WORKTREES+=("$WT_POST802")

# Install exactly once from the measured lockfile, then share that immutable
# dependency tree with all three detached source worktrees.
if [[ -d "$ROOT/frontend/node_modules" && "$(sha256sum "$ROOT/frontend/package-lock.json" | awk '{print $1}')" == "$LOCK_PRE" ]]; then
  NODE_MODULES="$ROOT/frontend/node_modules"
else
  log "Installing the admitted frontend lockfile once (npm ci)"
  (cd "$WT_POST799/frontend" && "$NPM_BIN" ci)
  NODE_MODULES="$WT_POST799/frontend/node_modules"
fi
for wt in "$WT_PRE799" "$WT_POST799" "$WT_POST802"; do
  if [[ "$wt/frontend/node_modules" != "$NODE_MODULES" ]]; then
    rm -rf "$wt/frontend/node_modules"
    ln -s "$NODE_MODULES" "$wt/frontend/node_modules"
  fi
done

# Use one driver and metadata contract from this runner branch for every source
# point. The #799 pre-source predates the modern driver and metadata module;
# copying avoids a false capture-harness mismatch across the source comparison.
"$PYTHON_BIN" - "$ROOT" "$RUNNER_REF" "$TMP_DIR" <<'PYRUNNER'
from pathlib import Path
import subprocess, sys
root, ref, temp = map(Path, sys.argv[1:])
for repo_path, output_name in [
    ('frontend/scripts/perf-capture.mjs', 'capture-one-shot.mjs'),
    ('frontend/scripts/perf-browser-metadata.ts', 'perf-browser-metadata.ts'),
]:
    data = subprocess.run(
        ['git', '-C', str(root), 'show', f'{ref}:{repo_path}'],
        check=True, stdout=subprocess.PIPE,
    ).stdout
    (temp / output_name).write_bytes(data)
PYRUNNER

# -------------------------- instrumentation plugin ------------------------
cat > "$TMP_DIR/capture-transform.mjs" <<'JS'
export function createCapturePlugin() {
  function replaceExactlyOnce(source, anchor, replacement, description) {
    const count = source.split(anchor).length - 1;
    if (count !== 1) {
      throw new Error(description + ': expected exactly one source anchor, found ' + count + '.');
    }
    return source.replace(anchor, replacement);
  }

  function instrumentComputed(source, name, endMarker) {
    const declaration = 'const ' + name + ' = computed';
    const declarationCount = source.split(declaration).length - 1;
    if (declarationCount !== 1) {
      throw new Error('TreeWidget ' + name + ': expected one computed declaration, found ' + declarationCount + '.');
    }
    const start = source.indexOf(declaration);
    const end = source.indexOf(endMarker, start + declaration.length);
    if (end < 0) throw new Error('TreeWidget ' + name + ': computed end marker absent after declaration.');
    const segment = source.slice(start, end);
    const arrow = segment.indexOf('=> {');
    if (arrow < 0) throw new Error('TreeWidget ' + name + ': callback body absent.');
    const trimmed = segment.trimEnd();
    const suffix = trimmed.endsWith('}));') ? '}));' : trimmed.endsWith('});') ? '});' : null;
    if (suffix === null) {
      throw new Error('TreeWidget ' + name + ': unsupported computed terminator; refusing partial instrumentation.');
    }
    const closeAt = trimmed.lastIndexOf(suffix);
    const prefix = segment.slice(0, arrow + '=> {'.length);
    const body = segment.slice(arrow + '=> {'.length, closeAt);
    const tail = segment.slice(trimmed.length);
    const instrumented = prefix + `
  const __captureProjectionSink = globalThis.__captureProjectionMetrics;
  const __captureProjectionEnabled = __captureProjectionSink?.isEnabled?.() === true;
  const __captureProjectionStartedAt = __captureProjectionEnabled ? performance.now() : 0;
  try {` + body + `
  } finally {
    if (__captureProjectionEnabled) {
      __captureProjectionSink.record('${name}', performance.now() - __captureProjectionStartedAt);
    }
  }
` + suffix + tail;
    return source.slice(0, start) + instrumented + source.slice(end);
  }

  const captureRuntime = `<script>
(() => {
  const samples = { nodeList: [], edges: [] };
  let enabled = true;
  let accepting = false;
  const percentile = (values, fraction) => {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
  };
  globalThis.__captureProjectionMetrics = Object.freeze({
    isEnabled: () => enabled && accepting,
    setEnabled(value) { enabled = value === true; accepting = false; },
    record(name, value) {
      if (!enabled || !accepting) return;
      if ((name !== 'nodeList' && name !== 'edges') || !Number.isFinite(value) || value < 0) {
        throw new Error('Invalid TreeWidget projection measurement.');
      }
      samples[name].push(value);
    },
    reset() { samples.nodeList.length = 0; samples.edges.length = 0; accepting = enabled; },
    stop() { accepting = false; },
    snapshot() {
      return Object.fromEntries(Object.entries(samples).map(([name, values]) => [name, {
        sampleCount: values.length,
        medianMs: percentile(values, 0.5),
        p90Ms: percentile(values, 0.9),
        minimumMs: values.length ? Math.min(...values) : null,
        maximumMs: values.length ? Math.max(...values) : null,
        totalMs: values.reduce((sum, value) => sum + value, 0),
        samples: [...values],
      }]));
    },
  });
})();
</script>`;

  const capturePlugin = {
    name: 'lengyue-one-shot-799-802-evidence',
    enforce: 'pre',
    transformIndexHtml(html) {
      if (!html.includes('<head>')) throw new Error('Could not inject capture metrics into index.html.');
      return html.replace('<head>', '<head>' + captureRuntime);
    },
    transform(code, id) {
      if (id.includes('/components/tree/TreeWidget.vue') && !id.includes('?')) {
        let transformed = code;
        transformed = instrumentComputed(transformed, 'nodeList', '// card-position-annotations Stage B');
        transformed = instrumentComputed(transformed, 'edges', '// Dispatch L2b');
        return { code: transformed, map: null };
      }
      if (id.endsWith('/treeFilterLayoutNavigationScenario.ts')) {
        const start = '        observer.clearSynchronousPhases();';
        let transformed = replaceExactlyOnce(
          code,
          start,
          start + "\n        globalThis.__captureProjectionMetrics?.reset();\n        await globalThis.__captureStartAllocationProfile?.();",
          '#799 measured-window start',
        );
        const endAnchor = '        const measuredDurationMs = monotonicNow() - measuredStartedAt;';
        transformed = replaceExactlyOnce(
          transformed,
          endAnchor,
          endAnchor + "\n        globalThis.__captureProjectionMetrics?.stop();\n        await globalThis.__captureStopAllocationProfile?.();",
          '#799 measured-window stop',
        );
        const rawAnchor = "          renderedTreeNodeCount: document.querySelectorAll('[data-tree-node-id]').length,";
        transformed = replaceExactlyOnce(
          transformed,
          rawAnchor,
          "          rawTreeLayoutSamples: { visibleSubtreeFilter: filterSamples, treeLayout: layoutSamples },\n" + rawAnchor,
          '#799 raw phase insertion',
        );
        return { code: transformed, map: null };
      }
      if (id.endsWith('/rootedTreeExpansionScenario.ts')) {
        const startAnchor = '        observer.clear();\n        const measuredByRepetition: CycleMeasurement[][] = [];';
        let transformed = replaceExactlyOnce(
          code,
          startAnchor,
          '        observer.clear();\n        globalThis.__captureProjectionMetrics?.reset();\n        await globalThis.__captureStartAllocationProfile?.();\n        const measuredByRepetition: CycleMeasurement[][] = [];',
          '#802 measured-window start',
        );
        const endAnchor = '        const measured = measuredByRepetition.flat();';
        transformed = replaceExactlyOnce(
          transformed,
          endAnchor,
          endAnchor + "\n        globalThis.__captureProjectionMetrics?.stop();\n        await globalThis.__captureStopAllocationProfile?.();",
          '#802 measured-window stop',
        );
        return { code: transformed, map: null };
      }
      return null;
    },
  };
  return capturePlugin;
}

JS

cat > "$TMP_DIR/vite-capture-config-template.mjs" <<'JS'
import { pathToFileURL } from 'node:url';
import { createCapturePlugin } from './capture-transform.mjs';

const baseConfigPath = process.env.CAPTURE_BASE_CONFIG;
if (!baseConfigPath) throw new Error('CAPTURE_BASE_CONFIG is required.');
const imported = await import(pathToFileURL(baseConfigPath).href);
const base = imported.default;
if (!base || !Array.isArray(base.plugins)) throw new Error('Could not load the source worktree Vite configuration.');

export default { ...base, plugins: [createCapturePlugin(), ...base.plugins] };

JS

cat > "$TMP_DIR/preflight-capture-sources.mjs" <<'JS'
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCapturePlugin } from './capture-transform.mjs';

const [pre799, post799, post802] = process.argv.slice(2);
if (!pre799 || !post799 || !post802) throw new Error('Three source worktree paths are required.');
const plugin = createCapturePlugin();
const cases = [
  { label: '#799 pre TreeWidget', root: pre799, path: 'frontend/src/components/tree/TreeWidget.vue', kind: 'tree' },
  { label: '#799 post TreeWidget', root: post799, path: 'frontend/src/components/tree/TreeWidget.vue', kind: 'tree' },
  { label: '#802 post TreeWidget', root: post802, path: 'frontend/src/components/tree/TreeWidget.vue', kind: 'tree' },
  { label: '#799 pre scenario', root: pre799, path: 'frontend/src/composables/perf/treeFilterLayoutNavigationScenario.ts', kind: 'navigation' },
  { label: '#799 post scenario', root: post799, path: 'frontend/src/composables/perf/treeFilterLayoutNavigationScenario.ts', kind: 'navigation' },
  { label: '#802 pre scenario', root: post799, path: 'frontend/src/composables/perf/rootedTreeExpansionScenario.ts', kind: 'expansion' },
  { label: '#802 post scenario', root: post802, path: 'frontend/src/composables/perf/rootedTreeExpansionScenario.ts', kind: 'expansion' },
];
for (const item of cases) {
  const source = await readFile(join(item.root, item.path), 'utf8');
  const id = join(item.root, item.path);
  const result = plugin.transform(source, id);
  if (!result || typeof result.code !== 'string' || result.code.length <= source.length) {
    throw new Error(item.label + ': transform did not produce instrumented source.');
  }
  if (item.kind === 'tree') {
    for (const name of ['nodeList', 'edges']) {
      if (!result.code.includes("__captureProjectionSink.record('" + name + "'")) {
        throw new Error(item.label + ': missing ' + name + ' timing wrapper.');
      }
    }
  } else {
    if (!result.code.includes('__captureProjectionMetrics?.reset()') ||
        !result.code.includes('__captureProjectionMetrics?.stop()')) {
      throw new Error(item.label + ': missing bounded measurement-window hooks.');
    }
    if (item.kind === 'navigation' && !result.code.includes('rawTreeLayoutSamples')) {
      throw new Error(item.label + ': missing raw filter/layout sample export.');
    }
  }
}
const injectedHtml = plugin.transformIndexHtml('<html><head></head><body></body></html>');
if (!injectedHtml.includes('__captureProjectionMetrics')) {
  throw new Error('Capture metrics runtime was not injected into index.html.');
}
console.log('Capture source preflight passed: all seven revision/source combinations and HTML injection.');

JS

make_vite_config() {
  local wt="$1" config="$2"
  cp "$TMP_DIR/vite-capture-config-template.mjs" "$config"
  # CAPTURE_BASE_CONFIG is supplied to Vite at launch; the same external config is used for each worktree.
}
make_vite_config "$WT_PRE799" "$CONFIG_PRE799"
make_vite_config "$WT_POST799" "$CONFIG_POST799"
make_vite_config "$WT_POST802" "$CONFIG_POST802"

log "Preflighting instrumentation against every pinned source revision"
"$NODE_BIN" "$TMP_DIR/preflight-capture-sources.mjs" "$WT_PRE799" "$WT_POST799" "$WT_POST802"

# ---------------------- patch isolated capture driver ---------------------
patch_capture_driver() {
  local driver="$1"
  "$PYTHON_BIN" - "$driver" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
s = path.read_text()

def rep(old, new, description):
    global s
    count = s.count(old)
    if count != 1:
        raise SystemExit(f"capture-driver patch refused: {description}: expected one anchor, found {count}")
    s = s.replace(old, new, 1)


offline_api_helper = '\n'.join([
"const CAPTURE_API_ORIGIN = 'http://lengyue-capture.invalid';",
"const CAPTURE_API_POLICY = new Map([",
"  ['GET /auth/me', { status: 200, body: { id: 424242, username: 'capture-user', has_password: false } }],",
"  ['GET /documents/user_workspace_01', { status: 200, body: { data: {} } }],",
"  ['GET /stats/tags', { status: 200, body: [] }],",
"  ['GET /cards/hashes', { status: 200, body: [] }],",
"  ['GET /analysis-bundles', { status: 200, body: [] }],",
"  ['GET /resources/visit-distribution', { status: 200, body: { name: 'visit-distribution', content: { quantiles: [0, 1] } } }],",
"  ['GET /qeubo/experiment/status', { status: 404, body: { detail: 'No experiment exists in the offline capture fixture.' } }],",
"]);",
"const captureApiRequests = [];",
"const blockedWorkspaceWrites = [];",
"const unexpectedOutboundRequests = [];",
"const captureAppOrigin = new URL(url).origin;",
"function captureApiSandboxSnapshot() {",
"  return { origin: CAPTURE_API_ORIGIN, mode: 'offline-fixtures-fail-closed', handledRequests: [...captureApiRequests], blockedWorkspaceWrites: [...blockedWorkspaceWrites], unexpectedOutboundRequests: [...unexpectedOutboundRequests] };",
"}",
"function assertCaptureApiIsolation(stage) {",
"  if (blockedWorkspaceWrites.length > 0) throw new Error('Offline capture refused workspace writes during ' + stage + ': ' + JSON.stringify(blockedWorkspaceWrites));",
"  if (unexpectedOutboundRequests.length > 0) throw new Error('Offline capture blocked unexpected outbound requests during ' + stage + ': ' + JSON.stringify(unexpectedOutboundRequests));",
"}",
"async function installCaptureApiSandbox(context) {",
"  await context.addInitScript(() => { localStorage.setItem('auth_token', 'offline-capture-token'); localStorage.setItem('auth_username', 'capture-user'); });",
"  await context.route('**/*', async route => {",
"    const request = route.request();",
"    const requestUrl = new URL(request.url());",
"    const method = request.method().toUpperCase();",
"    const path = requestUrl.pathname;",
"    if (requestUrl.origin === captureAppOrigin) { await route.continue(); return; }",
"    if (requestUrl.origin !== CAPTURE_API_ORIGIN) { unexpectedOutboundRequests.push({ method, url: request.url(), reason: 'outside app/API origins' }); await route.abort('blockedbyclient'); return; }",
"    const requestHeaders = request.headers();",
"    const corsHeaders = { 'access-control-allow-origin': requestHeaders.origin ?? captureAppOrigin, 'access-control-allow-credentials': 'true', 'access-control-allow-methods': 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-allow-headers': requestHeaders['access-control-request-headers'] ?? 'authorization,content-type', vary: 'Origin' };",
"    if (method === 'OPTIONS') { captureApiRequests.push({ method, path, status: 204, fixture: 'cors-preflight' }); await route.fulfill({ status: 204, headers: corsHeaders, body: '' }); return; }",
"    if (path.startsWith('/documents/') && !['GET', 'HEAD'].includes(method)) { blockedWorkspaceWrites.push({ method, path }); await route.fulfill({ status: 403, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ detail: 'Workspace writes are blocked by the offline performance-capture fixture.' }) }); return; }",
"    const fixture = CAPTURE_API_POLICY.get(method + ' ' + path);",
"    if (!fixture) { unexpectedOutboundRequests.push({ method, url: request.url(), reason: 'unmapped API request' }); await route.fulfill({ status: 501, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ detail: 'Unmapped API request refused by offline capture fixture.' }) }); return; }",
"    captureApiRequests.push({ method, path, status: fixture.status });",
"    await route.fulfill({ status: fixture.status, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify(fixture.body) });",
"  });",
"}",
])
rep("const cpuProfile = argv.includes('--cpu-profile');",
    offline_api_helper + '\nconst cpuProfile = argv.includes('--cpu-profile');',
    'inject offline API fixture runtime')
rep('  const context = benchmarkSession.context;\n  if (!persist) {',
    '  const context = benchmarkSession.context;\n  await installCaptureApiSandbox(context);\n  if (!persist) {',
    'install offline API fixture before navigation')
rep("  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});",
    "  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});\n  assertCaptureApiIsolation('SPA bootstrap');",
    'fail closed after SPA bootstrap')
rep("const cpuProfile = argv.includes('--cpu-profile');",
    "const cpuProfile = argv.includes('--cpu-profile');\nconst allocationProfileEnabled = argv.includes('--allocation-profile');",
    'allocation mode flag')

profile_helper = '\n'.join([
"function summarizeAllocationProfile(profile) {",
"  const totals = { totalSampledSelfBytes: 0, treeWidgetDirectSampledBytes: 0, treeWidgetInclusiveSampledBytes: 0 };",
"  const frames = new Map();",
"  function visit(node, insideTreeWidget = false) {",
"    const frame = node.callFrame ?? {};",
"    const url = String(frame.url ?? '');",
"    const direct = /TreeWidget\\.vue/i.test(url);",
"    const inclusive = insideTreeWidget || direct;",
"    const size = Number(node.selfSize ?? 0);",
"    if (Number.isFinite(size) && size > 0) {",
"      totals.totalSampledSelfBytes += size;",
"      if (direct) totals.treeWidgetDirectSampledBytes += size;",
"      if (inclusive) totals.treeWidgetInclusiveSampledBytes += size;",
"      const key = `${frame.functionName ?? '(anonymous)'} | ${url} | ${frame.lineNumber ?? 0}`;",
"      frames.set(key, (frames.get(key) ?? 0) + size);",
"    }",
"    for (const child of node.children ?? []) visit(child, inclusive);",
"  }",
"  visit(profile.head);",
"  const sampledBytesFromSamples = Array.isArray(profile.samples)",
"    ? profile.samples.reduce((sum, sample) => sum + Number(sample.size ?? 0), 0)",
"    : null;",
"  return { ...totals, sampleCount: Array.isArray(profile.samples) ? profile.samples.length : null, sampledBytesFromSamples,",
"    topFrames: [...frames.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([frame, sampledBytes]) => ({ frame, sampledBytes })) };",
"}",
])
rep('function gitBlobShaFromText(content) {', profile_helper + '\nfunction gitBlobShaFromText(content) {', 'allocation profile summarizer')

rep('  const scenarioResultLines = [];\n  const scenarioProgress = [];\n  const pageErrors = [];',
    '  const scenarioResultLines = [];\n  const scenario782ResultLines = [];\n  let projectionMetrics = null;\n  let allocationProfileArtifact = null;\n  const scenarioProgress = [];\n  const pageErrors = [];',
    'scenario result collectors')
rep("    if (message.startsWith('PERF670_NAVIGATION_RESULT=')) {",
    "    if (message.startsWith('PERF782_RESULT=')) {\n      scenario782ResultLines.push(message.slice('PERF782_RESULT='.length));\n      console.log(`  [page:${m.type()}] ${message}`);\n      return;\n    }\n    if (message.startsWith('PERF670_NAVIGATION_RESULT=')) {",
    '#782 result console handler')
rep('  let client = null;\n  let scenarioStatus = { kind: \'not-started\' };',
    '  let client = null;\n  let allocationSamplingStarted = false;\n  let scenarioStatus = { kind: \'not-started\' };',
    'allocation sampling state')

rep("    console.log('[perf-capture] starting trace…');\n    await client.send('Tracing.start', {\n      transferMode: 'ReturnAsStream',\n      categories: TRACE_CATEGORIES,\n    });",
    "    if (!allocationProfileEnabled) {\n      console.log('[perf-capture] starting trace…');\n      await client.send('Tracing.start', {\n        transferMode: 'ReturnAsStream',\n        categories: TRACE_CATEGORIES,\n      });\n    }\n    if (allocationProfileEnabled) {\n      await client.send('HeapProfiler.enable');\n      await page.exposeFunction('__captureStartAllocationProfile', async () => {\n        if (allocationSamplingStarted) throw new Error('Allocation sampling was started twice.');\n        await client.send('HeapProfiler.startSampling', { samplingInterval: 16384 });\n        allocationSamplingStarted = true;\n      });\n      await page.exposeFunction('__captureStopAllocationProfile', async () => {\n        if (!allocationSamplingStarted) throw new Error('Allocation sampling stop had no matching start.');\n        const stopped = await client.send('HeapProfiler.stopSampling');\n        allocationSamplingStarted = false;\n        const profile = stopped.profile;\n        const summary = summarizeAllocationProfile(profile);\n        const allocationPath = outPath.replace(/\\.json$/u, '') + '.allocation-profile.json';\n        await mkdir(outDir, { recursive: true });\n        await writeFile(allocationPath, JSON.stringify({ samplingIntervalBytes: 16384, profile }, null, 2) + '\\n', 'utf8');\n        allocationProfileArtifact = { path: allocationPath, samplingIntervalBytes: 16384, ...summary };\n        console.log('CAPTURE_ALLOCATION_PROFILE=' + JSON.stringify(allocationProfileArtifact));\n      });\n    }",
    'bounded allocation sampler callbacks')

rep("    console.log('[perf-capture] running scenario…');\n    await page.evaluate(\n      ({ name, c }) => window.__perfScenario.run(name, c),\n      { name: scenario, c: cfg },\n    );\n    console.log('[perf-capture] scenario complete; ending trace…');",
    "    console.log('[perf-capture] running scenario…');\n    await page.evaluate(\n      enabled => globalThis.__captureProjectionMetrics?.setEnabled?.(enabled),\n      !allocationProfileEnabled,\n    );\n    await page.evaluate(\n      ({ name, c }) => window.__perfScenario.run(name, c),\n      { name: scenario, c: cfg },\n    );\n    projectionMetrics = await page.evaluate(() => globalThis.__captureProjectionMetrics?.snapshot?.() ?? null);\n    if (!projectionMetrics) throw new Error('Capture projection instrumentation was not installed.');\n    console.log('CAPTURE_PROJECTION_METRICS=' + JSON.stringify(projectionMetrics));\n    if (allocationProfileEnabled && (allocationSamplingStarted || !allocationProfileArtifact)) {\n      throw new Error('Scenario did not close its bounded allocation-sampling window.');\n    }\n    console.log('[perf-capture] scenario complete; ending trace…');",
    'normal capture completion')
rep("      { name: scenario, c: cfg },\n    );\n    projectionMetrics = await page.evaluate(() => globalThis.__captureProjectionMetrics?.snapshot?.() ?? null);",
    "      { name: scenario, c: cfg },\n    );\n    assertCaptureApiIsolation('scenario execution');\n    console.log('CAPTURE_API_SANDBOX=' + JSON.stringify(captureApiSandboxSnapshot()));\n    projectionMetrics = await page.evaluate(() => globalThis.__captureProjectionMetrics?.snapshot?.() ?? null);",
    'audit all browser requests after scenario')

# The eight allocation captures use the bounded HeapProfiler window only; do not emit
# eight redundant timeline traces or pay tracing overhead in allocation attribution.
trace_start = s.index("    console.log('[perf-capture] scenario complete; ending trace…');")
trace_end = s.index("\n  if (scenario === 'tree-filter-layout-navigation' && !diagnostic) {", trace_start)
trace_block = s[trace_start:trace_end]
s = s[:trace_start] + "    if (!allocationProfileEnabled) {\n" + trace_block + "\n    }\n" + s[trace_end:]

rep('      result: scenarioResult,\n    };',
    '      result: scenarioResult,\n      projectionMetrics,\n      allocationProfile: allocationProfileArtifact,\n      captureApiSandbox: captureApiSandboxSnapshot(),\n    };',
    '#670 summary enrichment')
rep('      tracePath: outPath,', '      tracePath: allocationProfileEnabled ? null : outPath,', '#670 optional trace path')

root_summary = '\n'.join([
"  if (scenario === 'tree-expand-collapse' && !diagnostic) {",
"    if (scenario782ResultLines.length !== 1) throw new Error('Expected exactly one PERF782_RESULT record; observed ' + scenario782ResultLines.length + '.');",
"    let scenarioResult;",
"    try { scenarioResult = JSON.parse(scenario782ResultLines[0]); }",
"    catch (error) { throw new Error('PERF782_RESULT was not valid JSON: ' + String(error)); }",
"    const summaryPath = outPath.endsWith('.json') ? outPath.slice(0, -5) + '.summary.json' : outPath + '.summary.json';",
"    const workingTreeStatus = gitValue(['status', '--porcelain', '--untracked-files=all']);",
"    const summary = { schemaVersion: 1, capturedAt: new Date().toISOString(), scenario: 'tree-expand-collapse',",
"      source: { commitSha: gitValue(['rev-parse', 'HEAD']), workingTreeClean: (workingTreeStatus ?? null) === '' },",
"      browser: browserMetadata, tracePath: allocationProfileEnabled ? null : outPath, result: scenarioResult, projectionMetrics, allocationProfile: allocationProfileArtifact, captureApiSandbox: captureApiSandboxSnapshot() };",
"    await mkdir(outDir, { recursive: true });",
"    await writeFile(summaryPath, JSON.stringify(summary, null, 2) + String.fromCharCode(10), 'utf8');",
"    console.log('[perf-capture] wrote rooted-tree expansion summary → ' + summaryPath);",
"  }",
])
rep('  if (!diagnostic) {\n    console.log(`[perf-capture] analyze: node scripts/perf-trace-parse.mjs ${outPath}`);',
    root_summary + '\n  if (!diagnostic && !allocationProfileEnabled) {\n    console.log(`[perf-capture] analyze: node scripts/perf-trace-parse.mjs ${outPath}`);',
    '#782 summary insertion')
path.write_text(s)
PY
}

patch_capture_driver "$TMP_DIR/capture-one-shot.mjs"
for wt in "$WT_PRE799" "$WT_POST799" "$WT_POST802"; do
  cp "$TMP_DIR/capture-one-shot.mjs" "$wt/frontend/scripts/.capture-one-shot.mjs"
  cp "$TMP_DIR/perf-browser-metadata.ts" "$wt/frontend/scripts/perf-browser-metadata.ts"
  printf '\n/frontend/scripts/.capture-one-shot.mjs\n/frontend/scripts/perf-browser-metadata.ts\n' >> "$(git -C "$wt" rev-parse --git-path info/exclude)"
done

# ------------------------------- Vite servers ------------------------------
start_server() {
  local key="$1" wt="$2" port="$3" config="$4"
  local log_file="$OUT_DIR/server-$key.log"
  log "Starting Vite server for $key on port $port"
  (
    cd "$wt/frontend"
    export CAPTURE_BASE_CONFIG="$wt/frontend/vite.config.ts"
    export VITE_API_BASE_URL="$CAPTURE_API_ORIGIN"
    exec "$NODE_BIN" node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$port" --strictPort --config "$config"
  ) >"$log_file" 2>&1 &
  local pid=$!
  SERVER_PIDS+=("$pid")
  local ready=0
  for _ in $(seq 1 90); do
    if ! kill -0 "$pid" >/dev/null 2>&1; then
      cat "$log_file" >&2
      fail "Vite server $key exited during startup (port collision or configuration error)."
    fi
    local command_line
    command_line="$(ps -p "$pid" -o args= 2>/dev/null || true)"
    [[ "$command_line" == *"$config"* ]] || fail "Vite process identity mismatch for $key; refusing to capture against an ambient server."
    if "$CURL_BIN" -fsS "http://127.0.0.1:$port/" | grep -q '__captureProjectionMetrics'; then
      ready=1
      break
    fi
    sleep 1
  done
  [[ $ready -eq 1 ]] || { cat "$log_file" >&2; fail "Vite server $key did not become ready."; }
}

log "Using isolated browser-side fixtures at $CAPTURE_API_ORIGIN; no backend process or endpoint is used."

start_server pre799 "$WT_PRE799" "$PORT_PRE799" "$CONFIG_PRE799"
start_server post799 "$WT_POST799" "$PORT_POST799" "$CONFIG_POST799"
start_server post802 "$WT_POST802" "$PORT_POST802" "$CONFIG_POST802"

# ------------------------------ run captures -------------------------------
run_capture() {
  local label="$1" wt="$2" port="$3" scenario="$4" mode="$5" fixture="${6:-}"
  local run_dir="$OUT_DIR/$label"
  local log_file="$run_dir/capture.log"
  mkdir -p "$run_dir"
  local args=("$scenario" --url "http://127.0.0.1:$port" --out "$run_dir" --headed --executable "$CHROME_BIN")
  [[ -n "$fixture" ]] && args+=(--sgf "$fixture")
  [[ "$mode" == "allocation" ]] && args+=(--allocation-profile)

  log "RUN $label ($mode; $scenario; source $(git -C "$wt" rev-parse --short HEAD))"
  local -a pipeline_status=()
  set +e
  (
    cd "$wt/frontend" &&
    exec "$NODE_BIN" scripts/.capture-one-shot.mjs "${args[@]}"
  ) 2>&1 | tee "$log_file"
  pipeline_status=("${PIPESTATUS[@]}")
  set -e
  local capture_status="${pipeline_status[0]:-1}"
  local tee_status="${pipeline_status[1]:-1}"
  if [[ "$capture_status" -ne 0 ]]; then
    fail "capture failed with exit $capture_status: $label (full log: $log_file)"
  fi
  if [[ "$tee_status" -ne 0 ]]; then
    fail "could not write/stream capture log (tee exit $tee_status): $label"
  fi

  local summary
  summary="$(find "$run_dir" -maxdepth 1 -name '*.summary.json' -type f -print -quit)"
  [[ -n "$summary" && -s "$summary" ]] || { cat "$log_file" >&2; fail "capture produced no summary: $label"; }
  printf '%s\t%s\t%s\t%s\n' "$label" "$(git -C "$wt" rev-parse HEAD)" "$mode" "$summary" >> "$MANIFEST"
  echo "  admitted summary: $summary"
}

HIGH_FANOUT_PRE="$WT_PRE799/$HIGH_FANOUT"
HIGH_FANOUT_POST="$WT_POST799/$HIGH_FANOUT"

# #799: A/B/B/A, normal unsampled timing, then a separate allocation-sampled A/B/B/A.
run_capture 799-pre-A1-timing "$WT_PRE799" "$PORT_PRE799" tree-filter-layout-navigation timing "$HIGH_FANOUT_PRE"
run_capture 799-post-B1-timing "$WT_POST799" "$PORT_POST799" tree-filter-layout-navigation timing "$HIGH_FANOUT_POST"
run_capture 799-post-B2-timing "$WT_POST799" "$PORT_POST799" tree-filter-layout-navigation timing "$HIGH_FANOUT_POST"
run_capture 799-pre-A2-timing "$WT_PRE799" "$PORT_PRE799" tree-filter-layout-navigation timing "$HIGH_FANOUT_PRE"

run_capture 799-pre-A1-allocation "$WT_PRE799" "$PORT_PRE799" tree-filter-layout-navigation allocation "$HIGH_FANOUT_PRE"
run_capture 799-post-B1-allocation "$WT_POST799" "$PORT_POST799" tree-filter-layout-navigation allocation "$HIGH_FANOUT_POST"
run_capture 799-post-B2-allocation "$WT_POST799" "$PORT_POST799" tree-filter-layout-navigation allocation "$HIGH_FANOUT_POST"
run_capture 799-pre-A2-allocation "$WT_PRE799" "$PORT_PRE799" tree-filter-layout-navigation allocation "$HIGH_FANOUT_PRE"

# #802: A/B/B/A on the identical 9,302-node rooted expansion scenario.
run_capture 802-pre-A1-timing "$WT_POST799" "$PORT_POST799" tree-expand-collapse timing
run_capture 802-post-B1-timing "$WT_POST802" "$PORT_POST802" tree-expand-collapse timing
run_capture 802-post-B2-timing "$WT_POST802" "$PORT_POST802" tree-expand-collapse timing
run_capture 802-pre-A2-timing "$WT_POST799" "$PORT_POST799" tree-expand-collapse timing

run_capture 802-pre-A1-allocation "$WT_POST799" "$PORT_POST799" tree-expand-collapse allocation
run_capture 802-post-B1-allocation "$WT_POST802" "$PORT_POST802" tree-expand-collapse allocation
run_capture 802-post-B2-allocation "$WT_POST802" "$PORT_POST802" tree-expand-collapse allocation
run_capture 802-pre-A2-allocation "$WT_POST799" "$PORT_POST799" tree-expand-collapse allocation

# --------------------------- validate + compare ---------------------------
cat > "$TMP_DIR/adjudicate.mjs" <<'JS'
import { readFile, writeFile } from 'node:fs/promises';

const [manifestPath, outputPath] = process.argv.slice(2);
if (!manifestPath || !outputPath) throw new Error('manifest and output paths are required');
const rows = (await readFile(manifestPath, 'utf8')).trim().split(/\r?\n/u).map(line => {
  const [label, sha, mode, summaryPath] = line.split('\t');
  if (!label || !sha || !mode || !summaryPath) throw new Error('Malformed run manifest row: ' + line);
  return { label, sha, mode, summaryPath, summary: JSON.parse('null') };
});
for (const row of rows) row.summary = JSON.parse(await readFile(row.summaryPath, 'utf8'));

const expected = {
  '799-pre': '3b84ed0c8568f56b36e4f171fa77cbefc62d68a9',
  '799-post': '5a97b0502498355b86781301c6ef5ce454a20761',
  '802-pre': '5a97b0502498355b86781301c6ef5ce454a20761',
  '802-post': 'fd883e90bbbe5b7fb835cf33303e68f45e892658',
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const run = label => {
  const row = rows.find(item => item.label === label);
  assert(row, 'Missing capture: ' + label);
  assert(row.summary.source?.commitSha === row.sha, 'Summary source SHA disagrees with manifest: ' + label);
  assert(row.summary.captureApiSandbox?.mode === 'offline-fixtures-fail-closed', 'Offline API sandbox provenance missing: ' + label);
  assert(row.summary.captureApiSandbox?.unexpectedOutboundRequests?.length === 0, 'Unexpected outbound requests were attempted: ' + label);
  assert(row.summary.captureApiSandbox?.blockedWorkspaceWrites?.length === 0, 'Workspace writes were attempted during capture: ' + label);
  const issueAndSide = label.split('-').slice(0, 2).join('-');
  assert(row.summary.source?.commitSha === expected[issueAndSide], 'Wrong source revision in ' + label);
  if (row.mode === 'timing') {
    assert(row.summary.projectionMetrics?.nodeList?.sampleCount > 0, 'No measured nodeList projection samples in ' + label);
    assert(row.summary.projectionMetrics?.edges?.sampleCount > 0, 'No measured edge projection samples in ' + label);
  }
  return row;
};
for (const row of rows) run(row.label);
assert(rows.length === 16, 'Expected exactly 16 capture records; found ' + rows.length);
const pairRows = (prefix, mode) => rows.filter(r => r.label.startsWith(prefix) && r.mode === mode);
const browserKey = summary => JSON.stringify(summary.browser);
const environmentKey = summary => {
  const e = summary.result?.environment;
  return JSON.stringify({ viewport: e?.viewport, deviceScaleFactor: e?.deviceScaleFactor, platform: e?.platform });
};
const requireMatchedEnvironment = (list, description) => {
  const browsers = new Set(list.map(r => browserKey(r.summary)));
  const environments = new Set(list.map(r => environmentKey(r.summary)));
  assert(browsers.size === 1, description + ': browser version/metadata differed across captures.');
  assert(environments.size === 1, description + ': viewport/device-scale/platform differed across captures.');
};
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return { sampleCount: 0, median: null, p90: null, min: null, max: null };
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { sampleCount: sorted.length, median, p90: sorted[Math.max(0, Math.ceil(sorted.length * 0.9) - 1)], min: sorted[0], max: sorted.at(-1) };
}
function flattenMetric(captures, key) {
  return captures.flatMap(r => r.summary.projectionMetrics[key].samples ?? []);
}
function allocationTotals(captures) {
  return captures.map(r => r.summary.allocationProfile).map(p => {
    assert(p && p.sampleCount > 0 && p.totalSampledSelfBytes > 0, 'Allocation profile absent/empty in ' + captures.find(r => r.summary.allocationProfile === p)?.label);
    return {
      sampleCount: p.sampleCount,
      totalSampledSelfBytes: p.totalSampledSelfBytes,
      treeWidgetDirectSampledBytes: p.treeWidgetDirectSampledBytes,
      treeWidgetInclusiveSampledBytes: p.treeWidgetInclusiveSampledBytes,
      path: p.path,
    };
  });
}
// #799 validation: exact graph/fixture witness, operation count, two ABBA timing + allocation samples per side.
const p799Timing = pairRows('799-', 'timing');
const p799Allocation = pairRows('799-', 'allocation');
assert(p799Timing.length === 4 && p799Allocation.length === 4, '#799 did not produce all eight required captures.');
requireMatchedEnvironment(p799Timing, '#799 timing');
requireMatchedEnvironment(p799Allocation, '#799 allocation');
requireMatchedEnvironment([...p799Timing, ...p799Allocation], '#799 all captures');
for (const r of p799Timing) {
  const result = r.summary.result;
  assert(result?.scenario === 'tree-filter-layout-navigation', '#799 scenario result missing: ' + r.label);
  assert(result.fixture?.engineNodeCount === 1049, '#799 fixture node count is not the admitted 1,049-node workload: ' + r.label);
  assert(result.protocol?.measuredVariationEdges > 0, '#799 measured no variation edges: ' + r.label);
  assert(result.scrolling?.actionCount === result.protocol.measuredVariationEdges * 2, '#799 navigation action count does not match the two-action-per-edge protocol: ' + r.label);
  assert(result.scrolling?.allNavigatedNodeCentersVisible === true, '#799 did not keep every navigated node center visible: ' + r.label);
  assert(result.treeLayoutPhases?.pairedRecomputeCount > 0, '#799 emitted no paired filter/layout samples: ' + r.label);
  assert(result.rawTreeLayoutSamples?.visibleSubtreeFilter?.length > 0 && result.rawTreeLayoutSamples?.treeLayout?.length > 0, '#799 raw phase samples are absent: ' + r.label);
  assert(result.rawTreeLayoutSamples.visibleSubtreeFilter.length === result.rawTreeLayoutSamples.treeLayout.length, '#799 raw filter/layout sample counts are not paired: ' + r.label);
  assert(result.treeLayoutPhases.visibleSubtreeFilter.sampleCount === result.treeLayoutPhases.treeLayout.sampleCount, '#799 filter/layout sample counts are not paired: ' + r.label);
}
for (const r of p799Allocation) {
  const result = r.summary.result;
  assert(result?.scenario === 'tree-filter-layout-navigation' && result.fixture?.engineNodeCount === 1049, '#799 allocation scenario/fixture mismatch: ' + r.label);
  assert(r.summary.allocationProfile?.sampleCount > 0 && r.summary.allocationProfile?.totalSampledSelfBytes > 0, '#799 allocation profile missing: ' + r.label);
}
const p799Witness = p799Timing[0].summary.result;
for (const r of [...p799Timing, ...p799Allocation]) {
  const x = r.summary.result;
  assert(x.fixture.structuralChecksum === p799Witness.fixture.structuralChecksum, '#799 structural checksum changed between captures: ' + r.label);
  assert(x.protocol.totalVariationEdges === p799Witness.protocol.totalVariationEdges, '#799 variation edge count changed: ' + r.label);
  assert(x.protocol.measuredVariationEdges === p799Witness.protocol.measuredVariationEdges, '#799 measured variation count changed: ' + r.label);
}
const p799Pre = p799Timing.filter(r => r.label.includes('pre-'));
const p799Post = p799Timing.filter(r => r.label.includes('post-'));
const p799TimingMetric = name => {
  const raw = captures => captures.flatMap(r => r.summary.result.rawTreeLayoutSamples[name]);
  return { before: stats(raw(p799Pre)), after: stats(raw(p799Post)) };
};
const p799NavigationMetric = selector => {
  const raw = captures => captures.flatMap(r => r.summary.result.variationNavigation.samples.map(selector));
  return { before: stats(raw(p799Pre)), after: stats(raw(p799Post)) };
};
const p799 = {
  sourceBefore: expected['799-pre'], sourceAfter: expected['799-post'],
  captureHarnessCaveat: 'The capture driver/scenario changed between these source points due #796. This report verifies fixture identity, graph checksum, measured edge/action counts, and browser/viewport identity; it does not claim byte-identical harness code.',
  workload: {
    engineNodeCount: p799Witness.fixture.engineNodeCount,
    structuralChecksum: p799Witness.fixture.structuralChecksum,
    totalVariationEdges: p799Witness.protocol.totalVariationEdges,
    measuredVariationEdges: p799Witness.protocol.measuredVariationEdges,
    navigationActions: p799Witness.scrolling.actionCount,
  },
  purePhases: {
    visibleSubtreeFilter: p799TimingMetric('visibleSubtreeFilter'),
    treeLayout: p799TimingMetric('treeLayout'),
  },
  endToEnd: {
    measuredVariationNavigationDurationMs: stats(p799Timing.map(r => r.summary.result.protocol.measuredDurationMs)),
    enterDispatch: p799NavigationMetric(sample => sample.enter.dispatchMs),
    enterTwoFrame: p799NavigationMetric(sample => sample.enter.twoFrameMs),
    returnDispatch: p799NavigationMetric(sample => sample.returnToFork.dispatchMs),
    returnTwoFrame: p799NavigationMetric(sample => sample.returnToFork.twoFrameMs),
  },
  treeWidgetProjection: {
    nodeListBefore: stats(flattenMetric(p799Timing.filter(r => r.label.includes('pre-')), 'nodeList')),
    nodeListAfter: stats(flattenMetric(p799Timing.filter(r => r.label.includes('post-')), 'nodeList')),
    edgesBefore: stats(flattenMetric(p799Timing.filter(r => r.label.includes('pre-')), 'edges')),
    edgesAfter: stats(flattenMetric(p799Timing.filter(r => r.label.includes('post-')), 'edges')),
  },
  allocationProfiles: {
    before: allocationTotals(p799Allocation.filter(r => r.label.includes('pre-'))),
    after: allocationTotals(p799Allocation.filter(r => r.label.includes('post-'))),
    note: 'Separate V8 HeapProfiler sampling runs at 16 KiB interval. Do not interpret their wall timings as the primary timing result; projection/source attribution and sample counts are preserved in raw profile artifacts.',
  },
  captureLabels: [...p799Timing, ...p799Allocation].map(r => r.label),
};

// #802 validation and pooled raw timing samples.
const p802Timing = pairRows('802-', 'timing');
const p802Allocation = pairRows('802-', 'allocation');
assert(p802Timing.length === 4 && p802Allocation.length === 4, '#802 did not produce all eight required captures.');
requireMatchedEnvironment(p802Timing, '#802 timing');
requireMatchedEnvironment(p802Allocation, '#802 allocation');
requireMatchedEnvironment([...p802Timing, ...p802Allocation], '#802 all captures');
for (const r of p802Timing) {
  const result = r.summary.result;
  assert(result?.scenario === 'tree-expand-collapse', '#802 rooted expansion result missing: ' + r.label);
  assert(result.fixture?.engineNodeCount === 9302, '#802 did not load the admitted 9,302-node fixture: ' + r.label);
  assert(result.visibleTreeWitness?.collapsed?.visibleNodeCount === 302 && result.visibleTreeWitness?.collapsed?.visibleEdgeCount === 301, '#802 collapsed witness mismatch: ' + r.label);
  assert(result.visibleTreeWitness?.expanded?.visibleNodeCount === 332 && result.visibleTreeWitness?.expanded?.visibleEdgeCount === 331, '#802 expanded witness mismatch: ' + r.label);
  assert(result.workload?.measuredExpandCollapseCycles === 50, '#802 did not complete all 50 measured cycles: ' + r.label);
  assert(result.rawSamples?.length === 50, '#802 raw sample count is not 50: ' + r.label);
}
for (const r of p802Allocation) {
  const result = r.summary.result;
  assert(result?.scenario === 'tree-expand-collapse' && result.fixture?.engineNodeCount === 9302, '#802 allocation scenario/fixture mismatch: ' + r.label);
  assert(r.summary.allocationProfile?.sampleCount > 0 && r.summary.allocationProfile?.totalSampledSelfBytes > 0, '#802 allocation profile missing: ' + r.label);
}
const p802Witness = p802Timing[0].summary.result;
assert(p802Witness.fixture.sourceGitBlobSha === '5df74e5b0674d8b602b77c922bbe7391162c814e', '#802 rooted-tree fixture blob is not the admitted variation-rich fixture.');
for (const r of [...p802Timing, ...p802Allocation]) {
  const x = r.summary.result;
  assert(x.fixture.sourceGitBlobSha === p802Witness.fixture.sourceGitBlobSha, '#802 fixture blob changed between captures: ' + r.label);
  assert(x.visibleTreeWitness.collapsed.layoutChecksum === p802Witness.visibleTreeWitness.collapsed.layoutChecksum, '#802 collapsed layout checksum changed: ' + r.label);
  assert(x.visibleTreeWitness.expanded.layoutChecksum === p802Witness.visibleTreeWitness.expanded.layoutChecksum, '#802 expanded layout checksum changed: ' + r.label);
}
const p802Pre = p802Timing.filter(r => r.label.includes('pre-'));
const p802Post = p802Timing.filter(r => r.label.includes('post-'));
const rawToggle = (captures, path) => captures.flatMap(r => r.summary.result.rawSamples.map(s => path(s)));
const p802Metric = path => ({ before: stats(rawToggle(p802Pre, path)), after: stats(rawToggle(p802Post, path)) });
requireMatchedEnvironment([...p799Timing, ...p799Allocation, ...p802Timing, ...p802Allocation], 'all 16 captures');
const p802 = {
  sourceBefore: expected['802-pre'], sourceAfter: expected['802-post'],
  fixture: {
    engineNodeCount: 9302,
    sourceGitBlobSha: p802Witness.fixture.sourceGitBlobSha,
    collapsedNodes: 302, collapsedEdges: 301,
    expandedNodes: 332, expandedEdges: 331,
    measuredCyclesPerSource: 100,
  },
  interactionTiming: {
    expandDispatchMs: p802Metric(s => s.expand.dispatchMs),
    expandVueFlushMs: p802Metric(s => s.expand.vueFlushMs),
    expandTwoFrameMs: p802Metric(s => s.expand.twoFrameMs),
    collapseDispatchMs: p802Metric(s => s.collapse.dispatchMs),
    collapseVueFlushMs: p802Metric(s => s.collapse.vueFlushMs),
    collapseTwoFrameMs: p802Metric(s => s.collapse.twoFrameMs),
  },
  filterLayoutPhases: {
    expandFilterMs: p802Metric(s => s.expand.filterMs),
    collapseFilterMs: p802Metric(s => s.collapse.filterMs),
    expandLayoutMs: p802Metric(s => s.expand.layoutMs),
    collapseLayoutMs: p802Metric(s => s.collapse.layoutMs),
  },
  treeWidgetProjection: {
    nodeListBefore: stats(flattenMetric(p802Timing.filter(r => r.label.includes('pre-')), 'nodeList')),
    nodeListAfter: stats(flattenMetric(p802Timing.filter(r => r.label.includes('post-')), 'nodeList')),
    edgesBefore: stats(flattenMetric(p802Timing.filter(r => r.label.includes('pre-')), 'edges')),
    edgesAfter: stats(flattenMetric(p802Timing.filter(r => r.label.includes('post-')), 'edges')),
  },
  allocationProfiles: {
    before: allocationTotals(p802Allocation.filter(r => r.label.includes('pre-'))),
    after: allocationTotals(p802Allocation.filter(r => r.label.includes('post-'))),
    note: 'Separate V8 HeapProfiler sampling runs at 16 KiB interval. Raw allocation trees are retained per run; inclusive TreeWidget.vue stack attribution is reported separately from total sampled bytes.',
  },
  captureLabels: [...p802Timing, ...p802Allocation].map(r => r.label),
};

const output = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  repository: 'KodBena/LengYue',
  runtime: { node: process.version, platform: process.platform, architecture: process.arch },
  browser: p799Timing[0].summary.browser,
  viewport: p799Timing[0].summary.result.environment?.viewport ?? p802Timing[0].summary.result.environment?.viewport ?? null,
  protocol: {
    repetitions: 'Two independent captures per source point, ordered A/B/B/A.',
    primaryTiming: 'Unsampled headed Chromium trace + scenario-owned filter/layout or toggle timings + directly instrumented TreeWidget nodeList/edges computed timings.',
    allocations: 'Separate headed Chromium V8 HeapProfiler sampling runs at 16 KiB interval; allocation-run timings are not used as primary latency evidence.',
    instrumentation: 'The same ephemeral Vite transform adds nodeList/edges timing wrappers to every measured revision and resets the sample window after scenario warm-up.',
  },
  issue799: p799,
  issue802: p802,
  rawRunManifest: manifestPath,
};
await writeFile(outputPath, JSON.stringify(output, null, 2) + '\n');

const fmt = value => value === null || value === undefined ? 'n/a' : `${value.toFixed(3)} ms`;
console.log('\n=== #799: relative-layout reuse ===');
console.log(`fixture: ${p799.workload.engineNodeCount} nodes; ${p799.workload.measuredVariationEdges} measured variation edges; ${p799.workload.navigationActions} navigation actions`);
for (const [label, value] of Object.entries(p799.purePhases)) {
  console.log(`${label}: before ${fmt(value.before.median)} (n=${value.before.sampleCount}) → after ${fmt(value.after.median)} (n=${value.after.sampleCount})`);
}
console.log(`variation navigation duration: ${fmt(p799.endToEnd.measuredVariationNavigationDurationMs.median)} (median of two captures per source)`);
console.log(`nodeList projection: ${fmt(p799.treeWidgetProjection.nodeListBefore.median)} → ${fmt(p799.treeWidgetProjection.nodeListAfter.median)} (median; n=${p799.treeWidgetProjection.nodeListBefore.sampleCount}/${p799.treeWidgetProjection.nodeListAfter.sampleCount})`);
console.log(`edge projection: ${fmt(p799.treeWidgetProjection.edgesBefore.median)} → ${fmt(p799.treeWidgetProjection.edgesAfter.median)} (median; n=${p799.treeWidgetProjection.edgesBefore.sampleCount}/${p799.treeWidgetProjection.edgesAfter.sampleCount})`);
console.log('\n=== #802: TreeWidget projection reuse ===');
console.log(`fixture: ${p802.fixture.engineNodeCount} nodes; collapsed ${p802.fixture.collapsedNodes}/${p802.fixture.collapsedEdges} nodes/edges; expanded ${p802.fixture.expandedNodes}/${p802.fixture.expandedEdges}`);
console.log(`nodeList projection: ${fmt(p802.treeWidgetProjection.nodeListBefore.median)} → ${fmt(p802.treeWidgetProjection.nodeListAfter.median)} (median; n=${p802.treeWidgetProjection.nodeListBefore.sampleCount}/${p802.treeWidgetProjection.nodeListAfter.sampleCount})`);
console.log(`edge projection: ${fmt(p802.treeWidgetProjection.edgesBefore.median)} → ${fmt(p802.treeWidgetProjection.edgesAfter.median)} (median; n=${p802.treeWidgetProjection.edgesBefore.sampleCount}/${p802.treeWidgetProjection.edgesAfter.sampleCount})`);
console.log(`expand Vue flush: ${fmt(p802.interactionTiming.expandVueFlushMs.before.median)} → ${fmt(p802.interactionTiming.expandVueFlushMs.after.median)}`);
console.log(`collapse Vue flush: ${fmt(p802.interactionTiming.collapseVueFlushMs.before.median)} → ${fmt(p802.interactionTiming.collapseVueFlushMs.after.median)}`);
console.log('\n=== Admission ===');
console.log('All 16 captures passed source, browser, fixture, graph, action-count, projection-sample and allocation-profile checks.');
console.log(`Full comparison: ${outputPath}`);
JS

log "Adjudicating all captures and checking structural witnesses"
"$NODE_BIN" "$TMP_DIR/adjudicate.mjs" "$MANIFEST" "$OUT_DIR/comparison.json" | tee "$OUT_DIR/comparison-summary.txt"

cat > "$OUT_DIR/README.txt" <<EOF
LengYue #799 / #802 one-shot SPA outcome capture

Comparison: comparison.json
Run manifest: run-manifest.tsv
Capture output: one directory per labelled run; timing runs have a Chromium trace and summary JSON, while allocation runs have a summary JSON and raw V8 allocation profile.

Source pairs:
  #799: $PRE_799 -> $POST_799
  #802: $PRE_802 -> $POST_802

Primary timing captures are unsampled. Allocation profiles are separate V8 HeapProfiler runs at $SAMPLING_INTERVAL_BYTES bytes sampling interval. Do not use allocation-run timing as primary elapsed-time evidence.

#799 harness caveat: its capture scenario/driver changed between the two source points due #796. The admission checks verify fixture identity, structural checksum, measured edge/action counts, viewport and browser identity. They do not claim byte-identical harness code.

The script used detached temporary worktrees and removes them on exit. The caller's current branch/worktree is not checked out, reset, rebased, or modified.
EOF

log "All requested evidence captured and admitted"
