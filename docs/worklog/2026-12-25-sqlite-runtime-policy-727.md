# SQLite runtime compatibility policy — #727

## Resume here

- **Repository:** `KodBena/LengYue`
- **Active branch:** `fix/727-sqlite-runtime-compatibility`
- **Base:** `main` at `fb7326f7e9d96b3304080bf2d2e23c06c2a69ce3`; main remained at this SHA throughout the implementation.
- **Latest verified implementation and CI head:** `c20716f0d05e61bf13341d1a92869bd443cccab4`. The current checkpoint commit updates this worklog and does not alter application behavior.
- **PR:** [#730](https://github.com/KodBena/LengYue/pull/730), open and mergeable, deliberately not merged.
- **Scope:** Implement #727's database runtime policy and provenance documentation only. Retain SQLite and PostgreSQL. Do not remove historical SQLite query forms, change migration semantics, or rewrite database migration history.
- **Ratified contract implemented:** SQLite `>=3.35.0` is the hard compatibility floor because production DML uses `RETURNING`. `SupportedSQLiteRuntime` is minted only from the actual DBAPI connection version. `SupportedDatabaseDialect` admits only SQLite and PostgreSQL; other dialects fail during engine composition.
- **Current changes:** Typed version parser and compatibility errors in `backend/core/database.py`; shared connection-hook validation for application and online Alembic engines; closed dialect boundary; pure and integration tests including the Alembic path; `backend/scripts/check_database_runtime.py`; migration-comment corrections in revisions 0002/0004; root `REQUIREMENTS.md` with provenance for all specific version statements; root/backend README links; CI current-runtime diagnostic and test-only full-suite witness against SQLite 3.35.5; documentation graph registration and metadata refresh (557 nodes / 2,669 edges).
- **Verified CI:** [backend-tests run 51758352481](https://github.com/KodBena/LengYue/actions/runs/51758352481) passed: ordinary SQLite full suite **1,040 passed, 4 skipped, 1 xfailed**; minimum SQLite 3.35.5 full suite **1,040 passed, 4 skipped, 1 xfailed**; PostgreSQL 16.16 migration/concurrency **3 passed**. [backend-mypy run 51758352496](https://github.com/KodBena/LengYue/actions/runs/51758352496) passed, including generated model verification and legacy mypy allowlist integrity.
- **Minimum CI mechanism:** Compiles the SQLite 3.35.5 amalgamation into a test-only pysqlite3 DB-API driver. The source distribution and amalgamation are checksum-verified; the driver is not an application dependency.
- **Outstanding proof obligations:** Docker/Tauri runtime versions remain unknown because those paths are not currently in use. No inventory of external installations below 3.35 exists. The 0004 correlated-subquery / UPDATE-FROM partial-state semantics remain a separate proof obligation and are deliberately unchanged.
- **Verification boundary:** No local tests were run in this remote-only GitHub editing session. The latest GitHub Actions results are the test witnesses linked above. No application requirement for pysqlite3 was added.
- **Issue record:** #727 has the implementation/CI summary in [comment 8061598716](https://github.com/KodBena/LengYue/issues/727#issuecomment-8061598716). The original read-only investigation and comment remain on `audit/727-sqlite-runtime-compatibility` at `57c4055ebe49c6b134f566d6847ced861478db0f`; no history was rewritten or cherry-picked.



## Evidence and findings

### 1. Runtime provenance by execution path

| Path | Database/runtime source | Evidence and status |
|---|---|---|
| Bare backend / zero-config install | `backend/core/config.py` defaults to `sqlite+aiosqlite:///./cards.db`. The effective SQLite engine is the library used by the running Python interpreter's `sqlite3` module, surfaced to SQLAlchemy through aiosqlite. | SQLite is an intentionally supported default. There is no application startup minimum-version check. The maintainer's current manual deployment connects to remote PostgreSQL, so no local SQLite DB is expected. |
| CI SQLite conformance | `.github/workflows/backend-tests.yml` uses Python 3.13 on `ubuntu-latest`, prints `sqlite3.sqlite_version`, then runs the full backend suite. | The exact integrated mainline run 51560979862 reports SQLite 3.46.1 in the linked #676/#700 evidence. This proves that one CI runtime, not a range. |
| CI PostgreSQL conformance | Separate PostgreSQL 16 service job. | PostgreSQL 16.16 migration witness passed. This is a separate dialect result and says nothing about SQLite's runtime version floor. |
| Docker Compose | Backend image uses `python:3.13-slim`; Compose points `DATABASE_URI` at `sqlite+aiosqlite:////app/data/cards.db`. | The image does not pin an SQLite library version or record it at build/run time. The `python:3.13-slim` tag is not an SQLite version contract. Docker is currently unused by the maintainer; no live image/volume was available or inspected. |
| Tauri | `build-sidecar.sh` creates a Python 3.13 venv on the build host, installs backend requirements and PyInstaller, then freezes the backend. Tauri launches it with an app-data SQLite URI. | The project does not pin or record `sqlite3.sqlite_version` in the sidecar build. Tauri is currently unused; no sidecar or runtime was built/exercised in this investigation. Its actual bundled/runtime SQLite version remains unverified. |

The host Python's reported SQLite 3.53.0 is not the active application's database version: the active application connects to PostgreSQL 18.6 over the network. The absence of local `cards.db`, Docker volume, and Tauri app-data DB is therefore expected, not a missing database.

### 2. Actual feature floor

The production repository contains multiple SQLAlchemy DML `.returning(...)` call sites (including card creation, game-source/library writes, normalized-position writes, display counters, tag creation, and backup restore). The repository itself already documents this requirement in `backend/repositories/card_repository.py`: SQLite `RETURNING` requires 3.35+.

SQLite's official RETURNING documentation states that the clause has been supported since 3.35.0. SQLite's release chronology identifies 3.35.0 on 2021-03-12. Thus 3.35.0 is the application's demonstrated minimum *feature* version; a runtime below 3.35 cannot execute the current production query set. Sources: https://sqlite.org/lang_returning.html and https://sqlite.org/chronology.html.

Other historical version references are narrower:
- 3.25 is the introduction point for window functions and is cited by revision 0004. It is not the application minimum because `RETURNING` requires 3.35.
- 3.33 is the introduction point for SQLite `UPDATE FROM`. It matters to revision 0004's SQLite-specific correlated-subquery path, but is also below the 3.35 application floor.
- The 0002 comment says SQLite older than 3.31 rejects `CURRENT_TIMESTAMP` as an `ADD COLUMN` default. Current SQLite ALTER TABLE documentation prohibits `CURRENT_TIME`, `CURRENT_DATE`, and `CURRENT_TIMESTAMP` defaults for `ADD COLUMN` without limiting that restriction to pre-3.31 releases. The SQLite-specific upgrade path remains required for SQLite generally; its version-qualified rationale is inaccurate.
- SQLite 3.35.0 also introduced native `ALTER TABLE DROP COLUMN`, but the repository now uses Alembic batch table-recreation for the relevant downgrade paths. Those batch operations must remain; they are also the required means for SQLite nullability transitions and are a deliberate dialect-aware schema operation, not a promise of old native DDL.

Official references:
- RETURNING added in 3.35.0: https://sqlite.org/lang_returning.html
- UPDATE FROM supported from 3.33.0: https://www.sqlite.org/lang_update.html
- ADD COLUMN default restrictions: https://sqlite.org/lang_altertable.html
- Release chronology: https://sqlite.org/chronology.html

### 3. Migration / compatibility branch survey

The Alembic revision directory is 0001–0006.

- **0001:** baseline/stamp; no matching version-specific DDL workaround.
- **0002:** SQLite/non-SQLite branch for `created_at`; SQLite adds nullable then backfills. Keep the dialect split. Correct the comment: the ADD COLUMN default restriction is not merely a pre-3.31 rule.
- **0002 downgrade:** six columns are removed using one `batch_alter_table(..., recreate="auto")` transition. Keep it.
- **0003 downgrade:** two Analysis columns are removed through batch mode. Keep it.
- **0004 header:** window-function backfill is described as portable to SQLite >=3.25. That lower bound is true for the SQL feature, but not the product runtime floor.
- **0004 backfill:** PostgreSQL uses `UPDATE ... FROM`; SQLite uses a correlated subquery. SQLite's `UPDATE FROM` appeared in 3.33.0, so its original syntax-compatibility rationale is superseded by a 3.35 floor. However, the current variants differ in whether the ranked subquery includes only NULL `display_ordinal` rows or all rows. Do not delete/replace the SQLite form on version grounds alone: prove and test the intended partial-state semantics first, or normalize both forms to the same explicit contract.
- **0004 nullability changes and downgrade:** typed `_ColumnNullabilityChange` records plus grouped/presence-aware Alembic batch transitions. Keep these for the declared 3.35.0 floor. SQLite added native `ALTER COLUMN SET/DROP NOT NULL` in 3.53.0 (2026-04-09); that newer capability does not remove the need to support batch transitions across the whole declared range.
- **0005:** data-only / dialect-specific data rewrite, not a lower-runtime promise.
- **0006:** uses batch transitions for SQLite constraint changes. Keep.

The batch migration correction is already integrated on main through #676/#702; it is not work to repeat in #727. Historical revision bodies were edited in place, and the migration notes explicitly say that a DB already stamped at 0004 will not replay the revised 0004 upgrade body. This investigation does not authorize or propose rewriting stamped databases.

### 4. Two-question disposition

**(a) What type/typing discipline would make the defect class unrepresentable?**

The general class is *database operations executing without a validated capability for the actual engine/runtime feature set*. The relevant boundary should produce a validated SQLite runtime value/capability (for example, a parsed `SupportedSQLiteRuntime` whose constructor enforces the declared minimum) from the version queried on the actual SQLite connection. SQLite-backed application composition should require that capability; PostgreSQL composition should not be routed through the SQLite check. Unsupported SQLite runtimes should be rejected before migrations or application requests reach unsupported SQL syntax. The type owns the engine identity and validated version; call sites should not carry local numeric version literals or infer compatibility from the host Python version.

**(b) What operational lapse let this happen?**

The repository records version assumptions in comments/docstrings but does not state one canonical runtime floor, enforce it at the connection/startup boundary, or test the lower boundary. CI records one modern version but does not assert a minimum-version conformance point. Docker and Tauri provide separate Python build/runtime paths without a recorded SQLite version. This is an ownership/enforcement omission, not evidence that the SQLite dialect itself should be removed.

### 5. Policy recommendation

1. Keep SQLite as a supported dialect and zero-configuration default. Keep PostgreSQL as a separate supported dialect; PostgreSQL CI and the live PostgreSQL 18.6 deployment do not discharge SQLite compatibility.
2. Declare **SQLite 3.35.0 or newer** as the hard feature-compatibility floor. This is the lowest version supported by the production DML currently used, not a claim that arbitrary historical SQLite builds are advisable to deploy. Operators should use a currently maintained OS/runtime build with its security fixes; 3.35.0 itself is not a deployment recommendation.
3. Enforce the floor at SQLite connection/application startup by querying the SQLite engine actually serving the database and refusing an older version with a typed, explicit startup error. Do not inspect only the host's `sqlite3` executable or a possibly unrelated Python interpreter.
4. Make CI prove both ends of the declared contract: an exact minimum-version SQLite integration run at 3.35.x (prefer the last patch release in that series if the policy is expressed as a minimum feature line) and the ordinary current CI runtime. Do not add a large historical-version matrix. The present CI's 3.46.1 run remains useful evidence, but it does not prove 3.35.
5. Align docs/comments with the single floor. Retain the 0002 SQLite dialect branch and all Alembic batch operations. Correct the stale 0002 3.31 explanation and 0004 3.25 product-floor implication. Treat removal of the 0004 SQLite query variant as a separate semantic review, not cleanup bundled into this policy decision.
6. For Docker/Tauri distribution, record and assert the actual SQLite runtime version produced by each build path; their current unused status means no claims about those runtime versions can be made yet.

As of 2026-12-25, SQLite's official chronology lists 3.55.0 (2026-12-07) as the latest released version. This is context for choosing a current CI/runtime endpoint, not a reason to require 3.55.0 as the minimum. https://sqlite.org/chronology.html

### 6. Explicit limits of this investigation

- No Docker container, persistent Docker volume, Tauri sidecar, or local SQLite database was launched or modified. Their unused status was confirmed in the issue discussion.
- No exact-3.35.x Python/SQLite runtime was assembled or tested.
- No end-user inventory or telemetry was available to establish whether third-party installations still run SQLite <3.35. The code cannot honor those installations today anyway because it uses RETURNING; the missing piece is to fail early and state the contract.
- The 0004 SQL branch semantics were identified as a proof obligation, not changed.
- No schema, code, migration, CI, packaging, or runtime files were changed.

## Chronological log

### 2026-12-25 — initial investigation

- Read #727 and its complete discussion; distinguished active PostgreSQL deployment from supported SQLite default and inactive Docker/Tauri paths.
- Read #700 discussion and migration-portability worklog; verified that the migration remediation is already integrated, SQLite 3.46.1 and PostgreSQL 16.16 witnesses passed, and the live PostgreSQL 18.6 schema was inspected read-only.
- Surveyed current configuration, requirements, Dockerfile/Compose, Tauri sidecar build/configuration, backend tests workflow, production RETURNING call sites, schema, Alembic revisions 0001–0006, and relevant migration worklog.
- Checked official SQLite docs for RETURNING, UPDATE FROM, ALTER TABLE ADD COLUMN restrictions, and release chronology.
- No runtime build or database operation was performed. No code change was made.

### Verified checkpoint

- Branch: `audit/727-sqlite-runtime-compatibility`
- Base revision: `0a1afd2879ec6d0dc1a063705f695bb84ac57d88`
- This worklog is the only file added by this branch at this checkpoint.
- No tests were run because this is a repository/runtime-policy investigation and no implementation was made.
- Resume: review this report against #727; decide whether to ratify the proposed >=3.35.0 floor and implementation/test follow-up. If ratified, create a separate implementation work order for typed runtime validation, minimum-version CI witness, documentation corrections, and build-path provenance.


### 2026-12-25 — implementation phase opened on the current main

- Confirmed `main` had advanced to `fb7326f7e9d96b3304080bf2d2e23c06c2a69ce3` through PR #729. Created `fix/727-sqlite-runtime-compatibility` directly from that exact SHA. No history was rewritten and no commit was placed on main.
- The previous audit branch remains append-only at its original one-commit state. Its worklog was carried forward as a file to this branch; it was not cherry-picked and no main history changed.
- Rechecked the official SQLite documentation. `RETURNING` first shipped in 3.35.0; `ALTER COLUMN SET/DROP NOT NULL` first shipped in 3.53.0; `CURRENT_TIME`, `CURRENT_DATE`, and `CURRENT_TIMESTAMP` defaults remain prohibited for `ADD COLUMN` without a pre-3.31 qualification.
- **Correction to the initial report:** The statement that SQLite has no in-place `ALTER COLUMN SET NOT NULL` is stale as of SQLite 3.53.0. The batch migrations remain necessary for a compatibility floor beginning at 3.35.0. The source comment in revision 0002 also has an internal contradiction: its header says SQLite accepts a `CURRENT_TIMESTAMP` ADD COLUMN default, while the actual migration correctly avoids that form. The implementation will correct both comments without changing migration behavior.
- The user requested explicit provenance per requirement. Root `REQUIREMENTS.md` will distinguish a hard compatibility floor from a tested CI point and a build-only toolchain target, and name each requirement's technical cause, repository witness, and the change required to alter it.
- Verification planned: unit tests for version parsing/capability construction and dialect classification; an actual connection-path witness; a CI-only Python DBAPI build linked to the SQLite 3.35.5 amalgamation, followed by the full backend integration suite. No application requirement will be added for pysqlite3; it is a test harness only.
- No application or migration file has been changed yet at this log entry.


### 2026-12-25 — implementation checkpoint: contracts, requirements, CI

- Implemented `SQLiteVersion`, `SupportedSQLiteRuntime`, the single `MINIMUM_SQLITE_RUNTIME_VERSION = 3.35.0`, typed failure classes, and a closed `SupportedDatabaseDialect` in `backend/core/database.py`.
- The shared engine factory rejects undeclared dialects before creating an engine. The SQLite connect hook asks the specific DBAPI connection for `SELECT sqlite_version()` and validates it before PRAGMAs, DDL, migrations, or application SQL. Both application and Alembic engines go through the same gate; PostgreSQL does not.
- Added pure tests for strict version parsing, numeric ordering, exact floor behavior, runtime capability construction, DBAPI capability probing, dialect classification, and early MySQL URI refusal. Extended the integration connection-policy tests to inspect the actual SQLite connection version.
- Added `backend/scripts/check_database_runtime.py`; it reports the live connection's runtime (SQLite with minimum, or PostgreSQL's actual server version without inventing a server minimum).
- Corrected the 0002 `CURRENT_TIMESTAMP` / `ADD COLUMN` comments and the 0004 window-function / batch-nullability rationale. No migration SQL or stored migration history was changed.
- Created root `REQUIREMENTS.md` with explicit provenance for SQLite, PostgreSQL, Python and Node requirements, distinguishing hard floor, CI witness, observed version, and build-only toolchain. Added README links; corrected backend README's PostgreSQL URI from undeclared `asyncpg` to installed `psycopg`.
- Extended backend CI with a live runtime diagnostic and a minimum-line job that builds a test-only DB-API driver statically linked to SQLite 3.35.5 from hash-verified source, then runs the full backend suite. The test driver is not added to application requirements.
- No local tests were run: this session could edit via GitHub API but had no checked-out working tree or local dependency environment. CI evidence is pending.
- The root requirements file and this worklog are new documentation graph nodes. Registration in `tools/doc-graph/generate.mjs`, `docs/doc-graph.json`, and the generated index is the remaining structural-doc step before PR creation.

### Correction — SQLite 3.53 nullability support (2026-12-25)

The initial investigation text correctly records that SQLite 3.53.0 added native `ALTER COLUMN SET/DROP NOT NULL`; the prior pre-amendment worklog claim that SQLite has no such operation is stale. Batch operations remain for the declared 3.35.0–3.52.x supported range. This correction does not change migration behavior.


### 2026-12-25 — documentation graph registration

- Added `REQUIREMENTS.md` to `tools/doc-graph/generate.mjs`'s explicit root-document node set.
- The new worklog is already discovered by the generator's recursive `docs/` scan. Inspected both new files using the generator's fence-stripping and backtick/ADR-token rules; neither introduces an outgoing documentation edge.
- Added the two nodes to `docs/doc-graph.json` with root/worklog genres, current first/last commit dates, and the fresh age bucket. Node count is now 557; edge count remains 2,669.
- Updated the generated index count in `docs/doc-graph.md`. The top-30 stale table and Mermaid projection do not need new entries: the added nodes are not among the stale set and the pruned Mermaid graph contains only ADRs and hubs.
- This graph update was assembled from the committed generator rules and current manifest; the generator itself could not be executed without a local repository checkout. CI's graph freshness gate remains the authoritative check.


### 2026-12-25 — CI first pass and outward execution-path correction

- The first PR CI pass completed the strict backend mypy gate successfully and completed the PostgreSQL migration/concurrency job successfully.
- The ordinary SQLite focused transaction-policy selection and the new live SQLite runtime diagnostic passed. Its full suite completed with 1,035 passed, 4 skipped, and 1 xfailed, but four new parameter cases failed because the test expected title-case labels while the exception rendered lower-case SQLAlchemy dialect keys. This was an assertion/display-contract mismatch; no database/runtime operation failed. Added a typed enum display label (`SQLite` / `PostgreSQL`) so wire identifiers remain lower-case while operator-facing errors are readable. The updated CI run is pending.
- The SQLite 3.35.5 minimum-runtime job successfully downloaded and checksum-verified the pysqlite3 source distribution and official amalgamation, built the test-only DB-API driver, and proved that both Python's `sqlite3` import and the live SQLAlchemy/aiosqlite connection report exactly 3.35.5. Its full-suite step was still running at the time of this entry.
- An outward source survey confirmed that the online Alembic CLI path already uses `AlembicDatabase.from_uri`; the normal app startup opens and validates its `Database.from_uri` connection before `metadata.create_all` and before invoking the legacy pre-Alembic chain. Added an integration witness for a live Alembic connection as a distinct composition path.
- The seven migration modules actually used by the bootstrap chain were identified by reading `db/alembic_bootstrap.py`. Other similarly-named files (`migrate_stamp_library_imports.py`, `migrate_to_sqlite.py`) are outside that chain. The backend README now states that the seven are bootstrap internals and not to be invoked directly; the requirements doc enumerates exactly those paths and classifies older one-off utilities as unsupported rather than claiming the startup gate covers every script in the directory.
- No migration SQL, schema, persisted database, or migration history was changed.


### 2026-12-25 — final CI verification and handoff

- Latest workflow set on implementation head `c20716f0d05e61bf13341d1a92869bd443cccab4`:
  - Backend tests [run 51758352481](https://github.com/KodBena/LengYue/actions/runs/51758352481) completed successfully.
  - Normal SQLite runtime was reported by the live connection as SQLite 3.46.1; the full backend suite completed with 1,040 passed, 4 skipped, and 1 xfailed.
  - Minimum-runtime witness built successfully from the hash-verified SQLite 3.35.5 amalgamation; the live backend connection reported SQLite 3.35.5; the full backend suite also completed with 1,040 passed, 4 skipped, and 1 xfailed.
  - PostgreSQL test service reported PostgreSQL 16.16; migration upgrade/downgrade and concurrency tests completed with 3 passed.
  - Strict backend typecheck [run 51758352496](https://github.com/KodBena/LengYue/actions/runs/51758352496) completed successfully. Generated Workspace models check and mypy legacy allowlist integrity also passed.
- The initial pre-fix run's four new unit-test assertion failures are retained in the chronology above by the earlier issue/CI record: they exposed that unsupported-dialect diagnostics rendered lowercase SQLAlchemy identifiers while the test expected operator-facing labels. The enum now owns the display mapping (`SQLite`, `PostgreSQL`); subsequent latest-head runs are green.
- Added an issue #727 comment with the PR and immutable CI evidence: [comment 8061598716](https://github.com/KodBena/LengYue/issues/727#issuecomment-8061598716).
- Final state check: `main` remains `fb7326f7e9d96b3304080bf2d2e23c06c2a69ce3`; compare `main...fix/727-sqlite-runtime-compatibility` was `ahead`, 26 commits, `behind_by=0`. PR #730 is open and mergeable but was not merged.
- No local tests, Docker image, Tauri sidecar, user-install inventory, or external database were run/inspected. No migration SQL, persisted database, schema, or migration history was changed.
- Resume: inspect PR #730 for review; do not merge without maintainer approval. If another edit is made, rerun the documentation graph freshness and the PR CI suite. The remaining 0004 partial-state SQL equivalence question is intentionally out of scope for this compatibility-policy delivery.
