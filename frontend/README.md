# Spaced-Repetition Study Client

The user-facing client for a spaced-repetition study system for the
game of Go (Weiqi/Baduk). KataGo (the strongest publicly available
Go engine) provides position analysis; the Ebisu Bayesian
spaced-repetition algorithm provides scheduling; the backend service
persists card state and user workspaces. This document is the
contributor-side reference for the Vue 3 + TypeScript SPA; the
umbrella `README.md` is the system-level entry point.

---

## For end users

If you just want to use the application, you don't build it from
source — you install a pre-built release. Nothing in the rest of
this document applies to you. Codegen, development servers, and type
regeneration are concerns for contributors only; they happen long
before the bundle reaches your machine.

---

## For contributors

### Prerequisites

- Node.js 26.x and npm. `package.json` declares the supported runtime; `.npmrc` makes npm reject incompatible Node versions during installation.
- A running instance of the spaced-repetition backend (see the backend repo). The
  frontend expects it at `http://127.0.0.1:8764` by default; override
  with `VITE_API_BASE_URL` in a local `.env` file if needed
  (`.env.example` is the template).
- A KataGo analysis engine accessible over WebSocket. Default URL is
  controlled by `VITE_KATAGO_WS_URL`.

### Running the dev server

```sh
npm install
npm run dev
```

The dev server hot-reloads Vue components on save.

### Building for production

```sh
npm run build
npm run preview   # local smoke test of the built bundle
```

### Desktop app (Tauri v2)

`src-tauri/` scaffolds a Tauri v2 desktop shell: the built SPA
(`npm run build`'s `dist/`) inside a native webview, with the FastAPI
backend AND KataProxy each running as a **sidecar** — a frozen
executable the desktop shell spawns, waits for, and kills alongside
itself. See the wf11 dispatch report
(`.claude/dispatch-reports/wf11-tauri-build.md`) for the backend
sidecar's full zero-context orientation (what Tauri is, the sidecar
lifecycle, the per-user data directory), and
`.claude/dispatch-reports/kataproxy-tauri.md` for the proxy sidecar
added on top of it (ledger rows 820/822). The short version:

```sh
# 1a. Freeze the backend into src-tauri/binaries/ (PyInstaller; needs
#    python3.13 and network access to install deps into a throwaway venv)
npm run sidecar:build

# 1b. Freeze KataProxy (fable-branch, cloned fresh — never this repo's
#    proxy/ submodule) into src-tauri/binaries/ alongside it. Also
#    builds the optional compiled transposition-detector native
#    extension (go_transposition) into the freeze venv first, so it's
#    bundled and enabled by default — see build-proxy-sidecar.sh and
#    packaging/lengyue-proxy.spec for the mechanism. Needs meson, ninja,
#    and a C++20 compiler on PATH in addition to python3.13.
npm run proxy-sidecar:build

# 2. Linux webview deps (once per machine) — Tauri's webview is
#    webkit2gtk on Linux, not bundled Chromium:
#    webkit2gtk-4.1, gtk+-3.0, libsoup-3.0 (dev packages) via your
#    distro's package manager.

# 3. Dev loop (hot-reloads the SPA; both sidecars still run frozen —
#    there's no hot-reload for backend Python or proxy changes in this
#    mode)
npm run tauri:dev

# 4. Production bundle (AppImage + .deb on Linux)
npm run tauri:build
```

**The proxy sidecar's engine (KataGo) stays external**, the same
docker+CUDA rationale the umbrella's Docker packaging applies: the
analysis engine is GPU/machine-specific and the proxy is designed to
chain to it (or to another proxy) arbitrarily, so it is never bundled.
The desktop shell runs the sidecar in KataProxy's `RELAY` role and
points it at an upstream WebSocket location the user provides
**in-app** (ledger rows 860-862) — the Engine connection wizard step
and Settings → Session both carry an "Analysis engine upstream" field
(`useProxyUpstreamSetting.ts`; persisted Rust-side as a plain JSON file
by `src-tauri/src/proxy_settings.rs`, since the sidecar spawns before
any window or webview exists and there's no IPC path yet at that point
for Rust to ask the SPA for a stored value — the file is the
authoritative home both sides read). Precedence: the `ENGINE_WS_URL` OS
environment variable (a power-user override, the SAME name Docker's
compose-level upstream knob already uses) beats the stored in-app
value, which beats the zero-config default `ws://127.0.0.1:1242` — the
websocket-leaf shim's own default port
(`backend/scripts/katago_ws_shim.py`), so a user running the shim
exactly as documented needs to change nothing. **A saved in-app value
takes effect on the next app launch, not live** — Settings/the wizard
say so plainly rather than implying an immediate reconnect; see
`set_proxy_upstream_setting`'s doc comment in `proxy_settings.rs` for
why a live sidecar respawn was rejected. Required defaults per the
commission (ledger rows 820/822), both wired at spawn time in
`src-tauri/src/lib.rs` and requiring no user action: an 8192-entry
analysis replay cache (`PROXY_HUB_CACHE_MAX`; KataProxy's own hard
default is 1024) and the transposition detector enabled (no config
flag for this — it engages automatically whenever the bundled native
`go_transposition` extension is importable, which the freeze step
guarantees).

The SPA's engine-URI setting (`settings.engine.katago.url`) is
unchanged in shape; only its *unconfigured-default* resolution changes
under Tauri — `src/config/env.ts`'s `KATAGO_WS_URL` now points at the
LOCAL bundled proxy's sidecar-assigned port rather than
`ws://127.0.0.1:41948` directly, mirroring how `API_BASE_URL` already
resolves to the backend sidecar's port. A user who explicitly sets
`settings.engine.katago.url` still overrides this, same as before.

Linux-first: `src-tauri/tauri.conf.json`'s `bundle.targets` lists only
`appimage`/`deb`. Windows is deferred but the scaffold is
target-agnostic — see the wf11 dispatch report's "What Windows needs
later" section for the concrete remaining steps (an `.exe`-suffixed
sidecar binary, an NSIS/MSI bundle target, no Rust source changes);
the proxy sidecar's `build-proxy-sidecar.sh` would need the same
target-triple-suffixed Windows build as the backend's.

---

## Backend type generation — `npm run gen:api`

This is the load-bearing part of this document. Read it before making
any change to code that talks to the spaced-repetition backend.

### What it does

```sh
npm run gen:api
```

Runs `openapi-typescript` against the backend's live OpenAPI
description (`http://127.0.0.1:8764/openapi.json` by default) and
writes a TypeScript declaration of every wire shape to
`src/types/backend.ts`. That file is then imported at the
anti-corruption layer (currently `src/services/backend-service.ts`) to
type-check the boundary where the backend's responses enter the
frontend.

The backend host is configurable via the `GENAPI_BASE_URL` environment
variable (see `.env.example`). The npm script uses shell fallback
syntax — `${GENAPI_BASE_URL:-http://127.0.0.1:8764}` — so setting the
variable in your shell or a local `.env` file is sufficient; no wrapper
script is involved. The `VITE_` prefix is intentionally absent: unlike
`VITE_API_BASE_URL`, this variable is a contributor-tooling concern and
is never bundled into the SPA.

```sh
# run against a non-default host:
GENAPI_BASE_URL=http://192.168.1.10:8764 npm run gen:api
```

### Why it exists

Before codegen, `backend-service.ts::mapToReviewCard` took `raw: any`
and manually projected fields onto our domain types. There was no
compile-time check that the field names we read actually matched the
field names the backend sends. A backend refactor could silently
rename a field; the frontend would keep compiling; cards would
silently lose data (missing `defaultVisits` → we'd fall back to
`1000`; no warning; no crash; no diagnostic). This is the exact
failure mode — *silent data corruption at a trust boundary* — that
we are most concerned to eliminate.

With codegen in place, the wire contract is a typed, version-
controlled artifact. A backend field rename produces a TypeScript
compile error at every site that reads the old name. The compiler
becomes the change-notification channel.

### When to run it

Run `npm run gen:api` whenever:

- The backend ships a wire-contract change (field added, renamed,
  removed, or retyped).
- You pull backend changes and want to see what the wire now looks
  like.
- You're starting work on a new feature that touches an endpoint and
  want to be sure your types reflect current reality.

You do **not** need to run it:

- On every `npm install`.
- As part of `npm run build`.
- Before running `npm run dev` (unless you're specifically working
  on code that depends on new backend types).

The generated file is **committed to the repository**. Fresh clones
and CI can build without the backend running, because the types are
part of the source tree.

### Why the generated file is committed

Three reasons, in order of importance:

1. **Reproducibility.** A fresh clone with no backend available
   must still build and pass typecheck. If the file were
   `.gitignore`-d, `npm install && npm run build` would fail on any
   machine without the backend running — including CI, teammates'
   laptops, and the machine of any end user who happens to build
   from source.
2. **Review signal.** When a PR changes the wire contract, the
   generated file's diff shows *exactly* what changed. A reviewer
   looking at "backend added a `halflife_units` field" sees it
   directly in the diff, not inferred from downstream consumers.
   This is extremely valuable institutional knowledge that would be
   lost if the file were ephemeral.
3. **End-user builds.** End users building from source have no
   backend running and no way to reach one. The committed file
   means their build succeeds without any external dependency.

### What the generated file is NOT

- **Not a replacement for the ACL.** `src/services/backend-service.ts`
  still does the work of translating wire shapes (snake_case,
  nullable, permissive) into domain shapes (camelCase, branded IDs,
  strict). The generated types describe what arrives *on the wire*;
  the domain types in `src/types.ts` describe what the rest of the
  app consumes. The ACL is the bridge.
- **Not imported outside `src/services/`.** Vue components, stores,
  and composables read domain types from `src/types.ts` only. If a
  component ever imports from `src/types/backend.ts` directly, that's
  an ACL leak — the component should instead consume a domain type
  and let the service translate.
- **Not hand-edited, ever.** The file is regenerated top-to-bottom
  every time `npm run gen:api` runs. Any manual edit will be lost.
  If the generated shape is wrong, fix it at the source (backend
  Pydantic models, or the codegen configuration).

### Troubleshooting

**`connect ECONNREFUSED 127.0.0.1:8764`** — the backend isn't
running. Start it, then re-run `npm run gen:api`. (No way around
this: the generator pulls the live schema.)

**The generated file has hundreds of lines of diff but nothing
visibly changed** — `openapi-typescript` is deterministic in output
*content* but may vary in *ordering* when the OpenAPI source is
reordered. This is usually harmless; review the diff and commit.
If noisy re-ordering becomes a chronic problem, we can pin a
post-process sort step.

**TypeScript errors after regeneration** — this is the feature
working. Read each error: the backend changed something, and the
compiler is pointing at every frontend site that now disagrees with
the wire. Fix those sites (update the ACL mapping, update domain
types if the change is real, or remove code that referenced a
removed field). Do not suppress with `as any` — that defeats the
whole point.

---

## Performance investigation tooling

ADR-0009 (`docs/adr/0009-performance-investigation-discipline.md`)
names two canonical tools for perf investigations. The
substantiating side-by-side comparison lives at
`docs/archive/notes/perf-investigation-tooling-comparison-2026-05-27.md`;
the discipline lives in the ADR. This section is the
contributor-side how-to.

### `app.config.performance = true`

Wired in `src/main.ts`, DEV-gated. When the dev server is
running, Vue emits `performance.mark()` and `performance.measure()`
points for component setup, render, patch, and unmount — these
surface as `UserTiming` markers in any Firefox DevTools Performance
profile captured against the dev build, and let the profile
attribute per-frame work to specific components / composables.

Zero cost in production: `import.meta.env.DEV` is statically false
in `vite build`, so the flag-set is dead-code-eliminated.

### Vitest suite diagnostics (npm run perf:test-suite)

For the aggregate performance baseline, run the full configured suite once
with the existing Vitest configuration and an additional diagnostics
reporter:

```sh
npm run perf:test-suite
```

To measure a single configured test project independently, pass exactly one
project selector:

```sh
npm run perf:test-suite -- --project unit-node
npm run perf:test-suite -- --project integration
npm run perf:test-suite -- --project integration-vm-teardown
npm run perf:test-suite -- --project e2e-node
```

The runner rejects unknown or multiple project selectors. Run each project as
a separate process when comparing its wall time; do not add project wall times
and treat the sum as the full-suite wall time. Every JSON report records the
selection explicitly, alongside the process wall time and runtime/machine
metadata.

Reports are machine-local under `.vitest/test-suite-benchmark/`
(git-ignored). They retain per-file effective environment / setup / module
collection / test-and-hook timings, worker placement, individual test
durations, and the slowest files and tests. Phase totals are summed across
parallel workers and therefore are not wall-clock durations.

This is measurement-only: it does not change test assertions, test hooks,
per-file environment directives, pool, or isolation. A project-specific
invocation intentionally narrows test selection to the named project; the
no-argument invocation retains the complete configured suite. The benchmark
is not run in hosted CI. Attach the generated report when investigating suite
performance.

#### Project-scoped pool and isolation policy

The root Vitest configuration uses `pool: 'threads'` and `isolate: true`.
Execution is overridden only where a project-scoped experiment supports it:

- `unit-node` overrides isolation to `false`. Doctor measured 9.63 s
  isolated vs 4.74 s shared-state, and both shuffled-order validation runs
  passed. The override does not apply to other projects.
- `integration` uses `pool: 'vmThreads'` and inherits `isolate: true`.
  Doctor measured 11.93 s vs 48.45 s for isolated threads after the
  User Timing capability correction. The focused DebugMenu reproducer passed
  under both `vmThreads` and `vmForks` with zero reported errors; `vmThreads`
  is the selected candidate. VM execution creates a fresh VM context per file
  while reusing the environment per worker. It has cross-realm and memory
  trade-offs, so the complete configured suite remains the acceptance gate
  for this project-pool change.
- `e2e-node` inherits the root `threads` pool and `isolate: true`.
- `integration-vm-teardown` is a dedicated two-file `vmThreads` witness. Its custom sequencer fixes the arm/reject order, and `fileParallelism: false` keeps both files in one worker so the second file can trigger a continuation from the first file's already-torn-down VM. Run the pair together; selecting either witness file alone is not a valid test of the cross-file lifecycle contract.

Do not generalize a project's Doctor result to another project, and do not
replace per-file isolation with shared state on the integration project.

Service fixtures must also own non-Vue resources explicitly. `withSetup`
provides a Vue component/effect-scope lifetime; it does not automatically
cancel an external timer or service subscription. Use
`withSetupAndDispose` from `tests/integration/with-setup.ts` when the
resource exposes a `dispose()` contract. Production owners retain and
dispose their own connection handles.

The reproducible measurements and investigation history live in
`ephemera/test-suite-performance-worklog.md` and
`ephemera/test-suite-benchmark-baseline-2026-12-03.md`, not in this
contributor guide.

### `@firefox-devtools/profiler-cli`

The canonical CLI parser for the Firefox profile JSON format.
Not added to `package.json` — invoke ad-hoc via `npx`:

```sh
# Load a profile (starts a session; returns a session id).
npx -y @firefox-devtools/profiler-cli load ~/path/to/profile.json.gz

# Per-component patch/render breakdown (auto-grouped UserTiming).
npx -y @firefox-devtools/profiler-cli thread markers --auto-group --top-n 20

# Drill into a specific marker outlier.
npx -y @firefox-devtools/profiler-cli marker info m-1192
```

Multiple profiles can be loaded simultaneously; `session use <id>`
switches the active session for side-by-side comparison.

### First-visit variation latency (#787)

Use the browser-backed reproducer when investigating the delay on the first
navigation into a previously unrevealed SGF variation. Unlike the pure
filter/layout benchmark, this runs the real SPA's SGF loader, cursor watcher,
tree layout, TreeWidget projections, and Vue render path. It creates a
temporary board and closes it before returning; workspace-document writes
are blocked.

Run against a candidate checkout's Vite development server:

```sh
npm run perf:787:first-visit -- --sgf /absolute/path/game.sgf
```

By default, the script selects the mainline variation with the longest
mainline continuation and prints its structural branch path. Pin that path
for comparisons across revisions:

```sh
npm run perf:787:first-visit -- --sgf /absolute/path/game.sgf --branch-path 0.0.1
```

A branch path is a dot-separated sequence of zero-based child indices from
the SGF root. All indices before the final one must be `0` (mainline); the
final index must be `1` (the first variation), matching one ArrowRight-style
`navigateVariation(1)` action. Use the same SGF bytes and branch path for
every candidate revision. A path that no longer exists is an unmeasurable
candidate, not a good result.

The timed first visit starts after application startup, SGF loading, initial
tree rendering, and positioning the cursor on the selected fork's mainline
child. It measures the navigation dispatch and subsequent two-frame/DOM
settlement until the newly revealed nodes render. Browser startup, app
startup, SGF parsing, and initial tree rendering are excluded. Filter/layout
and asynchronous position-hash-fill timings are reported separately; the
warm revisit is a control measurement.

The runner can live in a stable worktree while `--url` points at the
candidate worktree's dev server and `--repo-root` identifies the candidate
checkout for provenance. For repeated runs without browser-launch overhead,
start Chromium with a CDP debugging port and pass `--connect`.

For a thresholded result suitable for `git bisect run`, first calibrate a
threshold using one known-good and one known-bad revision under the same
host/browser conditions:

```sh
npm run perf:787:first-visit -- --sgf /absolute/path/game.sgf \
  --branch-path 0.0.1 --threshold-ms 700 --bisect
```

Exit status is `0` below the threshold, `1` at or above it, and `125`
when the candidate cannot be measured. The example threshold is illustrative;
do not use it until calibrated against the known-good and known-bad trees.
Raw JSON reports are written outside Git by default under
`~/w/capture_output/787/`.

### When to reach for these

Per ADR-0009: before claiming a perf improvement landed, when
investigating user-reported feel issues, and before/after
structural refactors that touch hot paths (keydown dispatcher,
reactivity graph, per-frame paint cadence). Profile artefacts
are user-local; the project does not version them.

---

## Tenancy

The frontend operates against a backend that's **multi-tenant
capable but transparent single-user by default.** The browser-side
view of tenancy is minimal: the backend stamps every authored object
with the JWT-derived `user_id` and filters every read on it; the
frontend just carries the JWT, and the data the user sees is by
construction the data the user owns.

Two operating modes share the same client code path:

- **`ALLOW_PASSWORDLESS_LOGIN=True` on the backend (default —
  transparent-local-install mode).** `ensureAuthenticated` in
  `src/services/api-client.ts` auto-logs-in as `local_user` on
  first load; the user sees a working app with no friction.
  Behavior is indistinguishable from a pre-tenancy single-user
  system.
- **`ALLOW_PASSWORDLESS_LOGIN=False` (multi-tenant deployment).**
  The same auto-login attempt fails; the auth-lifecycle UX
  (login modal, register flow, identity-aware `SyncService`
  workspace wipe) kicks in. Users authenticate with username +
  password, then the JWT carries identity for the rest of the
  session.

The system-level architectural reference is
`docs/notes/tenancy.md`. The backend-side assumption that
`ensureAuthenticated` relies on is documented inline in
`src/services/api-client.ts`. Items 28 (JWT 401 retry) and the B5
identity-aware sync rework compose with the spine — the JWT is the
identity, and a 401 on a non-auth endpoint forces the user back
through the auth flow rather than silently substituting a different
identity. That forced transition has a single owner: `useAuth` owns
every transition of the auth state, while `api-client` only throws
on an unrecovered 401 and reports it through a read-only counter
(`authSessionRejections`) — it never mutates auth-visible state on
its own initiative (the RFC-0001 open-question-9 closure).

---

## Architectural conventions (quick reference)

- **Domain types** (`src/types.ts`): branded IDs, immutable ADTs,
  reactive session shapes. The vocabulary the app thinks in.
- **Wire types** (`src/types/backend.ts`): generated; what the
  backend sends over HTTP. Do not hand-edit.
- **ACL** (`src/services/backend-service.ts`, et al.): translates
  wire → domain. Only service files import wire types.
- **Services** (`src/services/*`): effectful singletons. API calls,
  WebSocket clients, debounced persistence.
- **Store** (`src/store/index.ts`): the single reactive GlobalStore.
- **Composables** (`src/composables/*`): Vue-reactive logic layer.
  Pure-ish functions over reactive refs.
- **Components** (`src/components/*`, `src/App.vue`): SFCs.
  Presentation plus the minimum wiring to composables.

If a file does more than one of the above, it needs splitting.

---

## License

Public Domain (The Unlicense).
