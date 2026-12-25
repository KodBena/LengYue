# SQLite runtime compatibility policy — #727

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `audit/727-sqlite-runtime-compatibility`
- **Base:** `main` at `0a1afd2879ec6d0dc1a063705f695bb84ac57d88` (2026-12-24; current main when this investigation began).
- **Scope:** Read-only investigation of #727. No application, migration, CI, packaging, database, or runtime changes are made on this branch. This worklog records evidence and a policy recommendation only.
- **Current disposition:** SQLite remains a supported backend dialect. The code's minimum feature requirement is SQLite 3.35.0 because production DML uses `RETURNING`. The historical 3.25/3.31 references do not establish an intended support range below that floor. Recommend an explicit `SQLite >= 3.35.0` compatibility floor, tested at the floor and at the current supported deployment/runtime line, plus a fail-closed runtime check. 3.35.0 is a feature floor, not a recommendation to deploy that unpatched historical release.
- **Implementation branch:** `fix/727-sqlite-runtime-compatibility`
- **Base:** `main` at `fb7326f7e9d96b3304080bf2d2e23c06c2a69ce3` (current main when the implementation branch was created).
- **Scope:** Implement #727's ratified policy on this branch only. Preserve SQLite and PostgreSQL; validate the actual SQLite DBAPI runtime before any SQLite DDL or application SQL; refuse unsupported SQLAlchemy dialects at the database composition boundary; publish version provenance in root `REQUIREMENTS.md`; add a real SQLite 3.35-series CI witness and retain current SQLite/PostgreSQL conformance.
- **Policy:** SQLite `>=3.35.0` is the hard compatibility floor because production DML uses `RETURNING`. This is a feature floor, not deployment advice to use unpatched 3.35.0. CI will run the full backend suite against SQLite 3.35.5 (last patch in the 3.35 series) and the existing current Python runtime. A 3.35.5 witness is a patched-series witness, while SQLite's own documented first feature support remains 3.35.0.
- **Type/contract:** A `SupportedSQLiteRuntime` capability will only be constructible from a parsed actual-connection version at or above the single typed minimum. A closed database-dialect type will express SQLite/PostgreSQL support; other dialects fail at URI composition, not later inside a transaction helper.
- **Outstanding proof obligations:** The exact minimum runtime and full suite await CI execution; Docker/Tauri build-path versions remain unmeasured because those paths are not currently in use; the 0004 SQLite/other-dialect partial-state query semantics remain a separate unresolved proof obligation and will not be modified here. Consumer installations below 3.35 have not been inventoried.
- **Prior investigation checkpoint:** Original read-only evidence and comments remain on `audit/727-sqlite-runtime-compatibility` at `57c4055ebe49c6b134f566d6847ced861478db0f`; the investigation was carried forward as a file, not cherry-picked or rebased.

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
