# Versioned, composable backup/restore — worklog

- **Status:** Active
- **Date:** 2026-12-21
- **Branch:** feat/626-versioned-backup-restore-pr
- **Base:** main at cb0e115b63add2b56a3bc933eebe51db534d48e0
- **Issue:** [#626 — Versioned, composable backup/restore for persisted study state](https://github.com/KodBena/LengYue/issues/626)

## Resume here

PR #676 implements issue #626's tenant-scoped, versioned backup/restore contract over Cards, Library, Workspace documents, and Analysis bundles. Delivery remains subsection-by-subsection against the PR review concordance. **Sections A, B1, B2, B3, and B4 are maintainer-verified. B5 is the current isolated subsection; B6–B7 and C–G remain open.**

The archive is tenant-scoped and excludes credentials, other tenants' rows, global tag counters, unrelated shared data, and browser authentication material. Shared normalized positions and tag definitions are resolved by content hash / tag name. Restore is transactional for all selected units, leaves unselected units untouched, and never invokes backend or frontend migrations.

**B3 contract (maintainer-verified):** export_read_snapshot owns the export transaction and yields the branded ExportSnapshotSession capability. The SQLite path issues explicit BEGIN under the application's WAL policy; PostgreSQL retains REPEATABLE READ. Multi-query unit readers and the export-specific schema identity reader require that capability. The file-backed regression commits a Library-root deletion through a separate engine between Cards and Library reads; both archive units show the pre-delete state, while a later transaction sees the deletion and detached source. The maintainer reports that the focused integration command and full backend suite passed against head 6b2c56bddeb469756691908ece05e6dcf5e862f2; no counts were supplied. The old in-memory explicit-BEGIN test is retained only as a connection-policy test and no longer claims to prove snapshot isolation.

**B2 contract — restore must not silently detach Library roots.** Every archived LibraryRootSource(client_game_id) is preflighted against the selected Library unit or the target tenant's existing Library. Every existing card root affected by a Library-only replacement is preflighted against the incoming Library archive. The default refuses missing targets before replacement writes. The explicit --allow-detached-library-roots override is the only permission to turn unmatched Library roots into detached roots; the command reports the affected stable card/game identities after commit. An archived DetachedRootSource remains valid and needs no override.

When Cards and Library are both selected, the adapter now restores Library first and inserts Cards directly against the replacement stable identity map. Cards-only and Library-only each receive a validated root plan before their respective destructive operation. The repository signatures require the plan / closed card-preservation mode; the three former nullable lookup paths and the post-hoc reattachment helper are removed.

**B2 defect governance:** the permanent generalized-defect tracker is [#679 — Required relationship lookup misses must not be coerced into absence](https://github.com/KodBena/LengYue/issues/679). #626 is the concrete backup/restore witness. The separate SQLite referential-integrity tracker [#675](https://github.com/KodBena/LengYue/issues/675) and discriminated-union tracker [#678](https://github.com/KodBena/LengYue/issues/678) remain distinct and open. #679 must also remain open after its concrete witness is merged.

**B1 contract:** application Database.from_uri() always enables SQLite foreign keys. Alembic alone uses AlembicDatabase, whose explicit outer transaction encloses the complete revision sequence and mandatory whole-database foreign_key_check before commit. Revision 0006 performs targeted legacy reconciliation. The pre-Alembic legacy migration scripts remain unexamined candidates on #675; they are not claimed clean.

**Verification history:** Section A passed its focused suite and the then-full backend suite. B1 passed its focused integration set and the full backend suite at source tree e7ead8bd0205321f1eeff9aa4c707e66239e7e39. The maintainer subsequently reports that B2 verification returned to the established backend baseline: 1 xfail and 4 warnings, with no new failures. This was reported against PR head 61f30c37709a5d2b50be6f6d8c5245353e8d02e6. The repository has no backend CI workflow; this is the maintainer's local execution record.

**B2 verification gate satisfied:** the maintainer reports that tests against PR head 61f30c37709a5d2b50be6f6d8c5245353e8d02e6 returned to the established backend baseline of 1 xfail and 4 warnings, with no new failures. The exact focused/full command lines and test count were not included in the report. The B5 SQLite preflight/snapshot transaction question remains a separate concordance item and is not claimed resolved by B2.

**Latest B2 source/test/documentation checkpoint:** c935cf42df6d44f20b0ba5ab2d70360120d5460e (149 commits ahead of the main base cb0e115b63add2b56a3bc933eebe51db534d48e0). The B2 worklog was committed at 97ee39efa3eba9f2d6ee3dc488584f4788b76355; two subsequent style-only commits are descendants of that worklog commit. PR #676 remains open and draft pending B3–B7 and C–G.

## Investigation record

### 2026-12-21 — issue and persistence-boundary survey

- Read #626 and its discussion (no comments). The requested unit set is Cards, Library game sources, Workspace documents, and Analysis bundles. The issue explicitly requires default-all export, composable restore, explicit manifest presence/absence, and code/schema pairing.
- Read the repository governance and project architecture instructions: AGENTS.md, root README.md, docs/handoff-current.md, docs/adr-synopsis.md, docs/adr/0000-the-alpha-and-the-omega-type-driven-design.md, docs/adr/0012-compositional-and-structural-hygiene.md, backend/CLAUDE.md, frontend/CLAUDE.md, and both test-tree CLAUDE.md files.
- Confirmed the primary owners:
  - Cards and lineage: card, card_source, card_tag, with content in shared normalized_position.
  - Library: tenant-owned game_source, also backed by shared normalized_position.
  - Workspace: all tenant-owned documents rows; the SPA stores its current version in schemaVersion (current source value observed: 86; a missing marker is legacy version 1).
  - Analysis: tenant-owned analysis_bundles, whose scheme, opaque payload, descriptor, and sizes must be preserved without decoding/re-encoding.
  - Shared relations: tag is global and should be recreated/matched by name; normalized_position is content-addressed and shared, so the archive carries only referenced content and restore resolves it by hash.
- Confirmed excluded persistence:
  - Browser localStorage currently stores authentication token / username, not study state; do not export credentials.
  - qEUBO/PBO uses a separate Redis store without user-authentication/tenant ownership; it is not part of this tenant-scoped archive.
  - No production IndexedDB persistence writer was found in the repository code search.
  - User rows, password hashes, JWT signing key, and global tag counters are not user backup units.
- Deployment and migration facts:
  - Backend supports SQLite and Postgres.
  - SQLite is configured for WAL mode; copying only the main cards.db file while it is live is not a sufficient snapshot contract.
  - Docker currently documents a raw cards.db copy/restore recipe, without a manifest, unit selection, or schema/code compatibility checks.
  - Backend schema is Alembic-managed (current repository head observed: 0005_normalize_uuid_bind_format); backend startup upgrades to head.
  - Frontend workspace persistence is independently migrated by the append-only CURRENT_SCHEMA_VERSION ledger.
- **Relational contract conflict found:** card_source has ON DELETE SET NULL for both source FKs and the library delete route documents detached cards as surviving, but check_one_source currently requires exactly one FK to be non-null. The requested “cards without library records” composition requires a detached-root state. The DB contract must admit that state while still forbidding two simultaneous parents. The existing card tree treats a null parent as a root; tests must witness this state rather than relying on SQLite's default FK configuration.
- **Initial defect-class generalization:** (1) a backup can be incomplete or inconsistent when persistence is split across independently-owned stores; (2) more generally, durable state lacks one typed archive protocol that binds unit ownership, relationships, and schema/code provenance into a verifiable recovery object.
- **Initial operational-lapse hypothesis:** persisted data grew across the backend database, workspace document, and analysis-bundle subsystem without a canonical persistence-unit registry or an archive/recovery contract owner. The existing operator copy recipe remained a file-level workaround and was not extended as new persistence owners were introduced.
- Remaining implementation work: complete outward source/use-site survey of relationship consumers and database deletion behavior; define the archive and restore contracts; implement capture/validation/transactional restore; add regression tests including detached roots and cross-tenant exclusion; document the user command and exact code/data pairing; update the issue with the confirmed generalized class and evidence.

## Chronological implementation log

(Entries append below in execution order. Do not rewrite earlier entries; corrections belong in a dated addendum.)


### 2026-12-21 — relationship-contract materialization and GDC

- Completed the SQLite referential-integrity outward survey. The application connection factory sets WAL and synchronous pragmas but not `PRAGMA foreign_keys=ON`. The backend integration fixture independently constructs an SQLite engine without enabling foreign keys; its own comment acknowledges that SQLite requires setup for FK constraints. The sample-database pruning script explicitly enables foreign keys itself. This is not a one-off backup issue: it permits schema-declared FK/ON DELETE invariants to be inactive and makes SQLite behavior differ from PostgreSQL.
- Confirmed the source-link contract mismatch across the stack:
  - `card_source.card_source_id` and `game_source_id` both declare `ON DELETE SET NULL`.
  - The library delete route and frontend ACL promise that cards survive and become detached when a library source is deleted.
  - The exact-one CHECK rejects the both-null state produced by that action.
  - The historical card-tree model is a forest; a node without an in-pool parent is already treated as a root. `is_primary_source` is a vestigial field and is not a sound source discriminator.
- Answered the two defect reflex questions before implementation:
  1. **Type discipline:** a source edge is a discriminated sum of `Branch(parent_card_public_id)`, `LibraryRoot(client_game_id)`, and `DetachedRoot`. Persisted DB references enforce at most one parent; the archive carries stable UUID identity, never local integer PKs. SQLite engine construction must route through one configured factory whose connection policy includes FK enforcement, and integration tests must use the same factory.
  2. **Operational lapse:** the concurrency policy was expanded to WAL/busy-timeout without enabling the other SQLite PRAGMA on which the DDL's referential contract depends; the test fixture also bypasses the common factory. Separately, persistence owners were introduced across backend tables and the workspace without extending the old raw-file backup recipe or registering the new persistence units in a single archive contract.
- Created [#675 — SQLite persistence does not enforce declared referential integrity](https://github.com/KodBena/LengYue/issues/675), labelled `generalized-defect-class`, `backend`, and `testing`. It is a permanent GDC tracker; #626 is the concrete materialization for archive/restore.
- Added a cross-reference comment to #626 (comment ID `7928033178`) linking #675 and recording the exact constraint / connection-factory conflict.
- **No implementation or verification is claimed yet.** The current repository cannot be cloned from this execution environment (DNS resolution to github.com failed); changes are being prepared through GitHub's file API, so every touched file must be kept narrow and the user must run the prescribed backend/frontend tests locally before merge.


### 2026-12-21 — implementation materialized

- Introduced `domain.card_source.CardSourceLink` as a closed three-way discriminated union accepted by the card repository Port: branch, library root, or detached root. The service validates its external nullable request fields before side effects and translates valid create requests into branch/library variants. Repository implementations and the test fake consume the same closed type; callers no longer independently supply two nullable foreign-key IDs.
- Changed `card_source` from exact-one to at-most-one parent reference. Both-null is the detached-root state. The Alembic 0006 migration replaces the old named CHECK, reconciles only the stale association/reference rows covered by the pre-existing CASCADE/SET NULL declarations, refuses cross-tenant references and unclassified remaining SQLite FK violations, and refuses downgrade while detached roots exist.
- Centralized SQLite connection policy through `Database.from_uri`: foreign-key enforcement, WAL/NORMAL, busy timeout, and an explicit `BEGIN` event (so multi-query exports use a real read snapshot). The integration session fixture and Alembic's migration engine now use that same factory. The shipped-sample bootstrap test attempts a root-to-detached transition after upgrade to prove the legacy exact-one CHECK was replaced.
- Added a typed Pydantic archive model with explicit unit state for Cards, Library, Workspace, and Analysis; stable UUID references; content-addressed position snapshots; named tags; per-unit display counters; and opaque analysis payload descriptors. The export repository is tenant-scoped and refuses broken source/position/counter relationships rather than creating a plausible but incomplete archive.
- Added transactional restore adapters. Unit selection is compositional; unselected units remain untouched. Cards and Library use stable IDs to rebind roots when both are available, otherwise represent the root as detached. Library-only restore rebinds existing cards by stable game identity and preserves their primary-source flag. Cross-tenant dependants are rejected.
- Added ZIP manifest/codec and CLI commands `export`, `inspect`, and `restore`. Default export includes every unit; manifest distinguishes included empty units from excluded units. Every payload entry is size- and SHA-256-verified; restore preflight checks unit completeness, path closure, stable-ID uniqueness, card-graph acyclicity, ordinal counters, Workspace metadata, analysis index/payload concordance, producer Git identity, and target Alembic revision before issuing replacement writes. Restore never runs backend or frontend migrations.
- Added Docker build-provenance wrapper and build args for commit, branch/detached identity, dirty state, and frontend schema version. Docker archives are stored in the persistent data volume, and both Docker/backend documentation now direct operators to the logical archive rather than copying a live WAL database file.
- Added unit tests for the discriminated source unions, archive manifest invariants, safe paths, empty-but-included units, checksums, and incomplete unit rejection; added integration tests for detached roots, SQLite SET NULL enforcement, and legacy CHECK migration.
- **Verification status:** code and tests have been authored but not executed in this environment. A repository clone could not be established because DNS resolution to GitHub failed; the repository has no backend CI workflow. The draft PR therefore asks for the local backend test pass before merge. No claim of green tests is made.
- The concrete relationship invariant is tracked separately in [#675](https://github.com/KodBena/LengYue/issues/675), the permanent `generalized-defect-class` record. #626 remains the implementation/recovery work item and is not closed by this worklog entry.


### 2026-12-22 — PR #676 review concordance and corrective work

- Read and reconciled Agent 1, Agent 2, Agent 3, and the three-agent concordance summary on [PR #676](https://github.com/KodBena/LengYue/pull/676). The archive domain and manifest were consistently judged sound; the two blockers were reproduced by Agent 3:
  - The original revision 0006 could not batch-copy legacy `card_source` rows while the Alembic SQLite engine enforced foreign keys.
  - The original global `isolation_level=None` plus engine-level `BEGIN` listener caused four pre-existing route tests to fail with nested BEGIN errors (Agent 3's run: 809 passed, 2 skipped, 1 xfailed, 4 failed; the same tests passed on main).
- Replaced the global SQLite transaction override with an export-scoped explicit `BEGIN` inside the backup session. Normal application and integration connections retain the driver's original transaction mode; the ZIP exporter alone owns the long-lived WAL read snapshot.
- Added a named `MIGRATION_SQLITE_POLICY`: application/test connections set `PRAGMA foreign_keys=ON`; Alembic's SQLite engine alone sets it OFF before its transaction so revision 0006 can batch-rebuild the legacy table. The migration then logs pre-counts and changed row counts, reconciles only declared CASCADE/SET NULL orphans, rejects cross-tenant references, and runs a whole-database `foreign_key_check`. Unrelated violations abort with table/row identifiers rather than being silently deleted.
- Extended the shipped pre-0006 database bootstrap regression to seed dangling library and parent-card references plus orphan `card_source`/`card_tag` associations. It asserts legitimate card/source and card/tag relationships survive, expected orphans are removed, dangling references become detached, and downgrade is refused after detached roots exist. Added a direct test of the application-vs-migration FK connection policies and the export-only explicit BEGIN pattern.
- Closed the Workspace CardId recovery gap without serializing source database IDs. Active Workspace numeric fields (`BoardState.sourceCardId`, review queue, and both grind-tracking lists) are encoded as stable `card.public_id` UUID strings in the archive and rebound to target CardIds on restore. Cards-only replacement remaps the existing active Workspace through current CardId → public UUID → new CardId; Workspace-only restore resolves UUIDs against cards already present. Both paths fail before deleting the relevant unit when a referenced card is missing.
- Export now refuses an active workspace document with missing/stale `schemaVersion`, verifies its own completed archive with `verify_archive` before atomic rename, and rejects duplicate source rows. Malformed embedded Docker Git identity now degrades to `UnknownBuildIdentity`; detached roots cannot be minted through the normal card service; control-flow asserts were replaced with explicit errors.
- Deployment/operator guidance now covers the fresh Docker backup directory, closing clients to prevent autosave races, one-off-container restore, Library-first then Cards for separate invocations, and using a fresh database rather than attempting a downgrade when the live backend schema has moved beyond the archive. `FEATURES.md` is updated. The single-Alembic-head limitation is explicit.
- **Verification remains outstanding.** Agent 3's 809/4 result is for the superseded reviewed PR head, not this corrected branch. The revised tests and full backend suite have not been executed in this environment; GitHub DNS prevented a local clone, and the repository has no backend CI workflow. PR #676 must remain draft until the focused suite, full backend suite, and pre-0006 migration regression pass locally.


### 2026-12-22 — Section A (A1–A3) corrected

- Re-read the PR #676 concordance and mapped the interactions with B1 (separate Alembic migration connection policy), S2 (separate Workspace CardId traversal structure), V2/V3 (broader test selection / CI), and T4 (the static typing gate). Kept all four outside this implementation slice.
- Answered ADR-0000's two questions before correction:
  1. **A1 type/contract:** preserve the required Pydantic discriminated union and construct each variant with its declared Literal discriminator; a Pydantic-aware static gate can catch omission of required fields. Runtime adapter tests witness every schema state.
  2. **A1 operational lapse:** schema_identity() had no executed adapter test across its branches; the corrective cycle had not run backend collection/full tests, and the repository has no backend CI workflow.
  3. **A2 type/contract:** the pytest marker namespace must be imported as a module dependency; this is a one-off test-module name-resolution issue, not a new domain class. **Operational lapse:** the test module was not collected after authoring.
  4. **A3 type/contract:** no code/type change is warranted; the traversal returns ordered occurrences and the test oracle is wrong. **Operational lapse:** the manually enumerated expected tuple omitted one occurrence and was not checked against the actual traversal ordering.
- Expanded A1 beyond the original managed-database symptom: absent version table, empty version table, and exactly one active revision all omitted the required union discriminator. Fixed all three constructors with explicit kind values.
- Created [#678 — Discriminated-union variants must carry their declared discriminator](https://github.com/KodBena/LengYue/issues/678), labelled generalized-defect-class, backend, testing, and bug. The issue records vertical/horizontal generalizations, operational lapse, typed correction, and the named backend discriminated-union survey. It remains open until the correction lands and its witnesses are verified.
- Surveyed the archive identity/source unions, their construction sites, the card-source union/service, and existing ImportOutcome and pipeline DSL unions. Only the three BackendSchemaIdentity constructor omissions were confirmed in that named universe; the other inspected variants were disconfirmed candidates. Other sub-projects and union implementations outside that universe remain unexamined.
- Changed backend/repositories/backup_export_repository.py to pass kind='unversioned' on both unversioned paths and kind='alembic' on the single-revision path. Added adapter integration tests for all three states in backend/tests/integration/repositories/test_backup_export_repository.py.
- Added the missing pytest import to backend/tests/integration/test_database_connection_policy.py; corrected only the expected ordered reference tuple in backend/tests/unit/domain/test_backup_archive.py from (17, 29, 29, 17) to (17, 17, 29, 29, 17). Retrofitted the required path/license source headers on the touched existing files.
- Committed as 317424c8287db45fb7faca8524d3124fd2f4d9f8, parent cf24a1210a87333a6c16aedd2383d2cd37f6c17d; branch update was a normal fast-forward with an expected-head lease. Verified the PR now points to that commit and fetched the four changed files back from the committed ref.
- **Tests not run.** The local clone still fails because DNS cannot resolve github.com; no assertion of green status is made. Focused command and full-suite command are listed in Resume here.

### 2026-12-22 — carrying the latest -pr commits onto the unsquashed history

- **Observation (GitHub activity log):** feat/626-versioned-backup-restore-pr was created at 22:31Z on 2026-12-21, after feat/626-versioned-backup-restore held 67 commits, and received the same content as four squashed commits before PR #676 was opened from it.
- GitHub does not allow changing an open PR's head branch. The maintainer approved force-pushing the unsquashed history onto -pr instead.
- Cherry-picked 317424c8 (now 6a2ede13) and 8c6b88b0 (now 89354df8) onto the unsquashed history without conflicts, and restored the executable bit in f669ed50. The tree at f669ed50 is identical to 8c6b88b0.
- A push of a backup tag for 8c6b88b0 was refused with HTTP 403. The force-push to -pr has not been done at the time of this entry.
- No tests were run.


### 2026-12-22 — Section A verification and branch-history restoration

- The maintainer ran the focused Section A command from `backend/`:
  `pytest tests/integration/repositories/test_backup_export_repository.py tests/integration/test_database_connection_policy.py tests/unit/domain/test_backup_archive.py`
  Result: all tests passed.
- The maintainer then ran the full backend suite with `pytest`. Result: all tests passed, with 1 xfail and 4 warnings. The xfail is not a failure. The warning details have not been supplied in this record, so their disposition remains unclassified rather than presumed benign.
- The Section A verification gate is therefore satisfied by maintainer-run execution. The code and test witnesses for A1–A3 have passed both focused and full-suite execution.
- **History correction:** the maintainer reports that the PR head had been made to point at a squashed history, contrary to the append-only history rule. The branch was corrected so the PR again points at the branch history with the Section A commits carried on it. The current PR head observed after this correction is `2dfc46e4a7c3503ee9835c0c2e2979b47b06417c` (112 commits). This is a history-integrity correction, not a content change to Section A.
- PR #676 remains draft pending the remaining concordance subsections and review; #678 remains open as the permanent GDC tracker. Do not close the GDC when its concrete witness is merged.


### 2026-12-22 — verification-record follow-up

- Corrected the Resume-here verification status to reflect the maintainer's completed runs; the earlier “not run here” status remains only in the chronological record of the state at that time.
- The verification-record commit itself advanced the PR head to `d4374d46cd1dfbc0c696838527bc021c14bda98d` (113 commits). The Section A source/test tree is unchanged by this documentation-only commit.
- The PR branch remains on the restored unsquashed branch history. This entry records the subsequent documentation commit without rewriting the earlier history observations.


### 2026-12-22 — GDC #678 restoration and warning classification

- Restored the original #678 issue identity after its title had been changed to `[deleted]`, its body removed, and it closed. The issue now again has the canonical title, full GDC body, original labels (`generalized-defect-class`, `backend`, `testing`, `bug`), and open state. The original issue number was retained; no replacement issue was created.
- The restored body preserves the class-level and horizontal generalizations, the two-question defect reflex, the confirmed/disconfirmed/unexamined outward survey, the correction, and the maintainer's test evidence. #678 remains a permanent GDC tracker and must not be closed when its concrete witness is merged.
- Classified the four warnings from the maintainer's full-suite output:
  - Three `StarletteDeprecationWarning` warnings map to two uses in `backend/api/routes/analysis_bundles.py` and one in `backend/api/routes/library.py`. All use deprecated `status.HTTP_413_REQUEST_ENTITY_TOO_LARGE`; the replacement named by Starlette is `status.HTTP_413_CONTENT_TOO_LARGE`. These are production route call sites and remain an explicit deprecation cleanup, not a test failure.
  - One `InsecureKeyLengthWarning` maps to the deliberately wrong 12-byte HS256 key `"wrong-secret"` in `backend/tests/integration/routes/test_auth_routes.py::test_me_with_wrong_secret_token_returns_401`. This is a test-only fixture warning. It does not establish that the application's configured JWT secret is weak; it should use a sufficiently long but still incorrect fixture key to preserve the test's wrong-secret condition without warning.
- No warning suppression or production behavior change was made; these cleanups are separate from the Section A implementation scope.


### 2026-12-22 — PR #676 Section B1: make the Alembic FK exemption transaction-bound

- **Scope:** B1 only. B2–B7 and C–G remain outside this work unit.
- **Two-question defect reflex:**
  1. **Type/contract:** an FK-disabled SQLite engine must not be a caller-selectable variant of the ordinary application Database. The new AlembicDatabase exposes only a run_alembic callback boundary: it opens the migration transaction, runs the complete Alembic sequence, performs the SQLite whole-database foreign_key_check, and commits only if the check passes. The unchecked engine/connection is not part of its public API.
  2. **Operational lapse:** the initial repair represented the FK exception as a connection-factory policy but placed its integrity postcondition inside revision 0006. The exception therefore covered every present and future Alembic revision while its check covered only one revision.
- **Correction authored:** application Database.from_uri no longer accepts a SQLite policy argument and always enables FK enforcement. AlembicDatabase owns the isolated FK-off connection, an explicit SQLite BEGIN hook on its own engine, one outer transaction around the entire Alembic run, and the mandatory post-sequence FK audit before that transaction commits. The global application begin listener and global sqlite isolation-level changes remain absent.
- Revision 0006 retains its targeted CASCADE/SET NULL reconciliation, row-count logging, and cross-tenant refusal. Its duplicate whole-database check is removed; the Alembic boundary now owns that invariant once for every revision sequence.
- Added a file-backed regression that creates a dangling FK while migration enforcement is disabled, proves the final audit rejects it, and proves the exception rolls back both the DDL and invalid row before an application connection can observe them. Existing application FK and export snapshot-boundary tests remain.
- **Outward survey residual:** Alembic's env.py is the B1 execution boundary. The separate pre-Alembic bootstrap chain calls seven legacy backend/scripts/migrate_*.py modules, each constructing an engine directly with create_async_engine(config.DATABASE_URI), bypassing Database.from_uri(). The present survey established the bypass but did not establish that these scripts produce FK-invalid data; they are therefore recorded as unexamined candidates under #675, not silently counted as clean and not folded into B1.
- **Verification:** not run in this authoring environment. Maintainer should run the focused integration test and then the full backend suite before this subsection is treated as verified. Exact focused command: pytest tests/integration/test_database_connection_policy.py tests/integration/test_alembic_bootstrap.py tests/integration/test_uuid_bind_format_migration.py.


### 2026-12-22 — B1 checkpoint provenance and institutional corrections

- B1 source implementation is a linear, append-only commit sequence: 473c5baf606a17809a51816191900d9cd2fc76ee (migration execution boundary and regression), e1e0742e4f41641dba4754811627b5258524766c (restore existing WAL/concurrency rationale and use a closed profile enum), and 45e5962a14ddd92540497a2cc15149a2849bf8ea (remove stale policy wording). Each commit's parent is the immediately preceding branch head.
- Updated PR #676's live description to distinguish the already-verified Section A result from B1, whose verification is pending. Added the implementation summary and the exact focused/full-suite commands in a PR comment.
- Added an outward-survey addendum to #675. It records the seven pre-Alembic direct-engine construction paths as unexamined candidates rather than treating them as disconfirmed. The older comments describing the intermediate Alembic policy are retained as historical records; this addendum states the final implementation.
- No tests were run in this authoring environment. Section A's earlier maintainer-run result does not verify B1.


### 2026-12-22 — external Alembic transaction mechanism probe

- Ran an isolated SQLite transaction probe with SQLAlchemy 2.0.50 and Alembic 1.18.4 using the same mechanism B1 relies on: FK enforcement disabled on connect, an explicit BEGIN event, an outer Connection.begin(), and MigrationContext configured with transaction_per_migration=False.
- **Observed:** after MigrationContext.begin_transaction() exited, the outer SQLAlchemy transaction remained active. PRAGMA foreign_key_check reported the deliberately inserted child row with a missing parent. Raising on that result caused the outer rollback to remove both created tables; a fresh connection observed neither table.
- This supports the synchronous SQLAlchemy/Alembic external-transaction contract and the rollback mechanism. It is not a project test and does not verify the async aiosqlite wrapper or complete migration chain; aiosqlite is unavailable in this authoring environment. The focused project integration command and full backend suite remain required.


### 2026-12-22 — B1 constructor defect: Python dataclass name mangling

- **Observed maintainer test result:** 834 passed, 1 xfailed, 9 failed. All nine failures share one cause at AlembicDatabase.from_uri(): Python raised TypeError because the generated dataclass initializer does not accept the unmangled keyword __engine. Five bootstrap tests, the B1 rollback regression, and three migration tests reached the same constructor failure. The reported PytestUnhandledThreadException warnings occurred in the same failed run; their status must be reassessed after the constructor failure is removed.
- **(a) Type/contract:** the defect class is disagreement between a generated dataclass constructor signature and construction call-sites caused by Python's double-underscore name mangling. Dataclass fields in this non-inheritance resource container use single-underscore private names (_engine and _sqlite), which are the names in the generated typed initializer; the factory calls that exact signature. The constructor signature remains the single source of truth.
- **(b) Operational lapse:** I authored the dataclass fields and factory call without checking the generated initializer signature, and delivered B1 without running the direct AlembicDatabase.from_uri() path. The earlier mechanism probe exercised SQLAlchemy/Alembic transaction behavior, not this Python object-construction boundary.
- **Outward survey:** AlembicDatabase has one construction site, its from_uri() factory. The exact double-underscore field/call pair occurred only in this class; the adjacent Database dataclass uses non-mangled fields. No additional instance of this specific name-mangling shape was found in the inspected database module. This is a bounded local survey, not a claim about every dataclass in the repository.
- **Correction:** renamed the dataclass fields to _engine and _sqlite and updated the factory and methods to use the same fields. Added a positive file-backed regression proving that a valid FK-off migration sequence passes the mandatory audit and commits; the existing negative regression proves an invalid sequence is rejected and rolled back.
- **Verification:** the corrected code has not yet been run by the maintainer. Repeat the focused command recorded in Resume here, then the full backend suite. Reclassify the two PytestUnhandledThreadException warnings from the previous run only after observing the clean-path result.

### 2026-12-22 — B1 bootstrap stage-boundary defect and correction

- **Maintainer verification evidence on the previous head (5bd98f7c5e45919f00eafbbd609d0ceb0fbf0be1):** the focused command reported 11 passed and 1 failed. The only failure was test_bootstrap_on_shipped_sample_db_reaches_head; the full backend run did not expose a new failure beyond the previously known one xfail and four warnings.
- **Failure mechanism:** bootstrap_alembic() performed command.stamp(cfg, revision) and command.upgrade(cfg, head) as separate Alembic environment invocations. The new runner audited at the end of each invocation, so it audited immediately after the baseline stamp. The shipped-sample regression intentionally seeds pre-0006 dangling card_source and card_tag relationships; revision 0006 is responsible for reconciling those declared CASCADE/SET NULL effects, but had not run when the stamp-level audit fired.
- **(a) Type/contract:** the defect class is a terminal integrity postcondition evaluated at an intermediate stage boundary. A stage is not a completed migration unit until all required follow-on migrations have run. The bootstrap now executes its optional stamp and upgrade-to-head commands through one AlembicDatabase.run_alembic(Callable[[Connection], None]) boundary, so the final FK audit runs once after the complete bootstrap Alembic sequence and before commit. The env boundary accepts a supplied connection only after checking that it is a synchronous SQLAlchemy Connection; standalone CLI invocations continue to construct their own audited runner. No unchecked or audit-disabled path was added.
- **(b) Operational lapse:** the initial verification exercised a single Alembic command inside the runner and did not execute the bootstrap's actual two-command lifecycle against the deliberately invalid pre-0006 sample state. The earlier external transaction probe established transaction ownership, but not command-sequence composition.
- **Correction:** backend/db/alembic_bootstrap.py now reuses the runner's connection across stamp and upgrade head. backend/alembic/env.py uses that external connection for each Alembic command rather than opening a nested runner. The existing shipped-sample regression now asserts that FK violations exist before bootstrap and that none remain after bootstrap; revision 0006 remains the sole owner of its targeted cleanup.
- **Commit:** 092889cf44079dc54d39978cf4e40310c6d8967a (parent 5bd98f7c5e45919f00eafbbd609d0ceb0fbf0be1), followed by the worklog/style checkpoint in this commit. The branch and PR head were verified at the code commit before this documentation follow-up; all updates remain normal fast-forwards.
- **Verification remains pending:** the maintainer must rerun the focused command from backend/ and then the full backend suite against the updated head. The 11/12 result above is evidence for the previous head, not the correction. B1 is not discharged until the shipped-sample test and full suite pass.

### 2026-12-22 — B1 maintainer verification

- **Maintainer-run verification against the source tree at e7ead8bd0205321f1eeff9aa4c707e66239e7e39:** the focused B1 integration set and the full backend suite returned to the established green baseline. The full `python -m pytest` run has no failures, with **1 xfail and 4 warnings**. The xfail is expected; the four warnings are the previously classified three Starlette HTTP 413 deprecations and one deliberately short wrong-secret JWT test fixture key. No new warning or test failure was reported.
- The passing full suite includes `test_bootstrap_on_shipped_sample_db_reaches_head`, which had been the sole failure on the preceding source tree. Its assertions now witness both sides of the migration contract: the deliberately invalid pre-0006 fixture begins with FK violations, and the complete bootstrap reaches head with no FK violations.
- **B1 verification gate satisfied:** the Alembic FK-off exception remains confined to the typed migration runner, stamp and upgrade share one transaction, the final FK audit runs after the complete bootstrap Alembic sequence and before commit, and the negative/positive connection-policy regressions and shipped-sample recovery path pass.
- This evidence is the maintainer's local execution record; the repository still has no backend CI workflow. PR #676 remains draft because B2–B7 and C–G from the review concordance remain outside this subsection.


### 2026-12-22 — B2: fail closed on unresolved Library roots

- **Scope:** B2 only. The interaction with combined Cards+Library ordering is handled within this subsection because it is one of the three confirmed paths. B3–B7 and C–G remain outside scope; in particular, the SQLite read-snapshot concern in B5 is not claimed resolved here.
- **Two-question defect reflex:**
  1. **Type/contract:** the general class is a missing stable relationship target coerced into absence. A required relation must not be encoded as optional merely because lookup can fail. The adapter now classifies every Library-root candidate into the closed MatchedLibraryRoot | ExplicitlyDetachedLibraryRoot disposition, each carrying a literal discriminator. LibraryRootRestorePlan is immutable and constructed through the policy validator. restore_cards requires the plan; restore_library accepts a closed ReplaceCardsFromArchive | PreserveExistingCards mode, with a plan mandatory when Cards are preserved.
  2. **Operational lapse:** the restore adapter used optional mapping lookups at all three relationship sites without one cross-unit preflight contract, and the restore test suite had no adapter integration tests for the three compositional modes. Since the database intentionally supports detached roots, the missing-target path silently fell into a valid persistence state and was not distinguished from an explicitly detached archive source.
- **Confirmed concrete surfaces:** Cards-only (archive root vs target Library), Library-only (existing card roots vs replacement Library), and Cards+Library (archive root vs included Library). The old combined order restored Cards against the old Library and then repaired links post hoc; it is now Library-first, so new Cards bind directly against the replacement identity map. The old post-hoc reattachment helper is removed.
- **Disconfirmed / distinct states:** an archive DetachedRootSource is explicit and remains restorable without the override. FK-driven detachment caused by a deliberate Library-source deletion is a legitimate lifecycle state and is not prohibited. The ordinary client_game_id get-or-create path is not a restore fallback.
- **Outward survey:** the three restore lookup sites are confirmed. The adjacent normal get-or-create identity path and explicit detached-root / deletion-lifecycle paths are disconfirmed as instances of this class. Other future or external import/restore workflows composing separately-owned units remain unexamined; the survey was bounded to the current repository's client-game identity paths.
- **Correction:** default restore policy requires every candidate Library root to resolve. --allow-detached-library-roots explicitly allows the validator to classify missing targets as detached, and the CLI reports the affected stable card/game identities after commit. Cards-only preflights against the target Library; Library-only preflights existing card roots against the incoming archive; combined restore preflights archive Cards roots against the included Library before replacement.
- Added adapter integration tests for all three paths, including refusal before target replacement, explicit override behavior, matched-root reattachment, direct binding against the combined replacement Library, and preservation of explicit archived detached roots. Added guard tests for unvalidated plan construction and an unknown runtime policy value.
- Updated docs/backup-restore.md with the fail-closed default, explicit override, Library-first separate restore order, and the irreversibility of lineage loss after an authorized detachment.
- Created permanent open GDC [#679](https://github.com/KodBena/LengYue/issues/679), with the class-level generalization, two-question reflex, confirmed/disconfirmed/unexamined survey, typed correction, and operational lapse. Added the cross-reference comment to #626 (comment ID 7939046390). #679 is canonical institutional memory and must remain open after the concrete B2 witness is merged.
- **Append-only implementation history:** the B2 code, integration tests, and operator documentation were added in successive ordinary commits on feat/626-versioned-backup-restore-pr; no commit was amended, squashed, force-pushed, or otherwise rewritten. The source/test/documentation checkpoint before this worklog update is 0fe4a92fb6908e9e5f7a0e27080777d4e4042b8c.
- **Verification remains pending:** no B2 test or typecheck command has been executed in this authoring environment. From backend/, run pytest tests/integration/repositories/test_backup_restore_repository.py -q, then pytest. Do not treat Section A or B1 results as evidence for B2. PR #676 remains draft until the maintainer's results have been observed.


### 2026-12-22 — B2 post-worklog formatting checkpoint

- After the B2 worklog entry at 97ee39efa3eba9f2d6ee3dc488584f4788b76355, two small follow-up commits wrapped the newly authored repository declarations / loop and the new integration-test assertions. Their commit IDs are 2b65120bf8c7aba17bc4b1d7c02e1abdc84fcf87 and bae287bfb57d3ab7c6b354b843ca2312b1032b91.
- The commit graph confirms the worklog commit is the parent of the first formatting commit, and the second formatting commit is its child. The PR branch remains a fast-forward chain; no history rewrite or loss of the B2 worklog occurred.
- The latest source/test/documentation checkpoint is bae287bfb57d3ab7c6b354b843ca2312b1032b91. These changes are formatting-only; B2 behaviour and test coverage are unchanged.
- No tests or typechecks were run. The focused B2 adapter test and full backend suite remain to be run by the maintainer.


### 2026-12-22 — GDC generalization, outward survey, and severity addendum

- Generalized #679's title from the concrete detached-root symptom to the defect class: **Required relationship lookup misses must not be coerced into absence**. The original issue record and labels remain; the body now contains an appended section rather than erasing its earlier wording.
- Extended the outward survey to two adjacent required-reference families in the same backup/restore boundary: branch-parent public UUIDs and Workspace-to-Card public UUIDs. Both are currently rejected when missing; they are disconfirmed instances, not additional B2 defects.
- Added the ADR-0008 substitution-test calibration: within the archive, the same class could erase branch lineage or active Workspace bindings; the hypothetical worst case is a required ownership/authorization reference being treated as absent. This is severity calibration, not a claim that the current tenancy boundary has that defect.
- The latest B2 source/test/documentation checkpoint is c935cf42df6d44f20b0ba5ab2d70360120d5460e. The B2 worklog updates remain descendants in the append-only branch history.
- No tests or typechecks were run. B2 verification remains pending the focused adapter integration test and full backend suite.


### 2026-12-22 — B2 maintainer verification

- The maintainer reports that tests against PR head 61f30c37709a5d2b50be6f6d8c5245353e8d02e6 returned to the established backend baseline: **1 xfail and 4 warnings**, with no new failures.
- This satisfies the B2 verification gate on the evidence supplied. The exact focused/full command lines and total test count were not included in the report, so they are not inferred here.
- The four warnings remain the previously classified baseline warnings; no warning suppression or warning cleanup was folded into B2.
- B2 is now maintainer-verified. The remaining PR concordance subsections B3–B7 and C–G remain outside this work unit and keep PR #676 in draft.
- The B5 SQLite read-snapshot/preflight transaction concern remains unexamined by this subsection and is not claimed resolved.

### 2026-12-22 — Section B3: export snapshot consistency

- **Scope:** B3 only. B4–B7 and C–G remain outside this work unit. The restore preflight/write transaction in B5 is unchanged and remains open; this work does not claim that export snapshot isolation resolves restore atomicity.
- **Review requirement:** B3 identified that the earlier in-memory, single-connection test only showed that explicit BEGIN could be issued. It did not establish that the export observes one database state when an independent writer commits between unit reads.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is a multi-query export reader that can be called with an ordinary AsyncSession, even though its contract requires one database snapshot. ExportSnapshotSession is a distinct NewType, yielded only by export_read_snapshot(). The export_cards, export_library, export_workspace, stream_analysis, and export_schema_identity functions require that capability; an ordinary session is not implicitly substitutable at typed call sites. The generic schema_identity() remains available to restore because it is also used there; export calls go through the capability-requiring wrapper.
  2. **(b) Operational lapse:** snapshot setup was embedded in the CLI while the test independently repeated BEGIN on an in-memory connection. There was no shared typed boundary between production and test, no file-backed database, and no independent writer. The test therefore duplicated a transaction statement without testing the semantic guarantee. No production snapshot inconsistency has been demonstrated; the B3 deficiency was an unproven contract.
- **Implementation:** moved SQLite explicit BEGIN and PostgreSQL REPEATABLE READ into export_read_snapshot(). The context manager owns session.begin(), refuses unknown dialects instead of silently producing a statement-level export, and only yields the branded session after isolation has been established. export_archive() now performs user/schema lookup and every selected unit read through that context. Application-wide transaction policy and the Alembic migration boundary are unchanged.
- **Regression:** the test uses a file-backed SQLite database configured through the production Database.from_uri() factory and a second independent Database engine. It seeds one Card root linked to one Library row, then the open export reads the schema identity and Cards unit. The independent writer deletes the Library row and commits; the schema's ON DELETE SET NULL transition detaches the live Card. The still-open export must nevertheless read the pre-delete Library row, so the archived Card root and Library unit remain mutually resolvable. After the snapshot closes, a fresh reader must see the Library row gone and the Card source detached. Without the physical SQLite read transaction, the post-commit Library query observes the deletion and the cross-unit assertion fails.
- **Existing test clarification:** renamed the in-memory explicit-BEGIN test to test_application_sqlite_factory_leaves_explicit_begin_to_the_caller and documented its narrower purpose: it proves the ordinary application connection factory does not install a global begin hook; it is not snapshot-isolation evidence. The new file-backed independent-writer test owns that claim.
- **Outward survey:** within the current export/restore call graph, every multi-query unit reader is now capability-typed and the sole production export call path enters the shared snapshot context. schema_identity() is intentionally not capability-restricted because restore also uses it; the export-specific wrapper is. The ordinary request-session factory, Alembic runner, and restore preflight/write sequence were not changed. SQLite is the runtime exercised by the new regression; PostgreSQL keeps its existing isolation-level branch but was not run here. External callers and PostgreSQL runtime behavior remain unverified. No second current-code witness of a broader snapshot-boundary defect was established by this bounded survey, so no additional GDC issue was created; #626 remains the concrete B3 work item.
- **Append-only implementation history:** the source/test changes are a parent-linked fast-forward sequence: cc22a12c54daf21b7ac679521d23ff516d223a94 (shared snapshot capability and first regression), a59e62bec4f1d7e9265c95da650c4f978237233a (preserve restore's generic schema reader and correct the Analysis payload binding), 94eda9514a86c4428f98e175e99a4a42186a2a34 (brand the export schema-identity read), 38b99b84c2947a14623834026aeac223e3b30d96 (cross-unit Library deletion regression and clarify the existing connection-policy test), and acf6a59656aa442f75c801dda247810bc765b476 (complete the regression's Library-reader import). No commit was amended, squashed, force-pushed, or otherwise rewritten.
- **Verification:** not run in this authoring environment; there is no local repository checkout available to execute the backend suite, and the project worklog records that this environment cannot clone the repository because GitHub DNS resolution fails. The repository has no backend CI workflow. From backend/, run pytest tests/integration/repositories/test_backup_export_repository.py tests/integration/test_database_connection_policy.py -q, then pytest. B3 remains unverified until the focused and full-suite results are reported against this head. Do not infer the earlier 1-xfail/4-warning baseline as a result for this change.

### 2026-12-22 — B3 maintainer verification

- The maintainer reports that both commands recorded in the B3 implementation handoff passed against PR head `6b2c56bddeb469756691908ece05e6dcf5e862f2`: the focused export-snapshot / SQLite connection-policy integration set and the full backend suite.
- No passed-test count, xfail count, warning count, or raw runner output was supplied; none is inferred here.
- **B3 verification gate satisfied.** The new independent-writer regression and the full backend suite are reported passing. This is the maintainer's local execution record; the repository still has no backend CI workflow.
- The earlier B3 entry's "Verification: not run" line records the state at authoring time. This dated addendum supersedes that status without rewriting the point-in-time record.
- B4 is the next isolated subsection: add a restore-adapter integration regression for Workspace-only restore when an archived stable Card UUID is absent from the target tenant, proving existing Workspace documents remain unchanged. B5's SQLite transaction/snapshot question remains separate.

### 2026-12-22 — Section B4: Workspace-only restore against missing target Cards

- **Scope:** B4 only. B5's SQLite transaction/snapshot question and B6's document-key ownership invariant remain separate. B2's Cards/Library relationship plans and B3's export snapshot boundary are not changed.
- **Finding classification:** B4 is a required adapter-level verification gap, not a confirmed missing production guard. The concordance itself notes that `restore_workspace()` checks target Card public UUIDs before deleting documents; the missing evidence was a restore-adapter test against a real target session.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general failure class is destructive replacement proceeding before every stable external reference has been resolved against the target. Target membership is database state and cannot be established by a static UUID type alone. A separate destructive writer could require a `ResolvedWorkspaceRestore` capability minted by target-bound preflight; however, no such writer is exposed today. The single `restore_workspace()` adapter owns both phases: it loads the target UUID map, validates metadata/document reference equality, constructs every remapped document, and only then issues the tenant document delete. Splitting it or adding a second wrapper type without a separate writer would add no stronger call-site guarantee in this slice. No production type or control-flow change is justified by the observed code.
  2. **(b) Operational lapse:** tests exercised the pure `restore_workspace_card_ids()` translation but did not call the persistence adapter with a target tenant that lacked the referenced stable Card UUID and already held Workspace rows. Thus the destructive ordering and no-mutation postcondition had no integration witness.
- **Regression added:** `test_workspace_only_restore_refuses_missing_target_card_before_deleting_documents` seeds a target user with two existing Workspace documents and no Cards. The incoming active document references a UUID that is absent from that target; metadata lists the same UUID, so the test reaches target resolution rather than failing the archive-metadata consistency check. It invokes `restore_workspace()`, expects the specific missing-target refusal, then compares every existing document key, JSON value, and `updated_at` value before and after. The incoming-only document must not appear.
- **Interaction check:** this is the Workspace-only adapter path; no Cards or Library replacement is selected. It does not exercise concurrent target mutation and therefore does not discharge B5. It does not change B2's root-plan behavior or B3's export read transaction. The target session is the regular integration fixture because the property under test is validation-before-first-write, not cross-connection snapshot isolation.
- **Outward survey:** the top-level restore orchestrator calls `restore_workspace()` only for the selected Workspace unit. That adapter is the owner of the destructive document replacement and the target stable-UUID resolution. The domain translation helper remains a separate pure layer; this test deliberately crosses the adapter boundary. No second Workspace delete path or current alternate caller was established by the bounded source review. No GDC was created: the production guard is present and the finding is missing evidence, not a confirmed defect-class witness.
- **Append-only implementation:** the B4 regression is committed at `ea86d288eb9fa559d019e0ed909818f11bc72722`, parent `b7ed59abb4f45e3fdcd2c72182985972afa4ca41`. This is a normal fast-forward commit; no existing commit was amended, squashed, or rewritten.
- **Verification:** not run in this authoring environment. From `backend/`, run `pytest tests/integration/repositories/test_backup_restore_repository.py -q`, then `pytest`. B4 remains unverified until the maintainer reports the result against the current PR head.



### 2026-12-22 — B4 maintainer verification

- The maintainer reports that both the focused `pytest tests/integration/repositories/test_backup_restore_repository.py -q` command and the full backend `pytest` suite passed against PR head `3fe7c920ce5f39b91d13aa575347b7d96731bef6`.
- No passed-test count, xfail count, or warning count was supplied; none is inferred.
- **B4 verification gate satisfied.** The adapter-level Workspace-only refusal test, including preservation of all existing Workspace document rows and timestamps, is reported passing. This is the maintainer's local execution record; the repository still has no backend CI workflow.
- The B4 implementation entry's earlier pending-verification line records the state at authoring time. This dated addendum supersedes that status without rewriting the point-in-time record.
- B5 is now the next isolated subsection: the restore preflights and replacement writes must share a real database snapshot transaction. B6–B7 and C–G remain outside this work unit.
