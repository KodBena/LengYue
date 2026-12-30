# Backend Security Audit — Remote Code Execution Assessment

- **Date:** 2026-12-31
- **Scope:** `backend/` (FastAPI application) as of `main` @ `a108da70b5a992eef91ee44d84d67214ee8ff65d`
- **Auditor:** z.ai AI assistant (Z CLI), performing a static source review at the maintainer's request
- **Status:** Complete — no remote code execution vector found
- **Type:** Postponed general security audit (no specific incident or suspected vulnerability; the assessment targeted the remote-code-execution (RCE) class across the backend's entire attack surface)

---

## 1. Context

This audit was scheduled after being postponed repeatedly. It is a general RCE-focused
security review of the FastAPI backend, not a response to a reported issue or a hunt for
a specific planted defect. The goal was to answer one question: *can a network-reachable
attacker cause the backend process to execute attacker-controlled code?*

The review is **static**: full source read of the HTTP surface plus every supporting
module, sink-pattern sweeps followed by data-flow tracing of each hit back to its source.
No dynamic testing, fuzzing, or exploitation was performed. Limitations are recorded in
§7.

## 2. Methodology

1. Enumerate the full HTTP surface (`main.py` router wiring — 11 routers: `auth`,
   `cards`, `documents`, `forests`, `library`, `lineage`, `positions`, `qeubo`,
   `resources`, `stats`, `analysis_bundles`).
2. Sweep all 232 backend Python files for RCE-class sinks (§3) and classify every hit:
   in-request-path vs dev/CLI-only, dangerous vs safe variant.
3. Trace each user-controlled input to its terminal consumer (SQL, filesystem,
   subprocess, deserializer, dynamic dispatch).
4. Deep-dive the subsystems where RCE is most plausible for this architecture:
   the KataGo engine integration boundary, the qEUBO ML runtime, the TagDSL→SQL
   compiler, the analysis-bundle codec, and the backup archive/restore path.
5. Review configuration and deployment posture (`core/config.py`, `docker-compose.yml`)
   for exposure-relevant defaults.

## 3. Sink sweep results

Every sink class below was swept across `backend/` (including `scripts/`, `qeubo/`,
vendor tree, excluding nothing):

| Sink class | Hits | Disposition |
|---|---|---|
| `eval(` / `exec(` / dynamic import / user-input `getattr` | 0 in app code | Only `re.compile` and ML `model.eval()` noise |
| Unsafe deserialization (pickle / marshal / dill / yaml / joblib) | 0 | — |
| `torch.load` | 1 (`qeubo/runtime/storage.py`) | Called with `weights_only=True` — safe against code execution |
| `subprocess` / `os.system` / `Popen` / `shell=True` | `katago_ws_shim.py` only | `create_subprocess_exec` from operator CLI args; not reachable from HTTP |
| Raw SQL / string-composed SQL | 2 `text()` sites | Interpolate internal clause lists only; user data always parameterized (incl. TagDSL emitter's `tag.c.name.in_(...)`) |
| Archive extraction (zip/tar) | Backup writer/reader (CLI-only) | Entries validated via `PurePosixPath` (absolute, `.`/`..` rejected); streamed reads; never extracts to disk |
| Filesystem writes on request path | 0 | Only JWT-secret persistence, operator-controlled path |
| Path traversal | `GET /resources/{name}` | Registry dict lookup, not path composition — no traversal |
| Template engines (SSTI) | 0 | No templating in backend |
| JWT algorithm confusion | — | `HS256` pinned at decode; secret is `secrets.token_urlsafe(64)` |

## 4. Subsystem deep-dives

### 4.1 qEUBO runtime (`backend/qeubo/`)

- User-controlled `noise_type` / `model_type` strings flow from `POST /qeubo/experiment`
  into vendored `src/utils.py` — dispatch is **equality comparison**
  (`model_type == "variational_preferential_gp"`), not dynamic lookup. An unrecognized
  value raises `UnboundLocalError` → 500, not code execution.
- Tensor persistence uses `torch.load(..., weights_only=True)`; `torch.save` output is
  server-generated and stored in Redis.
- `runtime/_compat.py` monkeypatches botorch (`MCSampler.__init__` int coercion) and sets
  the torch default dtype — process-global state changes, but no attacker-reachable flow.
- `sys.path` insertion of `qeubo/vendor/` at package import — vendor content ships in the
  repo, not attacker-controlled.

### 4.2 Analysis bundles (`/analysis-bundles`)

The "opaque codec envelope" was examined end-to-end. Scheme dispatch is a dict lookup
(`json`, `json+gzip`, `v2-brotli`). v2 uploads: the server base64-decodes client bytes and
brotli-**compresses** them for storage; on read it decompresses only server-produced
payloads — there is no path where user-supplied compressed bytes are decompressed, so no
decompression-bomb read primitive. Codec selection for stored rows comes from the
server's configured write scheme, not the client.

### 4.3 TagDSL → SQL (`/forests/query`)

`FilterSelection.tag_expression` is parsed by `domain/tag_dsl_grammar.py` into an AST,
expanded to DNF, and emitted by `repositories/tag_dsl_sql.py` as parameterized SQLAlchemy
(`tag.c.name.in_(set)`). The pipeline executor (`domain/pipeline.py`) is typed structural
dispatch with `assert_never` exhaustiveness — no reflection over user input.

### 4.4 Workspace documents (`/documents/{key}`)

Arbitrary-key documents are stored as validated JSON objects (SQLite/Postgres JSON
column). The active-workspace key decodes through a closed Pydantic contract loaded from
the immutable `resources_data/workspace-document-contract.json` — the contract is not
user-influenced, and the decode is pure validation, never dynamic construction.

### 4.5 Backup archive / restore (CLI only)

`scripts/backup_restore.py` verifies a manifest (`domain/backup_archive.py`) whose entry
paths reject absolute paths and `..` segments, enforces resource budgets, and verifies
build identity. Members are streamed and parsed as Pydantic models — no extraction to
disk, no deserialization risk. Not exposed via any HTTP route.

### 4.6 KataGo WS shim (`backend/scripts/katago_ws_shim.py`)

Spawns `katago analysis` via `create_subprocess_exec` from operator-supplied CLI/env
arguments, binds `127.0.0.1` by default, and forwards JSON analysis requests to the
engine's stdin. The backend's application code never spawns processes or contacts the
engine (connection is client-side via KataProxy, per `docs/docker.md`). Not an RCE
vector for the backend itself.

### 4.7 Startup path

`main.py` lifespan: legacy DB-file rename (operator-configured paths), in-process
Alembic bootstrap (`metadata.create_all` + `command.upgrade("head")` from repo migration
files), qEUBO optional init. Nothing startup-reachable consumes request data.

## 5. Findings (non-RCE)

Recorded here because they surfaced during the audit; each is tracked for follow-up
outside this document.

| # | Severity | Finding | Recommendation |
|---|---|---|---|
| F1 | High (exposed installs) | `POST /auth/register` is unauthenticated and `ALLOW_PASSWORDLESS_LOGIN` defaults to `True`; docker-compose publishes the backend on `0.0.0.0:19081`. On a default deployment, any network-reachable client can self-register and obtain a full tenant JWT. Documented as the transparent-local-install mode, but the default-plus-published-port combination is dangerous. | Default the flag off in the containerized image, bind the published port to loopback by default, or require a registration token when exposed. |
| F2 | Medium (availability) | SGF normalization (`sgfmill`, CPU-bound, synchronous) runs on the event loop in `POST /library/games/import` (up to 1000 SGFs/request) and `POST /positions/hash-batch` (200/request). One large batch stalls all concurrent requests. | Wrap `normalize` in `asyncio.to_thread` (pattern already used in `FilesystemResourceRepository`). |
| F3 | Low | No length cap on `password` before `bcrypt.hashpw` in `/auth/register`; unbounded CPU cost per registration. | Cap input length (bcrypt truncates at 72 bytes anyway). |
| F4 | Low | `int(content_length)` in the analysis-bundles PUT raises `ValueError` on a malformed header → 500 instead of 400. | Validate/parse defensively, return 400. |

## 6. Verdict

**No remote code execution vector was found in the FastAPI backend.** The HTTP surface
contains no eval/exec or dynamic-code constructs, no unsafe deserialization, no shell
invocation, no path-traversal-to-write, no user-reachable dynamic dispatch, and no
unsafe archive extraction. SQL is parameterized throughout; the JWT layer pins the
algorithm; the deserialization primitives present are used in their safe modes.

The codebase's Port/adapter discipline (typed dispatch, closed Pydantic contracts,
registry-based resource lookup, fail-loud error axes) materially reduces this attack
class, and the two highest-risk integrations (engine subprocess spawn, backup restore)
are correctly confined to operator-only entry points.

## 7. Scope and limitations

- **Static review only.** No dynamic testing, fuzzing, dependency-CVE scan, or exploit
  PoC was performed. Logic-level RCE that depends on subtle state interactions could be
  missed.
- **Out of scope:** the KataProxy submodule (separate repository, Rust), the Tauri
  desktop shell (`frontend/src-tauri`), the SPA itself, `research/` and `tools/`
  trees, and the CI workflow definitions.
- **Note on `requirements-qeubo.txt`:** unpinned by design (documented in-file);
  `torch.load(weights_only=True)` semantics are strongest on torch ≥ 2.6 — consider
  pinning when convenient.
- This document records effort and verdict at a point in time; re-run the assessment
  after substantive changes to the auth surface, codec layer, or engine integration.

---

**Signed:**

z.ai AI assistant (Z CLI) — static source review performed 2026-12-31 against
`main` @ `a108da70b5a992eef91ee44d84d67214ee8ff65d`.

**Date:** 2026-12-31
