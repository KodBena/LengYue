# Versioned, composable backup/restore — worklog

- **Status:** Active — implementation subunits merged; final delivery work remains
- **Date:** 2026-12-24
- **Branch:** `feat/626-versioned-backup-restore-pr`
- **Current feature revision:** `5815e56a58d5148adece6e93ba793a343bd82f94`
- **Delivery:** [PR #676](https://github.com/KodBena/LengYue/pull/676), `feat/626-versioned-backup-restore-pr` → `main` (base `cb0e115b63add2b56a3bc933eebe51db534d48e0`)
- **Issue:** [#626 — Versioned, composable backup/restore for persisted study state](https://github.com/KodBena/LengYue/issues/626)

## Resume here

**Current handoff (post-G/R1 and final graph verification, 2026-12-24):** G/R1 [PR #717](https://github.com/KodBena/LengYue/pull/717) merged normally at `56acb952c288788a9ff1fa4ab80aa0e5ff087c3b`; the current delivery branch head is `71e1e2a903ca511d9f532db22d5ba42018555a13`. Outer [PR #676](https://github.com/KodBena/LengYue/pull/676) remains open/draft against main. No history was rewritten.

**Completed concordance/subunit work:** D/T1–D/T7 are complete (D/T2 and D/T6 are satisfied by C6); E/V1 #705 and E/V2 #706 are merged, and E/V3 is satisfied by the existing backend workflow; F1 #707, F2 #709, F3 #710, F4 #711, F4 graph sync #719, F3–F5 integration #716, and G/R1 #717 are merged. There is no remaining open subunit PR in that sequence.

**Exact current feature-head verification (`71e1e2a9`):**
- [Backend tests 51555396943](https://github.com/KodBena/LengYue/actions/runs/51555396943): passed — SQLite **1,007 passed, 4 skipped, 1 xfailed, 4 warnings**; PostgreSQL migration/portability **3 passed**.
- [Strict mypy 51555397003](https://github.com/KodBena/LengYue/actions/runs/51555397003): passed.
- [Workspace contract 51555396901](https://github.com/KodBena/LengYue/actions/runs/51555396901): **50 passed**.
- [Frontend static CI 51555396894](https://github.com/KodBena/LengYue/actions/runs/51555396894): failed only the two known baseline tests, `BoardTab-close-guard.test.ts:204` and `engine/util.test.ts:348`; both fail at the same assertions on main in [baseline run 50906263548](https://github.com/KodBena/LengYue/actions/runs/50906263548). No frontend source change was made by this worklog update. Do not represent the frontend workflow as green.

**Final full-history documentation graph:** [run 51556264429](https://github.com/KodBena/LengYue/actions/runs/51556264429) checked out source `5815e56a58d5148adece6e93ba793a343bd82f94`, installed Graphviz/full history, and passed `node tools/doc-graph/generate.mjs --check`: **555 nodes, 2,669 edges (2,269 resolved, 400 dangling, zero ambiguous)**. The tracked projections already matched; no generated-file commit was needed. This closes the F2/D2 graph-freshness obligation at the current source head.

**Remaining concrete #676 concordance work:**
1. [#696 — Bound decoded working-set memory during backup export and restore](https://github.com/KodBena/LengYue/issues/696) remains open. D/T5's 100 MiB single-Analysis-payload bound does not bound the full decoded Python object graph, deep copies, or export-side row/model materialization. Required work includes measuring the supported memory envelope/peak RSS and introducing bounded streaming or budgeted staging.
2. [#698 — Enforce request-body byte budgets before FastAPI decoding](https://github.com/KodBena/LengYue/issues/698) remains open. The existing Analysis size check happens after FastAPI decoding; the required work is a typed ASGI receive-boundary budget before JSON/form/Pydantic decoding, covering the body-bearing routes with adversarial tests and deployment documentation.
3. The mandated `./autoharn led` work-ledger query has not been run. This execution environment has GitHub API/Actions access but no local repository worktree or executable; run it locally and append the actual output/provenance before final delivery review.

**Broader permanent GDC/outward-survey obligations (not additional unmerged subunits):** #675 still has seven pre-Alembic direct-engine migration scripts unexamined; #699 still requires the declared database dialect/version matrix. The #717 materializations under #720 (other repository/service collection predicates), #721 (other bulk-persistence failure diagnostics), and #722 (other SQL-capture tests) are complete in their named universe, but their issues remain open as permanent trackers for the wider explicitly unexamined surfaces. The same permanent/open lifecycle applies to #712–#715 and the existing #679, #680, #681, #682, #683, #684, and #713.

**Next steps:** complete #696 and #698 under their typed resource contracts, run and record `./autoharn led` in the local repository, then update #676's delivery description/review disposition. Keep #626 and #676 open/draft until those obligations and final review are discharged. Do not close GDC trackers when concrete instances merge.

**G/R1 implementation:** restore persistence is now batched by resource, with stable identity-keyed return maps:
- Cards: typed batch projection, one insert-many-values/RETURNING operation per dialect page, returned local IDs keyed by archived `public_id`.
- CardSource and CardTag: typed bulk row projections and batched insert operations.
- Tags: `backend/repositories/tag_repository.py` owns two distinct typed operations. Ordinary `get_or_create_tag_ids(AsyncSession, names)` reads existing names first, inserts only names absent from that read with conflict-safe `RETURNING`, and SELECTs only names not returned (possible concurrent winners). Restore uses `get_or_create_tag_ids_for_restore(RestoreTransactionSession, names)` under its fixed snapshot and lets the whole-restore transaction owner replay an incomplete snapshot. `CardRepository.attach_tags` reuses the ordinary resolver; it performs no tag-table write when all requested names already exist.
- Library games: typed batch insert with RETURNING, mapped by stable `client_game_id`; a failure-only diagnostic retains the archive identity on constraint failure.
- SQLite collection predicates: the shared `SQLiteInParameterPage[T]` contract caps each `IN` page at 900 bind values. Tag lookups, Cards-restore public-ID preflight, and Card tag-link lookups use this validated page type; CardTag attachment writes use executemany rather than one oversized VALUES list.
- Batch failure attribution: Cards and Library-game inserts use a typed diagnostic result (`IsolatedBatchIntegrityFailure[Identity]` or `UnisolatedBatchIntegrityFailure[Identity]`). Failure-only prefix probes run in rolled-back savepoints and isolate the first failing stable identity with logarithmic probe count.
- Existing Library-root links: one executemany UPDATE.
- Normalized positions: C6's existing owner is extended with `get_or_create_normalized_positions`; it accepts validated `CanonicalPosition` values and returns a content-hash-to-ID mapping through the same conflict-returning operation. Restore maps by hash, not RETURNING order. The single-position API delegates to this owner.

The restore transaction, preflight order, stable identity maps, source graph typing, tenant filters, display-counter owner, archive types, and CLI contract are unchanged. No new archive format or external behavior was introduced.

**G/R1 exact code-head verification (`fe4978a1bda13c318d15a028bc80922a73462aab`):**
- [backend-tests run 51550794456](https://github.com/KodBena/LengYue/actions/runs/51550794456): passed. SQLite behavioral suite **1,007 passed, 4 skipped, 1 xfailed, 4 warnings in 35.04s**. PostgreSQL 16 job: **3 passed**, including `test_repeatable_read_restore_replays_after_concurrent_tag_creation` and migration upgrade/downgrade.
- [backend-mypy run 51550794462](https://github.com/KodBena/LengYue/actions/runs/51550794462): passed; generated Workspace model freshness, allowlist integrity, and strict mypy passed.
- The exact code-head results above include all seven PR #717 review-comment remediations and their regression witnesses. This worklog append creates a docs-only head; the final PR head must rerun the existing workflows before the unit is treated as fully verified.

**Test oracle correction history:** the earlier string-based SQL query counter had false matches (the `card` prefix matched `card_source` / `card_tag`) and whitespace-sensitive misses (`FROM tag` rendered on a different line). Those were not repaired by widening or normalizing the string matcher. The current witnesses inspect compiled SQLAlchemy `Insert`, `Update`, and `Select` nodes by table identity, count actual DBAPI executions, and derive insert bounds from dialect pagination metadata. PostgreSQL concurrency synchronization likewise recognizes the typed `Insert` node. Existing global-tag behavior is tested semantically with a trigger that rejects an attempted write to an already-existing row. The former false-oracle failures remain preserved in Actions history.

**Remaining proof obligations / risks:** #717 is merged and its exact-head CI passed: [backend-tests 51551280497](https://github.com/KodBena/LengYue/actions/runs/51551280497) (SQLite 1,007 passed, 4 skipped, 1 xfailed, 4 warnings; PostgreSQL 3 passed) and [backend-mypy 51551280572](https://github.com/KodBena/LengYue/actions/runs/51551280572) (strict mypy and generated/allowlist gates passed). The 24-Card / 12-Library-game SQL fixture is a bounded query-count witness, not a hard wall-time, RSS, or repository-wide N+1 claim. **Immediate remaining #676 concordance work:** (1) final post-review full-history graph refresh/check (a pre-addendum run at source `d4df79df` passed [51554464663](https://github.com/KodBena/LengYue/actions/runs/51554464663), 555 nodes / 2,669 edges; the present addendum requires its own exact-head check); (2) execute the mandated `./autoharn led` work-ledger query in a local repository worktree and record its actual result. This session cannot execute that local command. Two additional concrete tasks remain explicitly within #676: [#696](https://github.com/KodBena/LengYue/issues/696) bounded decoded export/restore working-set memory, with RSS/working-set measurement and streaming or budgeted staging; and [#698](https://github.com/KodBena/LengYue/issues/698) a pre-FastAPI-decode ASGI byte budget for all body-bearing routes. D/T5's single-Analysis-payload bound does not close either task. Broader GDC outward-survey limits remain explicit: #675's seven pre-Alembic direct-engine scripts; #699's full supported dialect/version matrix; #720's other repository/service collection predicates; #721's other bulk-persistence diagnostic owners; and #722's other tests that inspect rendered SQL. These are permanent tracker scopes, not claims that the concrete #626 implementation remains unmerged.

**Next steps:** complete the exact-head graph check after this addendum; execute `./autoharn led` in the local project worktree and append its actual output/provenance; remediate #696 and #698; then update the #676 PR description and complete the final delivery review. #717 is already merged.

**Exact commands / paths:** from `backend/`, run `python -m pytest` and `mypy --strict --config-file mypy.ini domain scripts repositories`. G/R1 implementation files: `backend/repositories/backup_restore_cards.py`, `backup_restore_library.py`, `backup_restore_support.py`, `sqlite_parameter_pages.py`, `normalized_position_repository.py`, `tag_repository.py`, `card_repository.py`, and `backup_restore_transaction.py`; regression witnesses: `backend/tests/integration/repositories/test_backup_restore_repository.py`, `test_tag_repository.py`, `test_card_repository.py`, `test_tag_repository_postgres.py`, and `test_backup_restore_transaction.py`. Graph refresh: from repository root with full history and Graphviz, run `node tools/doc-graph/generate.mjs`, then `node tools/doc-graph/generate.mjs --check`.

**Execution boundary:** this session uses GitHub API and Actions runners; no local checkout, local worktree status, local pytest run, or `./autoharn led` execution is available. The repository has no doc-graph GitHub Actions workflow; its generator cannot be run without a local full-history worktree and Graphviz. No graph-refresh or work-ledger result is claimed here. All verification claims are tied to exact commit/run links above.

**V1 two-question reflection before implementation:** (a) Generalized gap: an end-to-end composition contract can remain unverified when only adapters, validators, and individual CLI helpers are tested. The existing archive types already make inclusion state explicit; the correct witness is a subprocess test of the public CLI that parses the typed manifest states and observes the resulting database, not another loosely typed test-only API. No new runtime defect class or GDC is inferred solely from missing coverage. (b) Operational lapse: existing test coverage stopped at repository adapters and unit-level selectors; it never invoked the public command against isolated source and target databases, leaving the full composition unobserved.

**V1 witness design:** one file-backed SQLite source/target pair exercises all four populated units. The source Cards table deliberately has a deleted intermediate row so retained database-local Card IDs contain a gap; the archive and restored target must preserve stable public UUID lineage without copying those integer IDs. A second scenario exercises subset restore: an included-but-empty Analysis unit must clear the selected target unit, whereas an Analysis unit excluded from a Workspace-only archive must remain untouched. Both scenarios invoke `scripts/backup_restore.py` as a subprocess with isolated `DATABASE_URI` values. The existing [backend-tests workflow](https://github.com/KodBena/LengYue/blob/8e78963b7dbf74f430aa8070d1d27b206ecc7e53/.github/workflows/backend-tests.yml) already runs the full SQLite behavioral suite and PostgreSQL migration upgrade/downgrade on backend PR changes; V1 will run through that existing gate. No CI result is claimed at this checkpoint.

**Execution constraint:** this session cannot establish a local GitHub clone because shell DNS cannot resolve `github.com`; edits are made through the GitHub API. Local pytest results are therefore unavailable here. The exact isolated PR head's GitHub Actions results are the required verification evidence.

**D/T7 closeout:** completed and merged through [PR #704](https://github.com/KodBena/LengYue/pull/704) at merge commit `587ec06fe99742d858d8a73a1bf9a354f7b726a6`; verified backend source head `9cd4b76f7f1e94fb146f92b58282ca840d7b8c2e`; strict-mypy run [51390956052](https://github.com/KodBena/LengYue/actions/runs/51390956052) and full SQLite backend plus PostgreSQL migration run [51390955921](https://github.com/KodBena/LengYue/actions/runs/51390955921) passed. The post-merge feature-branch worklog append is `8e78963b7dbf74f430aa8070d1d27b206ecc7e53`. Canonical GDC [#703](https://github.com/KodBena/LengYue/issues/703) remains open, linked to audit [#571](https://github.com/KodBena/LengYue/issues/571).

**D/T4 historical closeout:** completed and merged through [PR #690](https://github.com/KodBena/LengYue/pull/690) on 2026-12-23 (merge commit `5bccf03cb01b2012bd6cd861b5d5fd36b742aac6`). D/T4 is not an outstanding resume item; its detailed correction and final verification record is retained below under the D/T4 headings.

**Historical status note:** the PR #676 status paragraph immediately below is the original investigation snapshot and is preserved as written; its pending/open states are superseded by later dated records and the current handoff above. D/T3 was subsequently verified; D/T4, D/T5, and D/T7 merged through PRs #690, #694, and #704 respectively. E/V1 is now verified in PR #705. E/V3 is satisfied by the existing backend test workflow, which ran V1 on the exact code head. E/V2 and the remaining F/G items are still outstanding.

PR #676 implements issue #626's tenant-scoped, versioned backup/restore contract over Cards, Library, Workspace documents, and Analysis bundles. Delivery remains subsection-by-subsection against the PR review concordance. **Sections A, B1, B2, B3, B4, B5, B6, B7, and C1–C6 are maintainer-verified. C6/S6 is verified at correction commit `02a8d7017fab2dc71b941a052f879c7751af9190`; the focused and full backend test runs returned to the established baseline of 1 xfail and 4 warnings, with no new failures. D/T1 is maintainer-verified at `96b30714d349ba929a9a554d269652a1889512c2`; the focused selector test and full backend suite passed. Exact counts and warning details were not supplied. D/T2 and D/T6 are satisfied by the C6 implementation and verification. D/T3 is implemented on the PR branch and awaits focused/full backend verification; D/T4, D/T5, D/T7, and E–G remain open.

**C5 implementation commit:** `1bb0e10aae557533960ab3f66ebeafa1fea54f64` (`fix(backup): centralize workspace schema version parsing`), a fast-forward child of `7aa0f26fc4c95c977ecae0892583448a6eb52bb1`.

**C5/S5 contract:** `frontend/src/store/migrations.ts` remains the sole owner of `CURRENT_SCHEMA_VERSION`. `backend/domain/workspace_schema_version.py` owns its accepted declaration grammar, the positive `WorkspaceSchemaVersion` value and source path. The Python archive reader calls that parser directly; the Docker wrapper calls `backend/scripts/read_workspace_schema_version.py`, which delegates to the same parser. The archive manifest uses a strict positive-integer constrained form of the same semantic type. Permanent GDC: [#681](https://github.com/KodBena/LengYue/issues/681). The wrapper no longer carries a `sed` grammar. The Docker and backup/restore guides explicitly document the host `python3` standard-library prerequisite.

**C5 verification:** the maintainer subsequently reports that the tests returned to the established backend baseline of **1 xfail and 4 warnings**. The exact commands, test counts, and warning details were not supplied in that report; no further claims are inferred. This supersedes the earlier pending-verification entry below. No baseline was suppressed or modified.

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


### 2026-12-22 — Section B5: restore preflights and writes share one database snapshot

- **Scope:** B5 only. This work also reuses B3's already-verified snapshot mechanism through one database-level policy owner. B2's typed Library-root plans and B4's Workspace missing-Card guard remain behaviorally unchanged but now run within the restore snapshot. B6, B7, and C–G remain separate.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general failure class is a destructive operation authorized by target-state checks from a different database state than the one in which it writes. A database-backed restore preflight is not merely an ordinary `AsyncSession` operation: it must carry the capability of a transaction whose isolation was established before its first read and which remains active through replacement. `RestoreTransactionSession` is minted only by `restore_transaction()`; target-bound preflight helpers and all restore mutation adapters now require that branded type. The common `database_snapshot_transaction()` owns the physical transaction/isolation protocol and fails closed for unsupported dialects.
  2. **(b) Operational lapse:** `restore_archive()` used `session.begin()` and treated that SQLAlchemy logical transaction as sufficient. Under SQLite's legacy sqlite3 transaction mode, SELECT does not itself issue a physical BEGIN; preflight reads therefore had no stable read snapshot. PostgreSQL's default READ COMMITTED also does not promise one snapshot across statements. The previous restore tests exercised adapters without an independent writer between a database preflight and its replacement write.
- **Implementation:** moved the dialect policy to `core.database.database_snapshot_transaction()`: it owns `session.begin()`, issues explicit `BEGIN` for SQLite before the first read, selects PostgreSQL `REPEATABLE READ` before the first statement, and refuses unknown dialects. B3's `export_read_snapshot()` now delegates to this shared owner while retaining its export-only `ExportSnapshotSession` capability. The restore repository introduces `RestoreTransactionSession` and `restore_transaction()`; database-backed preflight helpers and mutation adapters require the branded session. `restore_archive()` enters this boundary before resolving the target tenant/schema and keeps it through all selected-unit preflights and replacements. Archive-file verification and code/schema checks independent of target DB state remain before the DB transaction.
- **Regression:** added file-backed SQLite test `test_restore_snapshot_rejects_cross_tenant_dependant_created_after_preflight` with independent reader/writer engines. The writer adds a cross-tenant child-to-target-Card source edge and commits after the restore's tenant-bound preflight. The restore's old SQLite snapshot cannot be promoted to a writer; the expected `OperationalError` aborts the transaction. A fresh observer verifies the original target Card remains, the replacement Card was not inserted, and the other tenant's child still references the original Card. This witnesses that a stale preflight cannot authorize a destructive `ON DELETE SET NULL` transition against another tenant's child.
- **Interaction and outward survey:** the only production restore orchestrator is `restore_archive()`; it now owns the snapshot from before the first target query through all selected unit writers. All database-backed functions in `backup_restore_repository.py` require `RestoreTransactionSession`, including both Library-root preflight paths, cross-tenant dependant inspection, Card/Library/Workspace/Analysis replacement, and their read/write helpers. Pure archive validators and the Cards+Library archive-only plan builder remain outside the transaction because they do not read target DB state. The exporter still enters the same shared transaction through `export_read_snapshot()`; no application-wide SQLite begin hook or Alembic policy changed. PostgreSQL's REPEATABLE READ branch is encoded but was not executable in this local authoring environment. No second current-code witness was established, so no additional GDC was created; #626 remains the concrete B5 work item.
- **Documentation:** `docs/backup-restore.md` now states that target DB preflights and replacement writes use one stable snapshot, explains SQLite/ PostgreSQL policy, and describes rollback/retry on a conflicting SQLite writer.
- **Append-only implementation history:** `76a83cf12b3fab46b4bf88b8aaea73bd9eb57944` adds the shared database snapshot transaction; `f8ab8a825118023d816bdaa6a9c05c43c60d699f` routes B3 export through it; `0df03d25aee37fe41aebdca7820789ae135d283a` adds the restore capability and adapter signatures; `6022bbf4071b71a76c7a53fb98265623e0a386cf` wires the CLI; `c8bb7a016cbdd075a55a7d835c9104fe09dcf7a2` adds the independent-writer regression and updates adapter tests; `b732e2f8e15a1cab5db22183db3fc8124221a1d7`, `a9044d4accdea59313938ba0dbe02b8b20d2b6ea`, `2282e04eb3268f10a37a4c7abc6dcbb760738b46`, and `2c6e45af984eaac08fca10ff7bc8e14a4389e9ad` are import/style/documentation follow-ups. All are normal fast-forward commits; no existing commit was amended, squashed, force-pushed, or rewritten.
- **Verification remains pending:** no tests/typecheck were run in this authoring environment, and the repository has no backend CI workflow. From `backend/`, run:
  ```bash
  pytest tests/integration/repositories/test_backup_restore_repository.py tests/integration/repositories/test_backup_export_repository.py tests/integration/test_database_connection_policy.py -q
  pytest
  ```
  Report results against the current PR head. B5 is not discharged until the focused command and full backend suite pass.


### 2026-12-22 — B5 maintainer verification

- The maintainer reports that the focused restore/export snapshot and SQLite connection-policy integration command passed against PR head `a64940abec344089fb94b5cc56fde6044bdf5cee`.
- The full backend suite also passed against that head and returned to the established baseline: **1 xfail and 4 warnings**, with no new failures. The xfail is expected and the four warnings are the already-classified baseline; no warning cleanup was folded into B5.
- **B5 verification gate satisfied.** The independent-writer restore regression and the B3 export snapshot regressions are reported passing. The repository has no backend CI workflow; this is the maintainer's local execution record.
- The B5 implementation entry's earlier pending-verification line records the state at authoring time. This dated addendum supersedes that status without rewriting the point-in-time record.
- B6 is now the next isolated subsection: make the single CardId-bearing Workspace document invariant explicit at the SyncService owner and add a check that rejects new frontend document keys until their CardId ownership is classified. B7 and C–G remain outside this work unit.


### 2026-12-22 — Section B6: one CardId-bearing Workspace document owner

- **Scope:** B6 only. B5's verified restore snapshot boundary, B4's full-Workspace replacement of arbitrary tenant document rows, and the archive's existing stable-UUID translation are unchanged. B7 and C–G remain separate.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is a persisted payload whose identifier-bearing shape is transformed by one recovery boundary while its transport address remains freely variable. A `string` document-key parameter made the same GlobalStore/Numbered-CardId payload portable to arbitrary backend document keys, even though only the active Workspace document participates in CardId-to-public-UUID translation. `SyncService` now has no document-key parameter or mutable key field; its single module-private `CARD_ID_BEARING_WORKSPACE_DOCUMENT_KEY` is the only destination for that full GlobalStore payload. The constructor signature is now `SyncService(auth)`, so a caller cannot substitute another document key.
  2. **(b) Operational lapse:** the service accepted `docKey: string` despite owning the full GlobalStore shape and the only CardId-bearing frontend document flow. The backend documents API is intentionally generic, but there was no frontend invariant at the SyncService owner and no source-level test that would reject a second frontend `/documents` path.
- **Implementation:** moved the active Workspace key into a private constant in `frontend/src/services/sync-service.ts`; removed the `docKey` field and the constructor's string parameter; both hydration GET and persistence PUT use that constant. The sole production bootstrap and all test constructions now instantiate `new SyncService(auth)`.
- **Structural regression:** added Tier-1 `frontend/tests/unit/services/workspace-document-key-ownership.test.ts`. It scans every frontend `.ts` and `.vue` source file, excluding only the generated `src/types/backend.ts` declaration of the generic OpenAPI route, strips comments, and requires exactly two live `/documents` path prefixes, both in `services/sync-service.ts`. The two references are the GET and PUT; any second frontend document path or owner fails the guard. The non-trivial source-count assertion prevents a zero-file / vacuous scan.
- **Quantification universe and disconfirmations:** the production constructor is instantiated only by `useAppBootstrap`; the remaining call sites are the five SyncService integration-test files updated here. The service owns exactly the GET and PUT paths. The source guard covers all application TS/Vue files rather than a hand-maintained caller list. The generated OpenAPI declaration is excluded because it describes the backend's generic `/documents/{key}` contract, not a live frontend request. The backend route remains generic and continues to accept arbitrary keys; B4's arbitrary document rows and B4 test remain valid because only the active GlobalStore document carries the CardId references that this archive protocol rewrites. The `frontend/scripts/perf-heap.mjs` route blocker is a test harness guard, not a second persisted document owner. No current second frontend persistence path was found; no additional GDC was created.
- **Interaction:** B2's source-link identity plans, B3's export snapshot, B4's Workspace adapter guard, and B5's restore snapshot all continue to operate on the same active Workspace document key. Other tenant-owned documents remain copied as opaque Workspace documents; this change does not restrict or delete them. The work does not attempt to settle C's cross-language key-constant SSOT item; it states and enforces the frontend SyncService ownership invariant only.
- **Append-only implementation history:** `f47494fc856c73320d2c76caf32f54d5ee80a493` removes the injectable key and installs the owned key; `6f90aadafbd383d558053fe508b48cbec58d76d2`, `b3585b849d356d9eeb353e9f3bc29c2eebddad4b`, `b0c1bbd49df11518951f2899a753ef2cc3e337b2`, `549df0ffb49d680fe2645b35d47803669100de4e`, `ade13b8ae4eecfea00da908dc552d0db752b505f`, and `8c691d90b918995f6a7ba82fde2b3bd711825eb0` update the bootstrap and all existing test construction sites; `a486dcb0d7c9e881aa171cac5e0c0c2f0883ffd5`, `e06d7fa5510b597bd0aa3accd9668735c151d694`, `a0fd7f4302f488c6f5fbaeb431be811657d4bdfe`, `588dd0e19926c031bb713ec966cd182fb76d1cc0`, `711b8df01f2af4e32cd1b02f47b053a8222ddc07`, and `ad4e6c2c0e8549a4f16a736052530eb1d8e79caf` add and refine the source-level tripwire and formatting. These are normal fast-forward commits; no existing commit was amended, squashed, force-pushed, or rewritten.
- **Verification remains pending:** no frontend test, typecheck, lint, or build was run in this authoring environment. From `frontend/`, run:
  ```bash
  npm run test:run -- tests/unit/services/workspace-document-key-ownership.test.ts
  npm run build
  ```
  The PR's `frontend-static-ci` workflow also runs the full configured Vitest suite, `vue-tsc -b`, ESLint, and production build. B6 is not discharged until the focused regression and build pass and the frontend workflow is green.


### 2026-12-22 — B6 maintainer verification and frontend CI baseline classification

- The maintainer reports that the focused `npm run test:run -- tests/unit/services/workspace-document-key-ownership.test.ts` passed, `npm run build` passed (including `vue-tsc -b`), and `npx eslint .` passed, all from `frontend/`.
- GitHub Actions run [#578](https://github.com/KodBena/LengYue/actions/runs/50997101056) for PR head `304040851bff7b053c5ebed8ab06c89edd239c85` ran the four pre-suite regression steps successfully, then failed in the full configured Vitest suite on exactly two tests: `tests/integration/BoardTab-close-guard.test.ts` (hover lease event not observed on unmount) and `tests/unit/engine/util.test.ts` (fresh-board factory now authors `KM` and `RU`, while the test expects them absent).
- The same two tests fail in the `main` branch's own `frontend-static-ci` run [#577](https://github.com/KodBena/LengYue/actions/runs/50906263548), predating this PR verification. The PR workflow was not green; its typecheck, lint, and production-build steps were skipped after Vitest failed. The maintainer separately ran the build and ESLint successfully. These two unrelated baseline failures are recorded, not changed or suppressed here.
- **B6 verification gate satisfied.** The focused structural guard, typecheck/build, and lint passed. The full-suite failures are pre-existing main-branch failures and are not B6 regressions. The CI status remains red until the independent baseline failures are addressed on their owning workstream.
- This addendum supersedes B6's earlier pending-verification status without rewriting the point-in-time implementation record. No unrelated BoardTab or board-factory behavior was changed.
- **Next:** B7 — retain fail-closed handling for stale Card references while making the error actionable with a repair path. C–G remain separate.


### 2026-12-22 — Section B7: actionable stale Workspace Card reference refusal

- **Scope:** B7 only. The exporter continues to refuse a Workspace numeric CardId that cannot be resolved to a Card belonging to the exporting tenant. No dangling reference is omitted, coerced, guessed, or rebound to another Card. C–G remain separate.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is a data-integrity refusal whose error channel does not carry the facts needed for an operator to diagnose and repair the rejected state. The new `StaleWorkspaceCardReferenceError(ValueError)` is the specific typed outcome for a positive numeric Workspace CardId absent from the current tenant's Card identity map. Its typed attributes are `card_id: int` and `location: str`; the constructor contract requires both, and the archive mapper raises this type only after validating the positive integer. Callers can distinguish stale identity from malformed CardId shape without parsing prose.
  2. **(b) Operational lapse:** `archive_workspace_card_ids()` previously raised only `ValueError("... has no card identity")`. The guard correctly stopped backup, but neither the error nor its test explained which persisted reference was stale or how to make a safe repair. The original assertion only pinned the generic phrase.
- **Implementation:** the typed error reports the numeric CardId and exact path in the active `user_workspace_01` document. It identifies all numeric reference owners (`boards[*].sourceCardId`, `session.reviews[*].queue`, `grindReviewedCardIds`, and `grindPendingCardIds`). It instructs the operator to remove an obsolete reference, or restore/create the intended Card in this tenant and update the reference to that Card's actual ID, then save Workspace and retry. It explicitly warns against substituting an unrelated database-local ID. While Workspace is being repaired, it gives the explicit partial-backup command `python scripts/backup_restore.py export --unit cards --unit library --unit analysis`, clearly stating that Workspace is excluded.
- **Outward survey and interaction:** `export_workspace()` is the production adapter calling `archive_workspace_card_ids()` for the active document; the helper covers both board source references and review-session queues/grind lists. It is called before the completed archive is written/renamed, so the typed exception preserves fail-closed export behavior. The error does not weaken restore validation, tenant scoping, stable UUID conversion, or B6's single-owner document invariant. No additional persistence writer or second remediation owner was introduced.
- **Regression:** replaced the generic unmapped-ID assertion with `test_workspace_archive_refuses_stale_card_ids_with_repair_guidance`. It asserts the concrete exception type, `card_id`, exact source path, active document key, both repair branches, known reference owners, the incomplete-backup refusal, and the explicit non-Workspace export command.
- **Append-only implementation history:** `0b09de3c91025ee24ca504409eb71af486846b0f` introduces the typed exception and raises it at the missing-identity boundary; `efc1eac3dd0429d34f9b87cbbd4138e72e2b5f99` adds the diagnostic assertions; `41d7c0bfc0e2b19361f15d498b7fcf86f7238941` annotates the exception fields and documents the typed raise contract; `8b2cc2db09d545358d35d5d6feb7a0344b03c6b7` identifies the active Workspace key in the instructions; `5f2488a5339bd484199c14c2ffa0ee118aa05e98` asserts the key in the regression. Each commit is a normal descendant; no history was rewritten.
- **Verification pending:** tests were not run in this authoring environment. From `backend/`, run:
  ```bash
  pytest tests/unit/domain/test_backup_archive.py -q
  pytest
  ```
  B7 remains pending until the focused domain test and full backend suite pass against this implementation head.


### 2026-12-22 — B7 maintainer verification

- The maintainer reports that `pytest tests/unit/domain/test_backup_archive.py -q` passed and the full backend `pytest` suite returned to the established baseline: **1 xfail and 4 warnings**, with no new failures, against the B7 implementation at head `06a79756920311dc3a64b4bc632dd8659c376f63`.
- **B7 verification gate satisfied.** The stale-reference refusal remains fail-closed; the focused regression confirms the typed error carries the missing CardId, exact Workspace path, active document key, repair branches, and partial-export command. The four warnings and one xfail are the previously established baseline; no warning suppression or unrelated cleanup was folded into B7.
- The implementation entry's pending-verification text records the state at authoring time. This dated addendum supersedes it without rewriting the point-in-time record.
- **Next:** C1 — active Workspace document-key ownership across the frontend/backend language boundary. C2–G remain separate.


### 2026-12-22 — Section C1: one cross-language active Workspace document-key authority

- **Scope:** C1/S1 only. C2–C6 and D–G remain open. The generic backend `/documents/{key}` API remains generic; this work does not narrow it or alter preservation of non-active tenant documents.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is one cross-language identity invariant represented by independently authored values. The backend now decodes a frozen, extra-forbid `WorkspaceDocumentContract` with a strict one-segment key; the repository adapter returns the value as `WorkspaceDocumentKey` (`NewType`). The frontend's literal type is generated from the same JSON authority and its checked-in output is compared byte-for-byte by the generator's `--check` mode. Backup archive mapping receives the branded key explicitly as diagnostic context rather than reading a resource itself.
  2. **(b) Operational lapse:** the archive domain module exported its own active-key binding while SyncService independently authored another. Export, restore, hydration, and persistence depended on manual alignment; there was no cross-language contract home or generated-parity check. B6's existing frontend request-path tripwire enforced a single frontend request owner but did not prove equality with backend identity.
- **Correction:** `backend/resources_data/workspace-document-contract.json` is the canonical resource. `domain/workspace_document_contract.py` contains only the pure contract and decoder; `repositories/workspace_document_contract_repository.py` owns resource I/O, validation at load, and process-local caching. `backup_export_repository.py`, `backup_restore_repository.py`, and `scripts/backup_restore.py` consume the repository accessor. `backup_archive.py` no longer exports an active-key literal; its mapper requires a `WorkspaceDocumentKey` argument and the stale-reference exception carries that value without introducing filesystem I/O into the domain module. SyncService imports the generated TypeScript constant for both GET and PUT. The frontend generator and npm scripts are documented in the shipped-resource README; `frontend-static-ci` runs the parity check and triggers when the JSON or either contract-layer module changes.
- **Outward survey and quantified surfaces:** confirmed current consumers are SyncService's two document requests; export's active-document selection and CardId archival; restore repository's target document read/write and restore reference validation; the CLI's active-document selection, cross-record validation, and schema-version mismatch check; and B7's stale-reference diagnostic. The backend unit and restore-adapter integration fixtures now use the repository accessor too. Disconfirmed: the backend route must remain generic for other document keys; non-active tenant documents remain opaque and preserved; the existing B6 source-level test still constrains current frontend document requests to the two SyncService sites. The backend image ships `resources_data`; the frontend Docker build has an isolated context, so its generated module is committed and parity-checked in CI rather than attempting to read the backend tree inside that image build. Unexamined: third-party clients and deployment scripts outside this repository, and cross-language identity facts other than this active Workspace key. Existing issue [#677](https://github.com/KodBena/LengYue/issues/677) remains open for the broader export-whitelist/lint rule; C1 does not claim that general mechanism is implemented.
- **Closure statement (implementation; verification pending):**
  - **Invariant:** every current in-repository active Workspace selection and persistence/restore path derives the key from the one decoded JSON contract; the frontend's shipped value is generated from that same source.
  - **Quantification universe:** the current repository's frontend SyncService GET/PUT, backend backup export and restore adapters, backup/restore CLI, stale-reference diagnostic, and fixtures that identify the active Workspace document. The generic documents API and non-active document lifecycle are intentionally outside this identity-specific restriction.
  - **Denomination check:** the value is an opaque exact document key used as one URL path segment and as `documents.key`; comparisons remain exact (no case folding or normalization). The decoder accepts only `[a-z0-9][a-z0-9_-]*`.
- **Regression witnesses added/updated:** `backend/tests/unit/domain/test_workspace_document_contract.py` covers closed decoding; `backend/tests/unit/repositories/test_workspace_document_contract_repository.py` covers the shipped resource boundary; `backend/tests/unit/domain/test_backup_archive.py` covers typed diagnostic context; `backend/tests/integration/repositories/test_backup_restore_repository.py` covers the active-key restore adapter. The existing frontend ownership test remains in place; `npm run contract:workspace-document:check` is now a workflow step.
- **Append-only implementation history:** `ddae9abe9051b5c35c9490b6fdddfccdd4aed6f4` establishes the canonical resource and generated frontend binding; `2396016f532ce90f65d88bb26558a3361fb68596` separates the pure domain contract from the filesystem-reading repository adapter and activates the CI parity check; `25be21b79e5ac5e096451063d3dd99d6552ab0a3` routes the remaining restore-repository consumers through the adapter. Each is an ordinary descendant of the prior branch head; no commit was amended, squashed, force-pushed, or rewritten.
- **Verification remains pending:** no tests, typecheck, lint, or production build were executed by the authoring process. From `backend/`, run:
  ```bash
  pytest tests/unit/domain/test_workspace_document_contract.py tests/unit/repositories/test_workspace_document_contract_repository.py tests/unit/domain/test_backup_archive.py tests/integration/repositories/test_backup_restore_repository.py -q
  pytest
  ```
  From `frontend/`, run:
  ```bash
  npm run contract:workspace-document:check
  npm run test:run -- tests/unit/services/workspace-document-key-ownership.test.ts
  npm run build
  npx eslint .
  ```
  C1 is not maintainer-verified until the focused backend set, full backend suite, frontend parity check, focused frontend ownership test, build, and lint results are reported against the current PR head.


### 2026-12-22 — C1 maintainer verification

- The maintainer reports: **tests pass** against C1. No test counts or exact local command transcript were supplied; the report is recorded at that level and does not imply an unreported lint/build result.
- The latest PR-head frontend workflow run [#51003994844](https://github.com/KodBena/LengYue/actions/runs/51003994844) independently confirms that the generated Workspace-contract parity check passes, as do the VM Threads, VM Forks, request-counter signal, and Intlify VM teardown regression steps.
- The full configured Vitest suite still fails on the same two previously classified main-branch baseline failures: tests/integration/BoardTab-close-guard.test.ts (hover-lease release on unmount; assertion at line 204) and tests/unit/engine/util.test.ts (the test expects fresh-board metadata to omit komi and RU; assertion at line 348). This run reports **4,275 passed, 2 failed, 8 skipped** (4,285 total). The typecheck, lint, and production-build steps were skipped by Actions after the suite failure. These failures are not C1 regressions and were not altered.
- **C1 maintainer verification: local tests reported passing; CI parity gate passed.** The full frontend CI workflow is not green because of the two unrelated baseline tests above. No claim is made that CI typecheck/lint/build ran on this head.
- This addendum supersedes C1's pending-verification status only for the reported local tests and parity check; it does not change the red full-suite CI status.
- C2 is the next isolated subsection.


### 2026-12-22 — Section C2: one typed path table and one Workspace CardId visitor

- **Scope:** C2/S2 only. C3–C6 and D–G remain open. The active Workspace document-key contract from C1 is extended with the CardId path table; no non-active tenant document is traversed or transformed.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is nested structural knowledge independently re-authored by multiple transformations. Each consumer held its own idea of which persisted leaves contained a tenant-local CardId, allowing transformations to disagree and schema evolution to leave stale identities behind. The contract is now one typed `WorkspaceCardIdPathTable` in the canonical cross-language Workspace resource, parsed once into typed path steps and consumed by a single visitor. A recursive TypeScript type computation over `ReturnType<typeof buildPersistencePayload>` asserts exact equality with the generated path tuple at compile time. Every one of the five transformations requires the validated `WorkspaceDocumentContract` as an explicit input.
  2. **(b) Operational lapse:** five functions in `domain/backup_archive.py` independently walked the same `boards` and `session.reviews` structures. No one path authority or TypeScript-to-backend parity gate existed; the implementation review relied on duplicated traversal code remaining synchronized.
- **Additional concrete omission found during outward survey:** `ReviewSessionData.loadFailure.cardId` is part of the persisted `GlobalStore` payload. `ReviewCardLoadFailure` carries a numeric `CardId`, and `useReviewSession` writes it when a card transition fails. None of the previous five walkers visited it. Thus the duplication was not merely maintenance cost: an otherwise correctly rewritten archive could retain a source-tenant integer inside `loadFailure.cardId`, potentially resolving to an unrelated target-tenant card. The new path set includes it in all scan/archive/remap/restore operations.
- **Canonical path table:**
  - `boards![]!.sourceCardId?`
  - `session!.reviews!.*?.queue![]!`
  - `session!.reviews!.*?.grindReviewedCardIds![]!`
  - `session!.reviews!.*?.grindPendingCardIds![]!`
  - `session!.reviews!.*?.loadFailure~.cardId!`
  Marker semantics are explicit: `?` optional non-null property; `~` required nullable property; `!` required non-null property; markers following `[]` constrain array elements; `*?` denotes present entries in the partial per-board map. A present null map entry remains invalid. Array elements that are optional/undefined are refused because that state has no faithful representation in the persisted JSON array.
- **Correction:** the path table lives beside the active key in `backend/resources_data/workspace-document-contract.json`. `domain/workspace_document_contract.py` owns the path grammar, its typed AST step variants, and validation; the repository adapter remains the only resource-I/O owner. `domain/workspace_card_ids.py` has the sole visitor and the five thin actions: numeric-reference scan, stable-UUID archival, numeric-ID remap, archived stable-reference scan, and target-ID restore. Each transformation uses the same parsed path table; the archive model module no longer contains any CardId traversal or stale-reference error implementation. Export, restore, and CLI adapters pass the same decoded contract into the relevant operation.
- **Frontend parity gate:** `frontend/src/generated/workspace-document-contract.ts` exports the generated literal path tuple. `frontend/src/types/workspace-card-id-path-parity.ts` recursively derives paths from the actual persistence payload return type and asserts exact set equality. A new typed CardId leaf therefore cannot be added to the persisted payload without the compile-time check requiring a corresponding contract path. The generator validates the resource envelope and emits the same literal table; the backend contract owns the path grammar, avoiding a second frontend copy of that parser.
- **Outward survey and quantified surfaces:** the previous five function definitions were removed from `domain/backup_archive.py`; their names now have exactly one definition each in `domain/workspace_card_ids.py`. Production callers are the Workspace export adapter; Cards restore's current-Workspace preflight and post-replacement remap; Workspace restore's archive-reference validation and target-ID translation; and the CLI's loaded-unit metadata validation. The generic `/documents/{key}` API and non-active tenant documents remain opaque and unchanged. The TypeScript parity source quantifies over the complete value returned by `buildPersistencePayload()`, not a hand-maintained subset of `BoardState` or `ReviewSessionData`. The current declared population is the five paths above. The only active-Workspace numeric references identified in the persisted types are the board source reference, three review-session arrays, and the nested load-failure reference. Non-CardId identifiers such as `CardPublicId` remain outside this numeric-ID rewrite.
- **Regression witnesses added/updated:** new `backend/tests/unit/domain/test_workspace_card_ids.py` drives all five operations over the same fixture and proves the `loadFailure.cardId` int→UUID→target-int round trip; it distinguishes optional from nullable properties, refuses missing required review fields and null per-board entries, refuses boolean/malformed IDs, exercises missing identity refusal, and retains B7's repair guidance and partial-export command assertions. `test_workspace_document_contract.py` covers malformed syntax, duplicate paths, and unsupported optional array elements; the repository test pins the exact five canonical paths. The old helper-specific tests were moved out of `test_backup_archive.py` into the new path-walker test module.
- **CI enforcement:** the frontend workflow now triggers on `backend/domain/workspace_card_ids.py`. Its generated-file parity check remains first, and `vue-tsc -b` now runs immediately after that check, before the full Vitest suite. This ordering is deliberate: the known unrelated baseline Vitest failures previously skipped all later steps, including typecheck, which would otherwise leave the new compile-time path parity gate unexecuted.
- **Append-only implementation history:** `eb03e9d5fd1c6b866b522ea321c2b9f551e9e214` introduces the path table, shared visitor, transformations, and TypeScript parity assertion; `d002949d5e3061ab70821cb532c5012600dd50b4` restores the full B7 diagnostic assertions and adds parser/array-path tests; `675f28b77afa53a5cbfbef2344bb1c421f9a2abf` centralizes the typed path-step parser, refuses non-JSON-representable optional array elements, and moves typecheck ahead of the full suite. Each is an ordinary descendant commit; no existing commit was amended, squashed, force-pushed, or rewritten.
- **Verification remains pending:** no backend or frontend tests/typecheck/lint/build were executed by the authoring process. From `backend/`, run:
  ```bash
  pytest tests/unit/domain/test_workspace_card_ids.py tests/unit/domain/test_workspace_document_contract.py tests/unit/repositories/test_workspace_document_contract_repository.py tests/unit/domain/test_backup_archive.py tests/integration/repositories/test_backup_export_repository.py tests/integration/repositories/test_backup_restore_repository.py -q
  pytest
  ```
  From `frontend/`, run:
  ```bash
  npm run contract:workspace-document:check
  npx vue-tsc -b
  npm run test:run -- tests/unit/services/workspace-document-key-ownership.test.ts
  npx eslint .
  npm run build
  ```
  C2 is not maintainer-verified until the focused backend set, full backend suite, generated-contract check, TypeScript path-parity typecheck, focused frontend ownership test, lint, and build are reported against the current PR head.


### 2026-12-22 — C2 generated-artifact parity correction

- The first C2-triggered frontend workflow run, [#51009672473](https://github.com/KodBena/LengYue/actions/runs/51009672473), failed at `Verify generated Workspace document contract` before the new `vue-tsc` path-parity check could execute.
- **Defect class:** a committed generated artifact was not byte-for-byte the output of its declared generator. **Type/contract:** the generated file is a derived artifact whose content must be exactly the generator's output, not merely semantically equivalent TypeScript. **Operational lapse:** the generated path tuple had been authored with a trailing comma instead of being regenerated and checked before commit.
- **Correction:** replaced the generated TypeScript with the exact `JSON.stringify` output produced by `generate-workspace-document-contract.mjs`; no source contract values or generator semantics changed. The repository artifact was independently compared against the generator's constructed output and is now byte-identical.
- **Append-only commit:** `71ca43c5e4027df4a6bd997e1b0ba1aff6731817` corrects only the generated artifact. No previous commit was amended or rewritten.
- **Re-verification:** frontend workflow run [#51009885775](https://github.com/KodBena/LengYue/actions/runs/51009885775) was queued against the corrected head at this append. Its result is pending; C2 remains unverified.


### 2026-12-22 — C2 compile-time parity recursion correction

- After the generated artifact was corrected, frontend workflow run [#51009885775](https://github.com/KodBena/LengYue/actions/runs/51009885775) passed `Verify generated Workspace document contract` and failed at the newly moved `Typecheck (includes Workspace CardId path parity)` with `src/types/workspace-card-id-path-parity.ts(57,26): error TS2589: Type instantiation is excessively deep and possibly infinite.` This proved the compile-time check was actually exercising the persisted store's recursive type graph; it did not yet prove parity.
- **Defect class:** a recursive type-level structural traversal without a cycle boundary expands cyclic object types indefinitely. **Type/contract:** path derivation must track the object types already visited on the current branch; a genuinely repeated recursive type terminates that branch. To preserve the fail-closed property, a repeated type with a direct `CardId` member emits an impossible sentinel path, which cannot equal the declared path table and therefore requires explicit contract treatment rather than silently accepting it. **Operational lapse:** the initial type-level walker recursively expanded every object property without detecting repeated object types.
- **Correction:** `frontend/src/types/workspace-card-id-path-parity.ts` now carries a path-local `Seen` tuple and compares exact type identity before descending into an object again. Sibling branches retain independent histories. Recursive nodes with a direct CardId member produce an unmatched sentinel rather than being silently pruned.
- **Append-only commit:** `5fe2ddbe344221a490d5af39ccd9703b79fb3a04` contains the recursive-type guard. It descends from the prior branch head; no history was rewritten.
- **Verification remains pending:** no compiler result is yet available for `5fe2ddbe344221a490d5af39ccd9703b79fb3a04`. The path-parity typecheck must pass on that exact head before C2 can be treated as implementation-verified; the backend and full frontend test/lint/build gates remain pending as recorded above.


### 2026-12-22 — C2 frontend CI: generated and type parity gates pass

- Frontend workflow run [#51010388268](https://github.com/KodBena/LengYue/actions/runs/51010388268), associated with the C2 implementation branch after the recursion correction, confirms:
  - generated Workspace contract parity: **passed**;
  - `vue-tsc -b`, including `WorkspaceCardIdPathParity`: **passed**;
  - VM Threads and VM Forks regressions: **passed**;
  - request-counter signal contract: **passed**;
  - Intlify VM teardown witness: **passed**.
- The full configured Vitest suite still fails on the same two previously classified main-branch baseline tests: `tests/integration/BoardTab-close-guard.test.ts` at line 204 (hover-lease release on unmount) and `tests/unit/engine/util.test.ts` at line 348 (fresh-board metadata expectation for `komi` and `RU`). This run reports **4,276 passed, 2 failed, 8 skipped** (4,286 total). Lint and production build were skipped after the full-suite failure. No unrelated test or implementation was changed.
- **C2 compile-time parity gate: verified in CI. C2 overall: not maintainer-verified.** The compile-time check now proves the five declared paths exactly match CardId leaves in `ReturnType<typeof buildPersistencePayload>`, but the complete frontend workflow remains red on the two known baseline tests, and backend/local focused tests plus lint/build still require maintainer verification.
- This addendum records CI evidence only; it does not discharge C2's focused/full backend or local frontend verification gate.


### 2026-12-22 — C2 compile-time parity gate verified in CI

- Frontend workflow run [#51010388268](https://github.com/KodBena/LengYue/actions/runs/51010388268), executing the code from C2 recursive-type guard commit `5fe2ddbe344221a490d5af39ccd9703b79fb3a04`, passed the generated Workspace-contract parity check and `vue-tsc -b`. This includes the new exact equality assertion between `ReturnType<typeof buildPersistencePayload>` CardId paths and the canonical generated path tuple; the path-local recursive-type guard also passed compiler instantiation.
- The VM Threads, VM Forks, request-counter signal, and Intlify VM teardown steps all passed.
- The full configured Vitest suite failed on the same two known baseline tests: `tests/integration/BoardTab-close-guard.test.ts` at line 204 and `tests/unit/engine/util.test.ts` at line 348. Run output: **4,276 passed, 2 failed, 8 skipped**. Lint and production build were skipped after the full-suite failure.
- **C2 compile-time parity gate: verified in CI. C2 overall: still pending maintainer verification.** The compile-time schema/path contract is now enforced and has passed. The full frontend CI workflow remains red on the two unrelated baseline tests, and C2's focused/full backend tests plus local lint/build have not yet been reported.
- This addendum supersedes the earlier "typecheck verification pending" status only for the CI typecheck/path-parity gate; the remaining C2 gates stay open.

### 2026-12-22 — C2 maintainer verification complete

- The maintainer reports that all C2-focused and full test commands passed against the implementation at PR head `bf27fca62e8c939bc7aef322847a9187cec38e57`.
- The previously established frontend and backend baseline conditions remain unchanged. The two known frontend Vitest failures remain classified as pre-existing baseline failures; the backend suite remains at **1 xfail and 4 warnings**. No baseline test, expected failure, or warning was altered or suppressed as part of C2.
- This maintainer report completes C2's pending verification gate. C1 and C2 are complete; C3–C6 and D–G remain open.

### 2026-12-22 — C3/S3 implementation: one typed archive-layout contract

- **Scope:** C3/S3 only. C1 and C2 are complete and maintainer-verified. C4–C6 and D–G remain open.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is independently re-authored wire-format structure: an archive producer, verifier, loader, and payload model each encode their own idea of the same ZIP layout. The domain now owns one immutable `ArchiveLayoutContract`. Its per-unit fields statically distinguish the three record-plus-metadata units from the indexed binary-payload Analysis unit. The contract owns the manifest path, each unit index and metadata path, required-entry sets, and Analysis payload path construction and validation. Runtime construction also refuses a unit paired with the wrong layout variant, duplicate/unsafe fixed paths, and fixed entries colliding with the Analysis payload namespace.
  2. **(b) Operational lapse:** archive layout literals and parallel path tables were introduced separately in `backup_archive_io.py`, `backup_restore.py`, and the domain model. The outward survey also found the Analysis payload filename being independently minted in `repositories/backup_export_repository.py`. No shared typed layout or complete producer/consumer survey prevented those copies.
- **Canonical implementation:** `domain/backup_archive.py::ARCHIVE_LAYOUT` is the sole production layout authority. `AnalysisBundleSnapshot` validates its `payload_path` through that contract. The export repository derives Analysis payload names from it. ZIP verification derives manifest, required-entry, index, metadata, and path-validation behavior from it. CLI export and restore derive every archive read/write path from it. A source scan of those production files found no remaining independent manifest or unit-entry path literals outside the domain contract.
- **Typed variants:** Cards, Library, and Workspace each have a `RecordAndMetadataArchiveUnitLayout`; Analysis has an `IndexedPayloadArchiveUnitLayout`. The first attempted mapping representation was rejected during review because its key/value union did not statically correlate each unit with its layout kind. The final explicit-field representation is in the descendant commit; the earlier attempt remains in append-only history.
- **Regression witnesses:** `test_archive_layout_contract_pins_the_version_one_wire_format` independently asserts the established v1 manifest/index/metadata/payload names and required-entry sets. Additional tests reject a wrong per-unit layout variant and collision of a fixed path with the dynamic Analysis payload namespace. Archive-I/O fixtures consume the contract; the independent wire-format assertion remains literal so changing the contract cannot silently redefine the expected v1 format.
- **Append-only implementation commits:** `665c8da5e442b77a73bc5c0501fd22b9c218217b` (initial contract and consumer conversion); `838231752f7fbf0924a4b1331f4986039fc65529` (explicit unit-specific typed fields); `587c8fd76c53edbbeb69add6d820d083758f272b` (runtime variant/path invariants and count diagnostics); `5e0f0270f0f59223551c17664c71e5658babbc40` (formatting). Each is an ordinary descendant commit; no existing commit was amended, squashed, force-pushed, or rewritten.
- **Verification pending:** the implementation authoring process has not run the backend tests. From `backend/`, run:
  ```bash
  pytest tests/unit/domain/test_backup_archive.py tests/unit/test_backup_archive_io.py tests/integration/repositories/test_backup_export_repository.py tests/integration/repositories/test_backup_restore_repository.py -q
  pytest
  ```
  Report results against PR head `5e0f0270f0f59223551c17664c71e5658babbc40`. The focused archive/export/restore set and the full backend suite must pass before C3 is maintainer-verified. The previously established backend baseline remains 1 xfail and 4 warnings; the two existing frontend baseline failures are unchanged. No baseline is suppressed or modified by this subsection.

### 2026-12-22 — C3 maintainer verification complete

- The maintainer reports that the C3-focused archive/export/restore test set and the full backend suite passed against the C3 implementation on PR head `72c1171b3fd9f4224f71cddfa6c96e47ab647076`.
- The result is the established backend baseline: **1 xfail and 4 warnings**, with no new failures. The existing xfail and warnings remain unchanged and unsuppressed.
- C3/S3's verification gate is satisfied. C1–C3 are complete; C4–C6 and D–G remain open.

### 2026-12-22 — C4/S4 implementation: validated archive capabilities across restore boundaries

- **Scope:** C4/S4 only. A–B7 and C1–C3 are maintainer-verified. C5–C6 and D–G remain open.
- **Two-question defect reflex:**
  1. **(a) Type/contract:** the general class is validated data crossing a persistence boundary without carrying proof of validation. The old CLI validator returned no value, while restore adapters accepted raw snapshots and metadata. The CLI and adapters therefore maintained repeated definitions of archive invariants, and direct adapter callers could bypass the CLI validator. The domain now owns one `validate_archive_units(LoadedArchiveUnits, ...) -> ValidatedArchiveUnits` operation. Its result has a private constructor and carries per-unit immutable capabilities; the complete aggregate is required by every destructive restore adapter and both target-dependent B2 preflight adapters. A caller cannot independently mint Cards and Workspace proofs and then bypass their aggregate cross-unit check.
  2. **(b) Operational lapse:** snapshots and metadata were passed as independent raw arguments. Cross-record validation lived in `_validate_loaded_units()` in the CLI and was repeated inside `restore_cards`, `restore_library`, `restore_workspace`, and `restore_analysis`. There was no typed result to require at the persistence boundary, and direct adapter integration tests reinforced that raw-input shape.
- **Single fact owners:** four change-unit-sized leaf validators own archive-intrinsic facts:
  - Cards: unique public IDs and ordinals; counter not below the highest ordinal; every branch parent present; no source cycles.
  - Library: unique client game IDs and ordinals; counter not below the highest ordinal.
  - Workspace: unique document keys; active-document Card UUID references agree exactly with Workspace metadata.
  - Analysis: unique board IDs and payload paths.
  The thin aggregate additionally checks Workspace-to-Cards references when both units are included.
- **Proof-bearing boundary:** the result is `ValidatedArchiveUnits`, holding optional `ValidatedCardsUnit`, `ValidatedLibraryUnit`, `ValidatedWorkspaceUnit`, and `ValidatedAnalysisUnit` values. The aggregate and per-unit capability constructors are disabled; the domain validator is their supported factory. Snapshot values are deep-copied on construction and returned as copies, preserving proof despite mutable nested Pydantic dictionaries. `restore_cards`, `restore_library`, `restore_workspace`, `restore_analysis`, `preflight_archived_library_roots`, `preflight_existing_library_roots`, and `archive_library_root_references` now require the same aggregate. `restore_cards` derives Workspace selection from the aggregate instead of accepting a separate boolean.
- **Orchestration:** export constructs the loaded typed units and calls the domain validator once before finalizing the manifest. Restore decodes the selected units, calls the validator once before opening the target database transaction, and passes that same result through every restore and B2 preflight operation. The old CLI `_validate_loaded_units` is removed. No archive-intrinsic duplicate checks remain in the SQL restore adapters.
- **Target-dependent checks deliberately retained:** cross-tenant dependant protection; current Workspace preservation and numeric CardId rebinding for Cards-only restore; target-tenant Card UUID resolution before Workspace replacement; Analysis payload byte reads and size verification; and the B2 Library-root plan / explicit detachment policy. These require the live target database or payload source and are not archive-intrinsic invariants. The independently tracked missing-required-reference class in [#679](https://github.com/KodBena/LengYue/issues/679) remains distinct.
- **Outward survey:** the backup export/restore path is the confirmed duplicated-validator surface. Adjacent backend persistence paths inspected and disconfirmed as instances include CardService's conversion to the closed `CardSourceLink` union, GameLibraryService's typed normalization request, and AnalysisBundleService's typed upload request plus distinct body-size / transactional quota limits. SQLite FK enforcement [#675](https://github.com/KodBena/LengYue/issues/675) and closed-union discriminators [#678](https://github.com/KodBena/LengYue/issues/678) are separate classes. Other future/external import and restore workflows remain explicitly unexamined.
- **Permanent GDC:** [#680 — Validated archive invariants must cross restore boundaries as typed capabilities](https://github.com/KodBena/LengYue/issues/680) was created with labels `generalized-defect-class`, `backend`, `testing`, and `tracker`. Its follow-up comment records the aggregate-only adapter refinement. Keep #680 open as institutional memory after the concrete PR implementation is merged.
- **Regression witnesses:** the new pure domain suite covers Cards identities/ordinals/counters/parents/cycles; Library identities/ordinals/counters; Workspace keys and metadata/reference agreement; Workspace-to-Cards consistency; Analysis uniqueness; empty selections; independent unit omission; blocked public construction of per-unit and aggregate capabilities; and isolation from nested mutation. The restore adapter integration tests construct capabilities through the validator, including one aggregate containing Cards and Library for combined restoration. The existing target-tenant and snapshot-consistency integration regressions now use the same validated aggregate boundary.
- **Closure statement:**
  - **Invariant:** every destructive restore adapter and B2 target preflight receives only the aggregate proof produced by the canonical domain validator; archive-intrinsic invariants have one domain owner, while target-dependent checks remain at the repository boundary.
  - **Quantification universe:** all four units in the current `lengyue.study-backup` format; export and restore orchestration; all four SQL restore adapters; both B2 target-preflight adapters; all direct restore adapter integration callers; adjacent Card, Library and Analysis backend persistence request boundaries inspected above.
  - **Denomination check:** there is one aggregate `validate_archive_units`; it composes four per-unit leaf validators and one Workspace-to-Cards relationship check. Export and restore each call it once. All four destructive restore adapter signatures and both B2 preflight signatures require `ValidatedArchiveUnits`. The old CLI validator and archive-intrinsic adapter duplicates are absent. Target-state checks and GDC #679 remain separate.
- **Append-only implementation history:** `712973bcd9ba481af823fc392bf28552fe859a10` introduced the domain validation types; `9cbc6ac16881f80010d2c5a7a713b438ea3bd00f` moved adapter inputs to validated capabilities; `273721d95cfb4500ed6eb1ee39db842837b9249d` removed the CLI duplicate validator and added orchestration; `1ab628d6a97c39ba30bc3184e4a26c073ae0d74c` converted direct adapter integration callers; `f70e049b389f95447015c4afbed426ca361a9a59` added pure validator coverage; `88ce65ee1a9bb69d64b22048ad56689291d063f4` corrected/sealed capability class layouts; `6fc20750b0b0e2ced03825d99a6e4e9c06e2dd7f` made selected-unit presence explicit; `3d5eed948d05403ac694dc8c313cebd520076309` made every adapter require the complete validated aggregate; `8f1dfa5c787ec9ea6e18a9dcf10e11353a14e4ed` added the aggregate-constructor regression; `545ad40287595cab4abc4ca901e6efb51e513223` is the current implementation head after formatting. Other corrective intermediate commits also remain in the append-only branch history. No commit was amended, squashed, force-pushed, or rewritten.
- **Verification pending:** no C4 test command has been executed by the implementation author. From `backend/`, run:
  ```bash
  pytest tests/unit/domain/test_backup_restore.py \
    tests/unit/domain/test_backup_archive.py \
    tests/unit/test_backup_archive_io.py \
    tests/integration/repositories/test_backup_restore_repository.py \
    tests/integration/repositories/test_backup_export_repository.py -q
  pytest
  ```
  Report results against PR head `545ad40287595cab4abc4ca901e6efb51e513223`. The focused archive validation, export and restore set and the full backend suite must pass before C4 is maintainer-verified. The established backend baseline remains 1 xfail and 4 warnings; the two established frontend baseline failures are unchanged. No baseline is suppressed or modified by this subsection.

### 2026-12-22 — C4 runtime regression correction: preserve the aggregate argument

- **Maintainer-reported focused result:** the first C4 focused run returned **40 passed, 4 failed**. All four failures were the same runtime type mismatch in Cards restore: `restore_cards` correctly extracted `archive_unit = archive_units.require_cards()`, but passed that narrower `ValidatedCardsUnit` to `archive_library_root_references`, whose required input is the full `ValidatedArchiveUnits` aggregate.
- **Two-question defect reflex:**
  1. **(a) General class:** aggregate/per-unit capability substitution at a typed call boundary. The helper's aggregate signature is intentional and must not be weakened. A per-unit capability does not carry the proof that the aggregate Workspace-to-Cards relation was checked. The call must pass the aggregate.
  2. **(b) Operational lapse:** the implementation review checked the public adapter signatures and CLI/test call sites but missed this internal call after extracting the per-unit value. No backend static-type gate was executed during the authoring audit; the runtime integration suite caught the mismatch.
- **Correction:** commit `c86fc36c1989c130b416255eae7fc87134a0c03f` changes the plan comparison to call `archive_library_root_references(archive_units)`. The helper retains its required `ValidatedArchiveUnits` input; all adapter signatures and validation semantics remain unchanged.
- **Call-site re-audit:** current helper call sites are the B2 preflight (which already receives the aggregate) and `restore_cards` (now also passes the aggregate). The CLI and integration callers use the aggregate; no per-unit signature fallback was introduced.
- **Verification remains pending:** the four failing integration tests must be rerun, followed by the same focused C4 command and full backend suite, against current PR head `c86fc36c1989c130b416255eae7fc87134a0c03f`. The reported 40-pass/4-failure result is preserved here and is not represented as a passing gate.


### 2026-12-22 — C4 maintainer verification complete

- **Maintainer-reported verification:** the focused Cards restore integration file, the complete focused C4 archive-validation / archive-I/O / restore / export set, and the full backend `pytest` suite all passed against PR head `13e25216446561db5534e850a4b59d159f2c8166`. The maintainer supplied the pass confirmation without test-count or warning-count details; none are inferred here.
- The focused commands reported as passing were:
  ```bash
  pytest tests/integration/repositories/test_backup_restore_repository.py -q

  pytest tests/unit/domain/test_backup_restore.py \
    tests/unit/domain/test_backup_archive.py \
    tests/unit/test_backup_archive_io.py \
    tests/integration/repositories/test_backup_restore_repository.py \
    tests/integration/repositories/test_backup_export_repository.py -q

  pytest
  ```
- The initial 40-passed / 4-failed run remains recorded in the preceding addendum as the defect-discovery result. Its single call-site cause was corrected in `c86fc36c1989c130b416255eae7fc87134a0c03f`; the passing rerun verifies that correction without weakening the aggregate-only `ValidatedArchiveUnits` contract.
- **C4/S4 verification gate: satisfied.** C1–C4 are complete and maintainer-verified. C5–C6 and D–G remain open. The next isolated subsection for a subsequent session is C5; no C5 investigation or implementation is included in this update.


### 2026-12-22 — C5/S5 shared Workspace schema-version parser

- **Defect question (a) — type/contract:** the general class is independently-authored parsers for one source-owned fact accepting different grammars. The correction is a single standard-library-only parser returning a positive `WorkspaceSchemaVersion`; both the backend source reader and Docker wrapper must invoke it. The manifest's code and document version fields use a strict constrained form of that semantic type.
- **Defect question (b) — operational lapse:** the backend and shell consumers had separately hand-maintained regexes. No shared parser owner or regression test required both call paths to recognize the same declaration language.
- **Authoritative source and grammar:** `frontend/src/store/migrations.ts` remains the only value owner. The parser accepts one exported `const CURRENT_SCHEMA_VERSION` declaration with an optional `: number` annotation, a positive decimal integer, a required semicolon, and an optional trailing line comment. Requiring the semicolon prevents the parser from accepting a first-line integer whose expression continues on the next line. Missing, duplicate, malformed, non-positive, or noncanonical numeric declarations fail loudly.
- **Implementation:** added `backend/domain/workspace_schema_version.py` for the branded value, positive constructor, pure source parser, literal parser, and canonical source path. Added `backend/scripts/read_workspace_schema_version.py`, a standard-library-only CLI used by `scripts/docker-compose-with-build-identity.sh`. `backend/scripts/backup_archive_io.py` now delegates to the shared parser and applies the same grammar to the embedded environment value; an explicitly empty environment variable is rejected rather than treated as absent. `backend/scripts/backup_restore.py` uses the canonical source-path function and typed document versions. `backend/domain/backup_archive.py` uses strict positive-integer fields over the semantic type and removes its hand-written duplicate positivity loop. The Docker and backup/restore guides state that the wrapper requires host `python3` but no virtualenv or third-party packages.
- **Regression witnesses added:** pure source-grammar/value tests; manifest validation for both Workspace version fields; backend source/embedded agreement, mismatch, missing-source fallback and empty-env tests; and a wrapper integration test with fake Git/Docker commands and the real shared Python parser.
- **Permanent GDC:** [#681 — Independently parsed source declarations must share one typed parser contract](https://github.com/KodBena/LengYue/issues/681). Its outward survey confirms the backend reader and shell wrapper as the only source parsers found; frontend consumers import/re-export the TypeScript constant. External/downstream consumers remain unexamined.
- **Verification limitation:** no repository checkout was available to execute the focused pytest command or full backend suite. The scratch parser suite passed 29 cases; a separate shell-wrapper harness passed the valid hand-off and duplicate-declaration refusal cases. These are isolated harness observations, not repository pytest results. Run the focused command and full `pytest` from `backend/`; compare with the established baseline of 1 xfail and 4 warnings. C5 remains unverified until the maintainer reports those results.



### 2026-12-22 — C5/S5 maintainer verification complete

- **Maintainer-reported verification:** the test run returned to the established backend baseline of **1 xfail and 4 warnings**, with no new failures reported. The maintainer did not supply the exact command lines, test counts, or warning breakdown, so none are inferred.
- This supersedes the C5/S5 pending-verification note above. The implementation and parser/wrapper regression tests remain at commit `1bb0e10aae557533960ab3f66ebeafa1fea54f64`, with documentation and checkpoint descendants through `58c4ec63054309ada932df10ccf42ad1d9458320`.
- **C5/S5 verification gate: satisfied.** C1–C5 are maintainer-verified. C6 is the final subsection in Section C.

### 2026-12-22 — C6/S6 atomic keyed persistence owners

- **Defect question (a) — type/contract:** the general class is keyed persistence create-or-get implemented as application-level check-then-act and duplicated across consumers. The correction is a single shared atomic owner per keyed persistence resource, with a validated domain value at the boundary. `CanonicalPosition` pairs canonical content with its SHA-256 digest and refuses disagreement. The display-counter owner exposes a closed counter-axis `Literal` and a validated `DisplayCounterRestore` selection rather than accepting arbitrary columns or nullable loose arguments.
- **Defect question (b) — operational lapse:** backup/restore copied private SELECT-then-INSERT position and counter writers instead of delegating to the existing repository owners. Card and Library each carried separate implementations for the same global position key. The first-counter path used a separate insert followed by update, and its concurrency witness treated exception/rollback/retry as an acceptable first-writer recovery instead of making that state transition atomic.
- **Confirmed C6 instances corrected:**
  - The former Card, Library, and backup-restore position writers now delegate to `normalized_position_repository.get_or_create_normalized_position`. That owner uses one SQLite/PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement and verifies that the returned canonical content matches the requested value. There is no follow-up SELECT that might miss a conflicting insert in restore's repeatable-read snapshot.
  - The paired `CanonicalPosition` is used by Card mint, Library import, and restore translation. The `GameLibraryImportRequest` no longer admits independent `canonical_content` and `content_hash` fields. The archive's hex wire representation remains unchanged, but `PositionSnapshot` delegates the digest/content invariant to the same domain value.
  - `display_counters.py` is the single owner for allocation and restore. First creation and increment are one upsert statement with a closed axis selector. A missing row is initialized from both target-table display-ordinal maxima, not blindly from zero. Restore changes selected axes; an omitted axis is preserved when a row exists, or derived from surviving target rows when it does not. Its conflict branch cannot move an omitted axis backwards if a first mint wins the concurrent insert.
  - The private `_set_display_counters` writer and private position SELECT/INSERT logic were removed from backup restore.
- **Concurrency and invariant witnesses added:** file-backed two-engine position get-or-create concurrency (same id, one row); content-hash collision refusal; first card and game counter creation under independent connections; first mint seeding from existing display ordinals where no counter row exists; selected-counter restore preserving or deriving its unselected sibling; positive/real-integer restore counter validation; and `CanonicalPosition` rejecting a mismatched digest.
- **Permanent GDC:** [#682 — Keyed persistence writes need one atomic conflict owner](https://github.com/KodBena/LengYue/issues/682). The issue records the invariant, both defect questions, C6 closure scope, tests, and residual outward survey.
- **Adjacent confirmed witnesses deliberately not changed under C6:** `CardRepository.get_or_create_game_source_by_client_id` remains SELECT-then-INSERT against its partial unique key; `GameLibraryRepository._import_one` still has a SELECT-then-INSERT tenant/content dedup path whose schema index is non-unique; and `backend/api/routes/documents.py` retains SELECT-then-conditional-INSERT, with its own file-backed concurrency test documenting the first-writer unique-key race. These remain open in #682. Analysis-bundle upsert was identified as a candidate but not investigated sufficiently to classify; tag creation and other unique-key writes remain unexamined. C6 does not claim those surfaces are clean.
- **Implementation commit:** `42f7d663309122e021c8b2dec07f2d0268d71f84` (`fix(backup): centralize atomic keyed persistence writes`), a fast-forward child of `58c4ec63054309ada932df10ccf42ad1d9458320`.
- **Verification pending:** no C6 repository pytest command has been executed in this authoring environment. From `backend/`, run:
  ```bash
  pytest tests/unit/domain/test_sgf_normalizer.py \
    tests/unit/domain/test_backup_archive.py \
    tests/unit/test_backup_archive_io.py \
    tests/unit/services/test_card_service.py \
    tests/unit/services/test_game_library_service.py \
    tests/integration/repositories/test_card_repository.py \
    tests/integration/repositories/test_game_library_repository.py \
    tests/integration/repositories/test_display_counters_concurrency.py \
    tests/integration/repositories/test_display_counters_restore.py \
    tests/integration/repositories/test_normalized_position_repository.py \
    tests/integration/repositories/test_backup_restore_repository.py \
    tests/integration/repositories/test_backup_export_repository.py -q

  pytest
  ```
  Compare the full backend run with the established baseline of **1 xfail and 4 warnings**. Do not suppress or alter the baseline. C6 remains unverified until the maintainer reports the focused and full-suite results.


### 2026-12-22 — C6/S6 runtime regression correction: bind the restore UPDATE expression

- **Maintainer-reported focused result:** the first C6 verification run returned **164 passed, 6 failed**. All six failures share one cause: `restore_display_counters` references `update(user_display_counters)` without importing SQLAlchemy's `update`. Two failures directly exercise partial counter restore; four propagate through Cards/Library backup restore. The maintainer reports that the full backend run reproduces those six failures alongside the established baseline of **1 xfail and 4 warnings**. No separate failure class is inferred.
- **Two-question defect reflex:**
  1. **(a) General class:** an executable Python module path references an unresolved global name. A mandatory static name-resolution/type-check gate (for example, Pyright or mypy's undefined-name diagnostics) would reject this before runtime. This is a module-binding defect class, distinct from the atomic persistence contract and its domain types.
  2. **(b) Operational lapse:** the restore implementation added a SQLAlchemy `update` expression but omitted the import. The authoring pass did not execute the focused repository tests before committing. The current branch has no backend CI workflow or configured backend static-analysis/type-check gate; the existing focused tests do exercise this branch and exposed the omission.
- **Correction:** import SQLAlchemy's `update` alongside the existing SQL expression constructors. No SQL statement shape, conflict policy, persistence owner, type contract, or test expectation is changed.
- **Verification status:** the maintainer's reported 164-pass / 6-failure run is retained as the discovery result. No repository tests were executed in the authoring environment after the import correction. Rerun the C6 focused command and full backend `pytest` against the correction commit; C6 remains unverified until the maintainer reports that rerun. The established baseline remains **1 xfail and 4 warnings** and must not be suppressed or modified.


### 2026-12-22 — C6/S6 maintainer verification complete

- **Maintainer-reported verification:** after correction commit `02a8d7017fab2dc71b941a052f879c7751af9190`, the focused C6 command and full backend `pytest` both returned to the established baseline of **1 xfail and 4 warnings**, with no new failures.
- This supersedes the pending state in the preceding correction addendum. The earlier **164 passed, 6 failed** discovery result remains in the historical record; all six failures were the same missing SQLAlchemy `update` import and were corrected without changing the SQL or typed persistence contracts.
- The xfail and four warnings remain unchanged and unsuppressed.
- **C6/S6 verification gate: satisfied.** C1–C6 are maintainer-verified; the permanent GDC [#682](https://github.com/KodBena/LengYue/issues/682) remains open as institutional memory and for the adjacent unresolved witnesses. Next isolated item: D/T1. D/T2–T7 and E–G remain open.


### 2026-12-22 — D/T1 validate the closed archive-unit selector

- **Defect question (a) — type/contract:** the general class is unchecked promotion of a raw string into a closed `Literal` domain type. `cast(set[UnitName], set(values))` made the return annotation claim that every string was a declared `UnitName`, but `cast` performs no runtime validation. The boundary must reject any unknown name before it returns a typed set. The canonical allowed-value tuple is derived from the `UnitName` declaration with `get_args(UnitName)`; the selected result is built from members of that typed tuple, so no cast is needed.
- **Defect question (b) — operational lapse:** the helper relied on `argparse choices=ALL_UNITS` at its current CLI caller, then cast its raw `list[str]` into the closed type. The helper itself had no validation, and no direct negative test exercised it with an unknown value. Caller-side validation was incorrectly treated as the helper's own contract.
- **Outward survey:** among the PR's changed backend production Python modules, `backend/scripts/backup_restore.py::_selected_units` was the only `cast(...)` use. The other inspected changed backend production modules contained no such cast. Repository code search on the indexed `main` branch returned no production Python `cast(...)` use; the other hits were project guidance and a frontend ESLint rule. This is a bounded survey, not a proof over all unchanged files, external consumers, or other subprojects; those remain unexamined. No second confirmed witness is claimed.
- **Permanent GDC:** [#683 — Closed literal values must be validated at string boundaries](https://github.com/KodBena/LengYue/issues/683) records the generalized class, the two defect questions, and the outward survey. Keep it open as institutional memory.
- **Implementation:** commit `96b30714d349ba929a9a554d269652a1889512c2` (`fix(backup): validate selected archive unit names`), a fast-forward child of the C6 verification checkpoint `8c410863fd9369d82f4ab0d4d8f9ebde63e4b2b9`. `ALL_UNITS` now derives from the `UnitName` Literal. `_selected_units` checks the entire supplied set, raises a descriptive `ValueError` for any unknown name, and constructs the result exclusively from canonical typed values. The CLI's `argparse choices` remains an additional early refusal, not the sole validation boundary.
- **Regression witnesses added:** `backend/tests/unit/test_backup_restore_cli.py` pins the runtime value set to `get_args(UnitName)`, default-all behavior for absent/empty input, subset selection and duplicate elimination, and fail-closed rejection of an unknown value even when a known value is also present.
- **Verification pending:** the implementation and test file have been committed, but no repository pytest command was executed in the authoring environment. From `backend/`, run:
  ```bash
  pytest tests/unit/test_backup_restore_cli.py -q
  pytest
  ```
  Compare the full suite with the established baseline of **1 xfail and 4 warnings**. D/T1 remains unverified until the focused and full backend runs pass. D/T2–T7 and E–G are outside this isolated implementation.


### 2026-12-22 — D/T2 and D/T6 disposition cross-reference

- **D/T2 — paired position state:** the concordance requires one value pairing canonical content with its digest, rather than two independent optional values that can be half-present. C6 introduced frozen `CanonicalPosition`, validates the SHA-256/content relationship, changes `GameLibraryImportRequest` to accept the paired value, and makes archive `PositionSnapshot` delegate its wire-pair invariant to that value. Card mint, Library import, and restore use the same paired type. This is the D/T2 contract; its tests are part of the C6 focused suite, which the maintainer reports passed after correction at the established backend baseline. Relevant implementation commits: `42f7d663309122e021c8b2dec07f2d0268d71f84` and correction/verification head `02a8d7017fab2dc71b941a052f879c7751af9190`.
- **D/T6 — missing counter sibling:** the concordance requires restore not to fabricate zero for an unselected counter when its counter row is absent. C6's `restore_display_counters` derives the unselected axis from the target tenant's surviving Card/Game display ordinals; if the row already exists, it preserves the unselected axis. Dedicated partial-restore tests cover both derivation and preservation. This is the D/T6 contract and was included in the maintainer-reported passing C6 focused suite and full backend baseline at `02a8d701`.
- **Disposition:** D/T2 and D/T6 are satisfied by C6 and its maintainer verification; they are not duplicated as new work. D/T1 is independently implemented at `96b30714d349ba929a9a554d269652a1889512c2` and remains pending its own focused/full rerun. D/T3–T5 and D/T7 remain open, as do E–G.


### 2026-12-22 — D/T1 maintainer verification complete

- **Maintainer-reported verification:** `pytest tests/unit/test_backup_restore_cli.py -q` and the full backend `pytest` suite both passed against D/T1 implementation commit `96b30714d349ba929a9a554d269652a1889512c2`. The maintainer did not supply test counts or warning counts; none are inferred.
- The focused regression file exercises canonical `UnitName` / runtime allowlist agreement, default-all selection, subset selection and duplicate elimination, and fail-closed rejection of an unknown member even when valid values are also supplied.
- **D/T1 verification gate: satisfied.** The helper no longer promotes unvalidated strings by cast. D/T2 and D/T6 are satisfied by the independently verified C6 contracts; D/T3–T5 and D/T7 remain open. E–G remain open.


### 2026-12-23 — D/T3 archive resource-budget implementation (verification pending)

**D/T3 concordance finding:** the archive verifier had a 6 GiB expanded-entry limit, an 8 MiB manifest limit, and a 100,000-entry limit, but the latter two were inline literals. Export wrote and closed every ZIP member and only then called `verify_archive`. Thus the writer had no required budget capability, and the overage was detected after the export work. The CLI did not advertise all enforced limits.

**Two-question reflex and closure:**

1. **Type/discipline:** a frozen `BackupArchiveResourceBudget` is the single immutable contract for expanded bytes, the Analysis aggregate, the non-Analysis aggregate, one Analysis payload, manifest bytes, central-directory bytes, and entry count. One `ArchiveWriteBudget` capability owns per-export mutable accounting; every writer receives it. A writer must charge an entry before opening it and charge bytes before writing them. The verifier consumes the same immutable budget.
2. **Operational lapse:** the initial contract was implemented exclusively in the reader/verifier; the exporter had no shared budget dependency and invoked verification only after closing the ZIP. Some ceilings were hand-coded at the verifier call site rather than derived by the budget owner; CLI help and documentation did not advertise all of them.

**Resource derivation (default settings):**

- **6 GiB total expanded entry bytes, including manifest:** existing per-tenant Analysis payload quota of 2 GiB plus an explicit 4 GiB Cards/Library/Workspace backup allowance. The latter is a backup capacity policy, not a claim about a measured Docker volume.
- **2 GiB Analysis payload bytes:** enforced separately using database-side `length(payload)`; the Analysis JSONL index is metadata and is charged to the composed total, not the payload quota.
- **4 GiB combined Cards/Library/Workspace entry bytes:** enforced separately from Analysis.
- **100 MiB per Analysis payload:** reuses `ANALYSIS_PERSISTENCE_BUNDLE_MAX_BYTES`; export checks actual BLOB length and stored `byte_size` consistency using metadata-only query results before selecting payload BLOBs.
- **8 MiB manifest:** a 32 MiB parsing working-set allowance divided by a 4× object/decoded representation expansion allowance.
- **8 MiB serialized ZIP central directory:** a 32 MiB in-memory directory allowance divided by a 4× expansion allowance. A bounded read of the ZIP end record checks count and central-directory byte size before Python's `ZipFile` constructor allocates `ZipInfo` objects.
- **8,176 ZIP entries including the manifest:** minimum of 32 MiB / 4 KiB per in-memory entry (8,192) and (8 MiB manifest − 16 KiB fixed reserve) / 1 KiB per serialized manifest entry (8,176). Each path is limited to 256 UTF-8 bytes.

**Quantification universe:** all ZIP writes in the export path (Cards, Library, Workspace, Analysis payloads and index, manifest); all archive read entry points (inspect, restore, and export's integrity backstop); the CLI help and operator guide. Writer functions require the accounting capability, the export path passes it to every writer, and every verifier call receives the shared budget. The Analysis export adapter checks actual payload bytes and aggregate limits inside the same read snapshot before it selects payload BLOBs. Adjacent Analysis request-body and tenant quota settings were inspected; they are already named boundaries and are the source for the 100 MiB / 2 GiB anchors. Archive pipelines outside this repository remain unexamined.

**Regression witnesses added:** writer refusal before ZIP member open/write for count and byte overages; separate Analysis and non-Analysis quota enforcement; manifest cap; per-payload cap in writer and verifier; central-directory count/byte preflight; path length; budget derivation; CLI help advertisement; database-side per-payload and aggregate preflight before yielding payloads.

**Permanent GDC:** [#684 — Archive resource ceilings must be budget-owned and enforced incrementally](https://github.com/KodBena/LengYue/issues/684). The tracker remains open.

**Verification pending:** no D/T3 test results are claimed. From `backend/`, run:

```bash
pytest tests/unit/test_backup_archive_io.py tests/unit/domain/test_backup_resource_budget.py tests/unit/test_backup_restore_cli.py -q
pytest tests/integration/repositories/test_backup_export_repository.py -q
pytest
```

D/T4 (mypy strict gate), D/T5 (streaming versus explicit per-payload bound), and D/T7 (module responsibility seams) remain separately open; this implementation only supplies the explicit single-payload resource bound permitted for T5 and does not claim that the remaining D items are discharged.


### 2026-12-23 — D/T3 first focused verification: typed resource-limit assertions

The maintainer ran the D/T3 focused unit selection and Analysis export-repository integration file against the initial implementation commit:

- Unit selection: 31 passed, 5 failed.
- Analysis export repository integration: 6 passed.

The five failures were test-contract defects, not evidence of archive corruption:

- The composed-expanded-budget test had a derived ZIP entry ceiling of two but attempted a third member, so ZIP entry count fired before the expanded-byte assertion.
- The manifest writer and verifier fixtures also derived a two-entry ceiling while their valid baseline archive contained three entries; entry count fired before the intended manifest-byte check.
- Three resource tests asserted phrases that differed from the actual resource-limit messages.

**Two-question reflex:**

1. **Type/discipline:** a resource-limit failure must carry a stable `ArchiveResourceLimit` discriminator, with typed `allowed` and `actual` quantities. A test scenario must admit every orthogonal limit required by its setup and exceed only the target limit. Resource assertions compare the enum discriminator, never message prose.
2. **Operational lapse:** the generated fixtures were not executed before the implementation commit; the derived entry-count values were not calculated against the number of entries each test needed; and test expectations were written from assumed wording rather than the actual boundary API.

**Correction:** introduced `ArchiveResourceLimitExceeded(ValueError)` with explicit `limit`, `allowed`, and `actual` fields. The writer, verifier and ZIP preflight raise this subtype at each resource ceiling while retaining human-readable messages and compatibility with callers catching `ValueError`. Updated the focused tests to assert the discriminator. Enlarged only the manifest/composed-byte fixtures' entry-directory allowance so their entry count cannot pre-empt the intended byte boundary.

The integration file passed unchanged and is not modified in this correction. The initial result and this corrective addendum are append-only; no prior worklog content or commit history is rewritten.

**Verification pending:** rerun the focused unit selection, the unchanged Analysis export integration file, and the full backend suite against the correction commit.


### 2026-12-23 — D/T3 maintainer verification complete

- **Maintainer-reported verification:** the focused archive-I/O/resource-budget/CLI unit selection, the unchanged Analysis export-repository integration file, and the full backend `pytest` suite all passed against correction commit `988b4dc074f3299ff886e6db8ecb1e9951f92629`.
- The exact test and warning counts were not supplied, so none are inferred. The earlier discovery result (31 passed, 5 failed in the focused unit selection; 6 passed in the integration file) remains preserved above.
- The focused unit command was:
  ```bash
  pytest tests/unit/test_backup_archive_io.py tests/unit/domain/test_backup_resource_budget.py tests/unit/test_backup_restore_cli.py -q
  ```
- The integration command was:
  ```bash
  pytest tests/integration/repositories/test_backup_export_repository.py -q
  ```
- The full-suite command was:
  ```bash
  pytest
  ```
- **D/T3 verification gate: satisfied.** The typed `ArchiveResourceLimitExceeded` boundary and corrected orthogonal test fixtures are verified together with the original writer, verifier, ZIP preflight, CLI, and Analysis export budget witnesses. The earlier pending status is superseded by this addendum.
- D/T4 (mypy strict gate), D/T5 (streaming versus an explicit single-payload bound), and D/T7 (module responsibility seams) remain separately open; this verification does not claim their completion. E–G remain open.

### 2026-12-23 — D/T4 strict gate rework after review

- The first D/T4 patch was reviewed as not discharging T4: it used `Any` to make strict checking pass, changed workspace metadata control flow to fit the checker, and used a fixed file list instead of a durable enforcement surface. That review is retained as a corrective record; the earlier green result is not treated as closure.
- **Two-question reflex:** (a) the workspace payload needed an owned recursive JSON contract and an active-document `TypedDict`, with generic mapping traversal preserving the concrete document type; SQLAlchemy result and insert contracts needed concrete types rather than `Any`. (b) the operational lapse was a path-filtered gate and checker-driven local repairs without a typed boundary or a filed residual record.
- **Closure statement:** the invariant is that persisted JSON and active Workspace payloads cross persistence boundaries only through validated owned contracts, and the strict gate applies to every module in `domain`, `scripts`, and `repositories` unless a reviewed legacy exception is explicit. The quantification universe is those three packages and their imported persistence boundaries; other packages and tests are not claimed clean. There is no numeric resource bound for this typing defect; the denomination check is the typed JSON/contract surface and the named module allowlist.
- **Implementation:** added `domain/json_types.py`, `ActiveWorkspaceDocument`, validated JSON boundaries, generic document-preserving CardId transformations, concrete SQLAlchemy result/insert types, and explicit workspace metadata refusal guards. The CI workflow now runs `mypy --strict` over `domain scripts repositories`; new modules are strict by default. The 25 pre-existing legacy modules are an explicit allowlist recorded in #691, not claimed clean.
- **Verification:** `mypy --strict --config-file mypy.ini domain scripts repositories` passed for 58 source files. The focused JSON/contract tests passed (5 tests), and the backend suite passed with the five previously confirmed Alembic baseline failures deselected: 946 passed, 2 skipped, 1 xfailed, 4 warnings. The unmodified full suite still has those five pre-existing failures; no green claim is made for them.

### 2026-12-23 — D/T4 structural contract correction and enforcement

- **Review disposition:** the preceding owned-type rework still typed only the Workspace envelope; `boards` and `session` remained open JSON objects at the quantities traversed by backup. That was not treated as closure. The correction makes the CardId-bearing board/session structure explicit and keeps the residual legacy typing debt separate in #691.
- **Contracts:** `domain/workspace_document_path_contract.py` owns the path grammar and closed resource contract. `domain/workspace_document_models.py` is generated from the canonical `resources_data/workspace-document-contract.json` path table; it is not a second hand-maintained nested shape. The generated models close the object/array/mapping branches needed to reach each declared CardId leaf. Unrelated sibling fields remain explicitly open with `extra="allow"` and are preserved by `workspace_document_to_json_object`; this does not claim to type the complete frontend game tree or every review-session sibling field. The small top-level `schemaVersion` / `activeBoardIndex` / `profile` envelope remains an owned backend contract.
- **Identity states:** runtime documents decode positive numeric CardIds with strict integer validation; archived documents decode UUID CardIds with a separate adapter and serialize UUIDs back to stable strings. The public scan/remap/archive/restore APIs require the corresponding validated model type rather than accepting an opaque dictionary.
- **Enforcement:** `backend-mypy` now checks generated-model freshness and runs `scripts/check_mypy_allowlist.py` against the PR base. The allowlist check rejects new modules that did not exist in the base tree and rejects allowlist growth once a base config exists. The 25 pre-existing legacy modules remain tracked in #691 and are not claimed remediated.
- **Verification at implementation HEAD `9ed0e678991895c73b1e77b885283dc6642efe69`:** `python -m scripts.generate_workspace_document_models --check` passed; `python scripts/check_mypy_allowlist.py --base b6ce68e` passed for 25 pre-existing modules; `mypy --strict --config-file mypy.ini domain scripts repositories` passed for 62 source files. Focused contract/repository tests passed (26 tests), and the full backend suite with only the five previously confirmed Alembic baseline failures deselected passed: **950 passed, 2 skipped, 5 deselected, 1 xfailed, 4 warnings**. The unmodified full suite was not claimed green.
- **Frontend checks:** `npm run contract:workspace-document:check` passed. Local `npx vue-tsc -b` could not run because frontend dependencies are absent (`vite/client`, `@vue/tsconfig/tsconfig.dom.json`, and `node` type definitions); its emitted untracked JavaScript artifacts were removed and are not part of the change. Previously recorded frontend baseline failures in `BoardTab-close-guard.test.ts` and `unit/engine/util.test.ts` remain unrelated and are not claimed fixed.
- **Next:** push the new commits without rewriting history, update PR #690 with this exact scope and verification, and inspect the resulting backend and frontend CI runs. No full-CI green claim is made until those runs are observed.

### 2026-12-23 — D/T4 CI observation

- Backend workflow run [51228514622](https://github.com/KodBena/LengYue/actions/runs/51228514622) passed at head `6b5c12e`, including generated-model freshness, legacy-allowlist integrity, and strict mypy over all 62 source files.
- Frontend workflow run [51228514701](https://github.com/KodBena/LengYue/actions/runs/51228514701) passed generated-contract verification and `vue-tsc` (including Workspace CardId path parity), then failed only the two previously recorded baseline Vitest cases: `tests/integration/BoardTab-close-guard.test.ts:204` and `tests/unit/engine/util.test.ts:348`. Lint and production build were skipped after the suite failure. These failures are not changed or suppressed by D/T4.
- PR #690's description now distinguishes the passing backend gate from the unrelated red frontend baseline; no full-CI green claim is made.

### 2026-12-23 — D/T4 forward-compatible structural boundary

- **Review disposition:** the known `BoardState`, `SessionState`, `ReviewSessionData`, and `ReviewCardLoadFailure` keys now come from the canonical structural catalog and are generated as typed fields. Unknown fields use an explicit `__pydantic_extra__: dict[str, JsonValue]` channel with `extra="allow"`; unknown JSON values survive validation and archive/remap/restore round trips, while non-JSON values fail loudly. This is a forward-compatibility boundary, not a claim that future fields are rejected or that every nested frontend object is recursively typed.
- **Compatibility:** legacy partial documents remain accepted where the prior CardId contract permitted them, including a load failure containing only its required `cardId`. Runtime numeric CardIds and archived UUID CardIds remain separate decoder states. Frontend compile-time parity checks exact CardId paths and exact key sets for the four catalogued interfaces; it does not prove every nested property value type or rollout ordering.
- **Enforcement:** added committed tests for runtime/archived decoder round trips, malformed known fields, unknown JSON extension preservation and rejection, structural-catalog decoding, generated-model freshness, and negative allowlist growth/new-module rejection. The generator and frontend contract generator remain in the PR diff.
- **Verification at the working tree:** 46 focused domain tests and 82 focused contract/repository tests passed; strict mypy passed for 62 source files; the full backend suite with only the five established Alembic baseline failures deselected passed **971 passed, 2 skipped, 5 deselected, 1 xfailed, 4 warnings**. Frontend contract generation/check, lint, and `vue-tsc -b` passed. The frontend suite reported **4276 passed, 2 failed, 8 skipped**, with only the two established baseline failures in `BoardTab-close-guard.test.ts:204` and `unit/engine/util.test.ts:348`.
- **Next:** commit and push this correction without rewriting history, update PR #690 with the exact boundary and verification, and post the requested forward-compatibility disposition for review. CI at the new head is not claimed until observed.

### 2026-12-23 — D/T4 forward-compatibility CI observation

- Pushed correction commit `6a88e1ba8cda168eabbde60d91085739dca4c604` and posted the forward-compatibility disposition at [PR #690 comment 7977372530](https://github.com/KodBena/LengYue/pull/690#issuecomment-7977372530).
- [backend-mypy run 51234451464](https://github.com/KodBena/LengYue/actions/runs/51234451464) passed at that commit.
- [frontend-static-ci run 51234451552](https://github.com/KodBena/LengYue/actions/runs/51234451552) passed generated-contract verification and `vue-tsc`, then failed only the two established baseline Vitest cases (`BoardTab-close-guard.test.ts:204` and `unit/engine/util.test.ts:348`). It reported **4276 passed, 2 failed, 8 skipped**; lint and production build were skipped after the suite failure. No full-CI green claim is made.

### 2026-12-23 — D/T4 review corrections: finite JSON and live writes

- The [review at comment 7978589625](https://github.com/KodBena/LengYue/pull/690#issuecomment-7978589625) required two corrections: non-finite floats could pass the JSON contract, and the live document write path bypassed the active Workspace decoder.
- **Finite JSON:** `JsonFloat` now uses `allow_inf_nan=False`; generated `StrictFloat` and `NonNullJsonValue` arms use the same finite contract. Regression tests cover `NaN`, positive infinity, and negative infinity in shared JSON, unknown extensions, numeric fields, and generic JSON fields.
- **Write boundary:** every document `PUT` now validates recursive finite JSON before SQL. The active `user_workspace_01` key additionally passes through `decode_runtime_workspace_document` and serializes the validated shape; invalid active writes return a controlled 422 without overwriting the prior value. Other document keys retain their generic JSON-object upsert contract. Backup export/restore remains a second boundary.
- **Enforcement:** allowlist tests now cover growth, new modules absent from the base, an empty allowlist, and an allowlisted module that no longer exists. Route tests cover valid active writes, extension preservation, invalid-write non-overwrite, and raw `NaN` refusal for active and non-active keys.
- **Verification:** 66 focused tests passed; strict mypy passed for 62 gated source files; generator and frontend contract checks passed; the full backend suite with only the five established Alembic baseline failures deselected passed **983 passed, 2 skipped, 5 deselected, 1 xfailed, 4 warnings**.
- **Scope disclosures:** `api/` remains outside the D/T4 strict gate. A standalone `mypy --strict --config-file mypy.ini api/routes/documents.py` check still reports pre-existing errors in that route and imported modules (missing return annotations and the existing update/insert assignment); no `api/` clean claim is made. The reserved generated `optional_non_null_fields` ClassVar behavior is documented in the resource README.
- **Next:** commit and push these corrections without rewriting history, update PR #690, and inspect the new CI runs.

### 2026-12-23 — D/T4 write-boundary correction note and CI

- **Failed approach retained:** putting `JsonObject` directly on `DocumentUpdate.data` made FastAPI's request-validation error handler attempt to serialize the offending `NaN`, causing a secondary `ValueError` instead of a clean 422. The implemented boundary therefore accepts `dict[str, object]` at the request model and calls `validate_json_object` inside the route helper, which raises a controlled `HTTPException`; the raw-`NaN` route tests prove the correction.
- [backend-mypy run 51243025981](https://github.com/KodBena/LengYue/actions/runs/51243025981) passed at `655c3a2`.
- [frontend-static-ci run 51243026128](https://github.com/KodBena/LengYue/actions/runs/51243026128) passed generated-contract verification and `vue-tsc`, then failed only the two established baseline Vitest cases (`BoardTab-close-guard.test.ts:204` and `unit/engine/util.test.ts:348`), with **4276 passed, 2 failed, 8 skipped**. Lint and production build were skipped after the suite failure.
- This is a documentation-only checkpoint; the code and tests are unchanged from `655c3a2`.


### 2026-12-23 — D/T4 frontend value-contract parity and residual cost disposition

- **Review observation addressed:** the canonical catalog previously checked frontend key sets only. A frontend field could retain the same name while changing its value type (the concrete example was `BoardState.turn: string → number`) and still pass the key-parity assertion. The generated TypeScript binding now exports a type-level compatibility checker derived from the same `structural_fields` catalog. `vue-tsc` checks all four frontend interfaces against the catalog for scalar kinds, object-versus-array containers, nullable values, and recursive JSON-serializability. The hand-authored frontend interfaces remain the application models; they are now value-constrained by the canonical contract rather than merely key-constrained.
- **Negative witnesses:** committed compile-time assertions prove that a simulated `turn: number` drift and a non-JSON object in an `object` field are rejected. The existing exact key-set assertions and recursive CardId-path parity remain in force.
- **Scope precision:** `object`, `array`, and `json` fields remain intentionally open in their nested shape; the check verifies container kind and JSON representability, not the complete frontend game-tree/UI schema. It does not claim frontend/backend rollout-order safety.
- **Traversal-cost observation:** the reviewer measured approximately 1.4 seconds of CPU for a synthetic 9.3 MB / 2,000-board document across the decode → JSON projection → deep-copy → path walk → decode flow. This is retained as a quantified tradeoff, not hidden or represented as a defect fix. The transformation inputs are frozen, validated Pydantic models and the path walker edits an isolated JSON projection so unknown extension values are preserved without mutating callers. Replacing that boundary with model-aware immutable reconstruction would be a separate design change; this remediation does not trade validation/preservation guarantees for an unmeasured optimization.
- **Verification:** generated TypeScript freshness is checked by `npm run contract:workspace-document:check`; the new positive and negative type assertions are exercised by the existing `vue-tsc` CI step. CI results for this head are recorded separately when observed.


### 2026-12-23 — D/T4 typed traversal completion; prior cost deferral rescinded

The preceding addendum's description of the JSON projection pipeline as an accepted tradeoff and model-aware reconstruction as a separate future design change is superseded. It was not a maintainer decision. The executor had no authority to accept that cost or defer its removal; the wording was not approved, ratified, or adopted as a scope exclusion.

**Two-question reflex:**

1. **Type / defect class:** the failure class was erasing an already-validated typed document into a generic wire dictionary for an internal identity transformation, then copying and validating it back into a domain model. The type discipline that forecloses that cycle is a traversal over the validated typed model graph whose reconstructed result remains in one of two explicit identity states: runtime numeric CardIds or archived UUID CardIds. The canonical CardId path table remains the one description of locations. A compiled prefix-sharing plan is derived from that table; each typed model node is reconstructed in the target generic specialization, with unchanged fields retaining their declared types.
2. **Operational lapse:** the prior executor treated the reviewer's word "acceptable" as maintainer authorization, recorded a deferral without obtaining that authority, and allowed the implementation to stop before the known transformation cost was removed. The maintainer has expressly rejected that deferral and commissioned completion.

**Correction:** the path table now compiles to a prefix-sharing traversal plan. Reference scanning reads the generated Pydantic models directly. Remap/archive/restore traverse the plan once and functionally reconstruct the target typed model/container graph. They no longer call model_dump, create an intermediate JsonObject, deep-copy that generic representation, or run a second TypeAdapter validation. Runtime and archived generic model specializations remain distinct, including boards whose optional sourceCardId is absent. Untouched model fields and __pydantic_extra__ values are deep-copied with a shared memo; path arrays/mappings are newly constructed. The source is not mutated, output is deeply independent, and unknown JSON extensions remain preserved. model_construct is used only after the input has crossed the strict decoder; every changed CardId is checked by the target identity-map boundary before construction.

**Regression witnesses:** existing round-trip, legacy-partial, missing-identity, and extension-preservation tests remain. New witnesses forbid BaseModel.model_dump during scan/archive/restore; verify a board without sourceCardId still receives the archived/runtime model specialization; and mutate deeply nested extension values in the output to prove the source remains unchanged.

**Verification:** fresh-head backend tests, strict mypy, and generated-model freshness are required before this correction is reported complete. Earlier CI results are not carried forward as evidence for this implementation.


### 2026-12-23 — D/T4 typed traversal runtime CI

The backend previously had no pull-request workflow executing the unit tests for the Workspace CardId path transformations; the strict-mypy workflow did not provide runtime evidence. Added a focused backend Workspace-contract workflow that runs generated-model freshness, the CardId traversal and Workspace decoder unit tests, and the backup export repository integration tests whenever their domain, contract, adapter, or test surfaces change. This makes the behavior changed here a recurring CI obligation rather than a one-time local check.

Fresh-head CI result is recorded after the workflow completes.


### 2026-12-23 — D/T4 role-indexed reconstruction for strict runtime dispatch

- **Two-question reflex:** (a) the class was relying on parameterized generic model aliases as runtime discriminators, which mypy strict correctly refuses and which conflates two separate facts: model role and CardId identity state. The owned type distinction is a non-generic role base for each structural model (document envelope, board, load failure, review entry, session) plus the existing generic CardId parameter for runtime-versus-archive identity. (b) the operational lapse was not checking the implementation against the strict gate immediately after choosing runtime generic checks; the fresh run exposed the mismatch before the implementation was accepted.
- **Correction:** the canonical model generator now emits the non-generic role bases and makes each generated generic model inherit its one role. Reconstruction dispatches on those role bases and selects the target generic specialization from the explicit runtime/archive state. No parameterized generic is used in isinstance; the CardId identity remains represented by the concrete target model class.
- **Verification:** fresh-head strict mypy and runtime contract CI are pending; the prior failed run is retained as the discovery record, not counted as evidence.


### 2026-12-23 — D/T4 checked role dispatch and typed root reification

- **Two-question reflex:** (a) the strict-type defect was using parameterized generic model aliases as runtime class tests. The type that separates the two independent dimensions is a non-generic structural-role base per model role, with the generic CardId parameter reserved for the runtime/archive identity state. (b) the operational lapse was not running the strict gate immediately after the first implementation; the CI gate exposed the mismatch before the implementation was accepted.
- **Correction:** generated models now inherit a non-generic role base (active document, board, review session, load failure, or session). The traversal selects target generic models by role and the explicit identity-state argument. The root is reified through the concrete RuntimeWorkspaceDocument / ArchivedWorkspaceDocument model_construct APIs, so public functions return their declared state without generic runtime checks or an unchecked cast.
- **Verification:** the earlier fresh-head mypy failure is retained as a failed discovery run. The new generated-model freshness, strict mypy, and focused runtime test runs are the verification for this correction.


### 2026-12-23 — D/T4 archive result contract correction

The fresh strict check found that the archive return expression repeated the referenced-UUID tuple, producing a three-element runtime value against the declared two-element signature. The duplicate came from the root-reification edit and was caught by mypy before acceptance. The expression now returns exactly the archived model and one deduplicated reference tuple, matching the public typed contract. Fresh strict and runtime checks are required on the corrected head.


### 2026-12-23 — D/T4 missing-target refusal preserves its domain diagnostic

The focused runtime suite exposed a diagnostic regression in the typed traversal: a missing target identity reached the positive-integer value constructor as None and reported a type error, rather than the established stale-reference message. Restoration now distinguishes absence in the target identity map before constructing the runtime CardId, retaining the specific “absent from the target tenant” refusal. The regression witness already existed and remains a required check.


### 2026-12-23 — D/T4 same-input performance/equivalence witness

Added backend/scripts/benchmark_workspace_card_id_transforms.py and wired it into the focused Workspace-contract CI workflow. It runs both implementations on the same deterministic 2,000-board document, records the exact serialized byte size, verifies output equality after archive/restore, and reports median process CPU time across three measured rounds. The baseline reproduces the former decode → JSON projection/validation → deep copy → canonical path walk → decode → persistence projection sequence. The new path uses typed model traversal and reconstructs the explicit runtime/archive model states while retaining the same external persistence projections and decoder boundaries.

This is a direct, reproducible comparison rather than an extrapolation from code shape. The measured timings and exact input size are appended below after the fresh-head workflow completes.


### 2026-12-23 — D/T4 benchmark invocation correction

The first benchmark workflow invocation used a filesystem script path, which set sys.path to backend/scripts and could not resolve the backend domain package. Switched to the repository's established module invocation form, matching the generated-model check. This was an execution-wiring defect only; the benchmark had not yet entered either measured pipeline.


### 2026-12-23 — D/T4 benchmark fixture strengthened

The first comparison reported exact output equivalence and 1.273× speedup on a 9,384,351-byte / 2,000-board input. Its byte volume was dominated by a repeated string extension, which did not sufficiently exercise recursive object/list validation. That result is retained as the first benchmark record but is not treated as the representative performance result.

The fixture is strengthened to use nested game-tree nodes, move/property/delta records, stone maps, analysis ranges, engine-session configuration, and forward-compatible extension records while keeping the same 2,000-board scale. The legacy and typed paths continue to consume identical input, perform the same archive/restore persistence boundaries, and assert exact final JSON equality. The next fresh-head timing is the representative result.


### 2026-12-23 — D/T4 compiled path-plan conflict refusal

The path compiler now refuses a path that continues beyond an already-declared CardId leaf, a shorter path that terminates above an existing branch, or a node whose path branches require incompatible model, mapping, and array shapes. These are contract-compilation errors rather than runtime interpreter ambiguities. Regression tests cover the two key failure forms: extending a CardId leaf and mixing a model-field branch with a dictionary-wildcard branch.


### 2026-12-23 — D/T4 nested benchmark constant correction

The first nested-fixture attempt referred to the new node/board-size constants without replacing the former string-fixture constant declaration. The benchmark failed before timing or executing either transformation; strict mypy independently caught the same missing names. The constant declaration is corrected. No performance result is attributed to the failed attempt.


### 2026-12-23 — D/T4 benchmark invocation documentation

The benchmark module header now documents the package-module invocation used by CI. Direct file execution sets the import root to backend/scripts and cannot resolve the domain package; the module invocation keeps backend as the package root.


### 2026-12-23 — D/T4 nested benchmark workload calibrated for CI

The 2,000-board / 12-node nested fixture did not complete its benchmark step within the observed CI window. The benchmark workload is reduced to 1,000 boards × 8 nodes per board while retaining nested node/property/move/delta/analysis records, stones, analysis ranges, engine sessions, review CardId references, and unknown JSON extensions. The three-round median, same-input comparison, and exact output-equivalence assertion remain unchanged. The benchmark reports its actual byte size; it is a reproducible medium-scale throughput comparison, not a claim about a fixed 9 MB fixture. The earlier uncompleted run is not used as performance evidence.


### 2026-12-23 — D/T4 full-scale nested benchmark completed; interim pending note superseded

The earlier note that the 2,000-board nested benchmark had not completed within the observed CI window was an interim status, not a result. The full-scale job subsequently completed successfully at [backend-workspace-contract run 51258338028](https://github.com/KodBena/LengYue/actions/runs/51258338028):

- Input: **2,000 boards**, 12 nested game-tree nodes per board, and **13,519,653 serialized bytes**.
- Previous JSON projection / deep-copy / path-walk / decode pipeline: **21.520731 s median process CPU** across three rounds.
- Typed model traversal / reconstruction pipeline: **12.188339 s median process CPU** across three rounds.
- Relative improvement: **1.766×**.
- Final persisted JSON output: **exactly equivalent**.
- Focused backend contract, decoder, generation, and backup-export tests: **50 passed in 0.39 s**.

The transformation code at the measured head is unchanged in the current branch; subsequent benchmark-only changes calibrate the recurring CI workload to 1,000 boards × 8 nodes to keep routine PR feedback bounded. The full-scale 2,000-board measurement above remains the representative performance evidence. The incomplete run and first flat-string result are not treated as evidence.


### 2026-12-23 — D/T4 final-head verification after remap and extension witnesses

At head `254d03402ce20f60a3f484a5acc983045087f26e`:

- [backend-workspace-contract run 51259065068](https://github.com/KodBena/LengYue/actions/runs/51259065068) — **passed**. Generated-model freshness passed. The recurring nested benchmark used **1,000 boards / 5,062,747 serialized bytes**: legacy projection/deep-copy/path-walk/decode median **8.022772 s CPU**, typed traversal/reconstruction median **4.622812 s CPU**, **1.735×** speedup, exact output equivalence. Focused decoder, model-generation, CardId transformation, and backup-export tests: **50 passed in 0.44 s**. This includes the new remap no-projection and reserved-ClassVar extension-preservation assertions.
- [backend-mypy run 51259065112](https://github.com/KodBena/LengYue/actions/runs/51259065112) — **passed**: generated-model freshness, legacy allowlist integrity (25 modules), and strict mypy over **63 source files**.
- [frontend-static-ci run 51259065014](https://github.com/KodBena/LengYue/actions/runs/51259065014) — generated-contract freshness and `vue-tsc` **passed**, including key/value parity. Vitest reported **352 files passed, 2 failed, 3 skipped; 4,276 tests passed, 2 failed, 8 skipped**. The failures remain the two established baseline cases: `BoardTab-close-guard.test.ts:204` and `unit/engine/util.test.ts:348`. Lint and production build were skipped after Vitest failed; no frontend full-CI green claim is made.


### 2026-12-23 — D/T5 bounded Analysis-payload restore verification

**Concordance finding:** Analysis payloads were passed to the restore adapter as whole bytes values. The concordance permits either streaming or an explicit single-payload bound owned by D/T3. D/T3 already established the latter: BackupArchiveResourceBudget.max_single_analysis_payload_bytes is sourced from the existing 100 MiB Analysis request-body limit, and the same budget is passed through archive verification and restore.

**Two-question reflex:**

1. **Type/contract:** the general defect class is eager materialization of an untrusted archive member without a pre-materialization bound. The resource ceiling has one typed owner, BackupArchiveResourceBudget; restore_archive constructs it and passes it to verify_archive before loading selected units or opening the target database. The verifier checks the manifest entry size and ZIP member uncompressed size against that single-payload ceiling before its checksum pass. The restore adapter processes snapshots sequentially: it reads one payload, inserts it, and then advances; it does not retain a collection of payload byte strings. Thus the permitted T3 alternative is an explicit per-payload bound, not streaming. This is a 100 MiB expanded-payload bound, not a claim that total process RSS is capped at 100 MiB.

2. **Operational lapse:** the D/T3 tests exercised the writer and verifier directly, but did not pin the complete restore_archive orchestration path. They therefore did not independently prove that restore invokes the shared verifier before any whole-payload read or target-database access.

**Closure statement:** for every invocation of restore_archive that includes Analysis, no Analysis payload can reach the adapter whole-bytes read unless its declared manifest size and ZIP uncompressed size are at or below BackupArchiveResourceBudget.max_single_analysis_payload_bytes. The quantification universe is the repository versioned archive restore entry point and its Analysis payload members; the denominator is uncompressed bytes per payload; the default ceiling is 100 MiB, derived from ANALYSIS_PERSISTENCE_BUNDLE_MAX_BYTES. This does not claim a total-process memory ceiling or bound archive pipelines outside this repository.

**Regression witness:** added a restore-orchestration test with a 9-byte Analysis member and a 4-byte test budget. It calls the actual restore_archive coroutine and asserts the typed ANALYSIS_PAYLOAD_BYTES refusal, while making ZipFile.read(payload_path) and Database.from_uri fail the test if reached. This proves rejection before whole-payload materialization and before target-database access without allocating a large fixture. The existing operator guide already documents the 100 MiB one-payload-at-a-time bytes allocation bound; no duplicate policy text was added.

**Verification pending:** from backend:

```bash
pytest tests/unit/test_backup_archive_io.py -q
pytest
```

No test result is claimed by this worklog entry. The existing D/T3 verification remains the source evidence for the resource-budget implementation; this subunit adds the missing restore-path regression witness.

### 2026-12-23 — D/T5 regression guards the ZIP member-opening boundary

The original restore-path witness intercepted `ZipFile.read`. Review correctly identified that this pins one convenience API rather than the shared archive-member access boundary. The verifier uses `ZipFile.open` for streamed checksum reads, and both `read` and extraction paths ultimately open a member.

The regression now intercepts `ZipFile.open` for the oversized Analysis payload path. Manifest access remains permitted; opening the oversized payload fails the test immediately. The target-database constructor remains guarded independently. The assertion therefore covers the common member-opening primitive, not just whole-`bytes` reading, and proves the size refusal occurs before payload member access.

**Two-question reflection:** (a) The resource-budget type remains the authority: the archive verifier must reject the declared/actual uncompressed size before any consumer obtains a readable handle to that member. The test observes that boundary at the shared `ZipFile.open` primitive. (b) The operational lapse was guarding only `ZipFile.read`, which did not cover other access modes through the same underlying primitive.

This strengthens the regression witness; it does not change runtime code or claim a process-memory bound.

### 2026-12-23 — General backend behavioral-test execution gate

The outward workflow survey found that strict mypy and the specialized Workspace contract workflow did not guarantee execution of every backend regression. The D/T5 test file was outside the only backend pytest workflow's explicit test list.

The new `.github/workflows/backend-tests.yml` is triggered by every pull request and main-branch push changing `backend/**`, as well as changes to the workflow itself. It installs the repository's pinned backend and development dependencies and runs `python -m pytest` from `backend/` with pytest's configured test discovery. It does not duplicate test selection in a manually maintained list. Existing focused workflows remain supplemental.

The generalized CI failure class and outward survey are recorded in [#695](https://github.com/KodBena/LengYue/issues/695). **Verification pending:** the new workflow must complete on this PR head, and its log must show the D/T5 regression was collected and passed. No result is claimed by this append.

### 2026-12-23 — D/T5 acceptance and integration

**Disposition: resolved on the #676 feature branch.** The accepted implementation uses the D/T3-owned explicit single-Analysis-payload bound rather than streaming. The default ceiling is 100 MiB, sourced from the existing Analysis persistence request-body limit. This is a per-payload expanded-size bound; it is not a total process-RSS bound.

**Regression witness:** the merged D/T5 test invokes the actual `restore_archive()` orchestration with a 9-byte Analysis member and a 4-byte budget. It intercepts `ZipFile.open` for the oversized member and fails if the member is opened; it independently fails if `Database.from_uri()` opens the target database. The test asserts the typed `ANALYSIS_PAYLOAD_BYTES` refusal, including the allowed and actual sizes.

**Exact-head verification:** on D/T5 merge head `1eb4b3e7db6b01a44707bb9383bd2e316febde7b`:
- [backend-tests run 51308042530](https://github.com/KodBena/LengYue/actions/runs/51308042530): **passed**. Both jobs succeeded: complete pytest-discovered backend suite in the SQLite test environment, and PostgreSQL 16 migration upgrade/downgrade witness.
- [backend-mypy run 51308042522](https://github.com/KodBena/LengYue/actions/runs/51308042522): **passed**, including generated-model freshness, legacy allowlist integrity, and strict mypy.

**Integration:** PR [#694](https://github.com/KodBena/LengYue/pull/694) merged into `feat/626-versioned-backup-restore-pr` with merge commit `7d05295a03c12cd63c0853538e0f4699edb30e47`. Its first parent is the #702-integrated feature head `414c7944e3fa1d4d0f953f43b614016444484c6b`; its second parent is D/T5 merge head `1eb4b3e7db6b01a44707bb9383bd2e316febde7b`. The branch history is preserved with a normal merge commit.

**Boundary of this disposition:** D/T5 closes only the per-Analysis-payload materialization hazard. It makes no claim that decoded archive working sets or full-collection copies are bounded; that separate #696 remediation remains required within #676. The post-FastAPI-decode ingress budget gap in #698 also remains required within #676.

The earlier "Verification pending" entries above are preserved as contemporaneous history; this addendum records their subsequent disposition.


### 2026-12-23 — D/T7 module-responsibility investigation and branch isolation

**Starting range:** this D/T7 branch is rooted directly at the feature branch head `3685234b013f2f3c99d7933588e67f27da29a7e4`, whose first parent is D/T5 merge commit `7d05295a03c12cd63c0853538e0f4699edb30e47`. Branch: `feat/626-versioned-backup-restore-pr-dt7-module-seams`. No other subunit commits are included in this branch.

**Two-question analysis (ADR-0000):**

1. **Type/contract:** Python has no nominal type that directly prevents unrelated definitions from sharing one source file. The structural answer is distinct module APIs, each exporting only the types and operations of one stable responsibility, composed at the delivery edge. Existing proof/capability types remain authoritative: `ArchiveLayoutContract`, `BackupArchiveResourceBudget`, `ArchiveWriteBudget`, `LoadedArchiveUnits`, `ValidatedArchiveUnits`, `RestoreTransactionSession`, and `LibraryRootRestorePlan`. Public orchestration functions will receive resource policy and repository context explicitly rather than reading hidden CLI globals. Destructive adapters continue to require `ValidatedArchiveUnits` and a target-specific root plan.
2. **Operational lapse:** the initial end-to-end CLI module accumulated export, restore, verification, and command parsing. As S2–S4 introduced distinct CardId, archive-layout, and archive-validation owners, the surrounding modules were not decomposed to match. Tests also coupled themselves to private orchestration-module symbols.

**Two generalizations:** vertically, the concrete defect is independent archive/CLI/provenance/persistence responsibilities co-located in four modules; horizontally, module boundaries track feature history rather than stable ownership contracts, so unrelated change axes share accidental authority. Canonical tracker: [#703](https://github.com/KodBena/LengYue/issues/703), distinct from the umbrella audit tracker [#571](https://github.com/KodBena/LengYue/issues/571).

**Outward survey at the starting head:** confirmed: `scripts/backup_restore.py` (CLI + export + restore + inspection), `scripts/backup_archive_io.py` (provenance + schema discovery + writer + reader/verifier), `domain/backup_archive.py` (archive model catalog + layout contract), and `repositories/backup_restore_repository.py` (transaction, Library-root policy, helpers, four unit adapters). Disconfirmed: `domain/backup_restore.py` (one decoded-to-validated capability lifecycle), `domain/workspace_card_ids.py` (one canonical CardId traversal/remapping contract), `domain/backup_resource_budget.py` (one immutable resource policy), and `repositories/backup_export_repository.py` (one shared export-snapshot read boundary). Broader modules in #571 are unexamined against this particular class; no whole-repository cleanliness claim is made.

**Required delivery:** split by responsibility and adapter ownership; preserve the CLI invocation `python scripts/backup_restore.py {export,inspect,restore}`; keep stable adapter imports via an explicit thin facade only where current consumers require it; update tests to import/patch the actual owner; retain existing behavior and all resource/validation/transaction invariants. Verification is not claimed until exact-head CI evidence is inspected. Local shell access to GitHub remains unavailable due DNS failure, so this session cannot run local pytest or mypy.



### 2026-12-23 — D/T7 step 1: archive format and I/O responsibility owners

The archive representation now has distinct module owners:

- `domain/backup_archive_layout.py` owns `UnitName`, the layout value types, and the single `ARCHIVE_LAYOUT` contract. `domain/backup_archive.py` retains semantic record/manifest models and imports/re-exports the layout names for existing callers; `AnalysisBundleSnapshot` continues to validate its path against the same singleton contract.
- `scripts/backup_archive_provenance.py` owns producer Git/Docker identity and Workspace source-version discovery.
- `scripts/backup_archive_writer.py` owns the per-archive write-budget capability and entry serialization/write operations.
- `scripts/backup_archive_reader.py` owns bounded central-directory preflight, manifest/entry/checksum verification, typed JSONL reading, and included-unit projection.
- `scripts/backup_archive_io.py` is reduced to an import-only compatibility facade; it contains no implementation or policy.

`repositories/backup_export_repository.py` now imports `ARCHIVE_LAYOUT` from its owning module directly. The old facade preserves current CLI/test imports in this first, independently reviewable extraction commit. No archive bytes, schema fields, budgets, or validation rules are intentionally changed.

**Verification:** this commit has not been run locally. Shell access to GitHub remains blocked by DNS in this session. The source change is limited to moving definitions and updating the domain import; the existing facade keeps current callers resolvable until the next extraction step. Exact-head CI is required before claiming verification.


### 2026-12-23 — D/T7 source-inspection correction

The first archive-layout extraction commit copied `PositiveWorkspaceSchemaVersion` into `backup_archive_layout.py` along with the layout block. That alias belongs only to `backup_archive.py`'s manifest/model contract; the new layout module must own only `UnitName` and the ZIP path-layout types.

**Two-question reflection:** (a) The class is cross-boundary type misplacement/duplication during module extraction. One canonical owner per type, plus strict module imports and mypy's undefined-name checks, makes the invalid dependency visible; `PositiveWorkspaceSchemaVersion` remains in the archive-model owner. (b) The operational lapse was not reviewing the complete generated module after the source-slice transformation before considering the extraction complete. The correction is a separate append-only commit; the prior commit is retained.


### 2026-12-23 — D/T7 step 2: separate CLI, export, and restore orchestration

The former 801-line command module is now divided into independently owned entrypoints and orchestration modules:

- `scripts/backup_restore.py` retains argument parsing, defaults, help/resource display, command dispatch, and the documented invocation path. It re-exports `export_archive` and `restore_archive` as a compatibility surface.
- `scripts/backup_export.py` owns export orchestration. It receives `repository_root` and `BackupArchiveResourceBudget` explicitly, uses the single snapshot export repository, domain validator, provenance adapter, writer, and reader contracts, then atomically publishes the verified archive.
- `scripts/backup_restore_executor.py` owns archive verification, selected-unit decoding, build/schema pairing, domain validation, restore preflights, and the transactional orchestration. It receives `repository_root` and `BackupArchiveResourceBudget` explicitly.
- `scripts/backup_tenant.py` owns tenant-identity resolution.
- `scripts/backup_workspace_schema.py` owns the pure Workspace-document schema-version projection used in the manifest.

The D/T5 regression now calls the restore executor directly and injects its immutable resource budget and repository root. It no longer patches a CLI-global budget factory or a CLI module's database binding. The CLI's closed unit selector still derives from the authoritative `UnitName` Literal in `domain/backup_archive_layout.py`.

**Contract preserved:** documented CLI commands and flags remain unchanged; archive layout, manifest fields, resource ceilings, source-build matching, domain validation, Library-root preflights, stable Workspace IDs, and transaction ordering are retained. The export path still verifies the completed archive before atomic publication; restore still preflights archive metadata before opening the target database.

**Verification:** not run locally; the session has no functioning GitHub DNS route for shell commands. CI on the exact new PR head remains the required test and strict-mypy witness. No result is claimed here.


### 2026-12-23 — D/T7 source-inspection correction: unique CLI entrypoint

The generated CLI retained the original `main()` along with the new dispatcher, so the latter shadowed the former in the module namespace. The duplicate was removed; exactly one CLI `main()` remains.

**Two-question reflection:** (a) The generalized class is duplicate definitions shadowing an intended authority in a Python module namespace. Python does not provide a nominal type that prohibits two declarations with the same module-level name; the structural constraint is one CLI dispatcher definition, with an AST/static source check as the mechanical guard if this is to be made a repository-wide invariant. (b) The operational lapse was slicing the parser through the `if __name__ == "__main__"` sentinel rather than stopping before the original `main()` definition, followed by not checking duplicate top-level definitions before committing. The correction is a new commit; the prior commit remains intact.


### 2026-12-23 — D/T7 step 3: separate restore transaction, policy, and unit adapter owners

The 679-line `repositories/backup_restore_repository.py` is now an import-only compatibility facade. Implementation ownership has moved into:

- `backup_restore_transaction.py`: the `RestoreTransactionSession` NewType and `restore_transaction()` snapshot capability.
- `backup_restore_roots.py`: Library-root policy, candidate/disposition/plan types, exact-plan assertions, existing-root projection, and both target preflights.
- `backup_restore_support.py`: position resolution, cross-tenant dependant refusal, and the tenant Library identity map shared by adapters.
- `backup_restore_cards.py`: Cards replacement, Workspace CardId preservation/remapping during Cards-only restore, lineage/tag recreation, and Cards display-counter restoration.
- `backup_restore_library.py`: Library replacement and the closed preserve-existing-Cards / replace-Cards mode handling.
- `backup_restore_workspace.py`: Workspace document replacement and stable-UUID-to-target-CardId translation.
- `backup_restore_analysis.py`: opaque Analysis payload persistence.

The restore executor now imports each implementation from its owner module rather than through the compatibility facade. Public imports used by existing adapter callers and integration tests remain available from `backup_restore_repository.py`. The concurrency regression now patches the actual Cards adapter's cross-tenant preflight helper, not a facade attribute.

**Typed invariant preservation:** every destructive unit adapter continues to require `ValidatedArchiveUnits`; Cards still requires `LibraryRootRestorePlan`; Library still requires `LibraryRestoreCardMode`; all adapters require `RestoreTransactionSession`. The facade does not accept unvalidated inputs or add a second policy authority.

**Verification:** this commit has not been run locally. Exact-head backend pytest and strict-mypy CI remain mandatory. No passing result is claimed.


### 2026-12-23 — D/T7 source-inspection correction: extraction imports

The adapter import audit found two missing annotation imports: `UUID` for the shared Library identity-map return type, and `WorkspaceDocumentSnapshot` for the Workspace adapter's typed remapping collection.

**Two-question reflection:** (a) The generalized defect is a module boundary that references a domain type without importing its owner. Python's static type checker makes unresolved names and annotation incompatibilities visible; the module signature must import the actual owning type rather than duplicate or erase it. (b) The operational lapse was reviewing the generated adapters' import lists without checking every retained annotation and symbol reference in the full function bodies. These are added as a new corrective commit; no existing commit was rewritten.


### 2026-12-23 — D/T7 source-inspection correction: moved orchestration dependencies

The complete moved-function review found two dependencies that remained in the original combined module's namespace: the CLI resource factory's `core.config.config` binding and the restore executor's use of the shared `schema_identity` reader from `repositories.backup_export_repository`. Both imports are now explicit in their owning modules.

**Two-question reflection:** (a) The generalized defect is a moved function retaining an ambient dependency on its former module namespace. The boundary signature/import graph must enumerate the collaborators the implementation uses; strict mypy/undefined-name checking exposes missing names, while explicit owner imports show dependency direction. (b) The operational lapse was checking newly introduced module headers without auditing all non-local names in the moved function bodies. These are appended as a new corrective commit.


### 2026-12-23 — D/T7 source-inspection correction: shared unit selection owner

Restore orchestration retained a call to `_selected_units`, which had originally lived in the CLI module. The function is now owned by `scripts/backup_unit_selection.py`; both the CLI and restore executor import the same `select_backup_units()` contract. The CLI re-exports its prior private name as a compatibility alias, while the unit-selection tests now exercise the owning module directly.

**Two-question reflection:** (a) The generalized class is an orchestrator reaching upward into a delivery adapter for a policy it itself needs. The unrepresentable dependency is an explicit import from the closed unit-selection owner, whose `UnitName` Literal remains the sole vocabulary; neither CLI nor executor defines a second selector. Python cannot type-level prohibit every upward import, so the module graph and strict import-boundary tooling remain the mechanical guard. (b) The operational lapse was extracting the selector as part of CLI parsing without searching all moved orchestration bodies for references to the original helper. This is appended as a new commit.


### 2026-12-23 — D/T7 source-inspection correction: retain test's domain vocabulary

The CLI-selection test still compares the selected-unit vocabulary with `get_args(UnitName)`. Moving selection ownership to `backup_unit_selection.py` removed the old import from its test, so the test now imports `UnitName` directly from `domain.backup_archive_layout`.

**Two-question reflection:** (a) The generalized defect is a test whose assertion refers to a contract type without importing its owner; the same typed vocabulary must be used by implementation and witness rather than replaced with a copied list. (b) The operational lapse was deleting a type import based on the old consumer's import list without checking the test's remaining assertion body. This correction is a new commit.


### 2026-12-23 — D/T7 source-format pass

A final generated-source review normalized excess blank-line runs and moved the archive-layout import back into the archive model module's import block. This is a formatting/import-order cleanup only; it changes no behavior or contracts. Exact-head CI evidence must be read from the resulting head, not an earlier queued commit.


### 2026-12-23 — D/T7 strict-mypy correction: import the UnitName owner directly

The first exact-head CI run reported one strict-mypy error: `domain/backup_restore.py` imported `UnitName` through `domain.backup_archive`, which is not its explicit owner/export surface after S3. The consumer now imports `UnitName` directly from `domain.backup_archive_layout`.

**Two-question reflection:** (a) The generalized defect is a consumer importing a domain contract through an adjacent aggregate module rather than from the module that owns the contract. The typing discipline is direct imports from the canonical owner; the semantic archive-model module must not become an accidental re-export authority for the closed unit vocabulary. (b) The operational lapse was not completing the outward import-consumer survey for the moved `UnitName` declaration. The strict gate detected the surviving dependency. On the preceding head `38789064c02c33213a4da6d876b6c02234e2dae0`, the full SQLite backend suite and PostgreSQL migration portability job passed; mypy failed only on this reported import. The corrected head must obtain fresh exact-head results before verification is claimed.


### 2026-12-23 — D/T7 exact-head CI closeout (code tree)

After the direct-owner `UnitName` import correction, all required backend checks passed on code head `3fbc4c7da3e4ba5a8fc068cd8381c18c2f349f76`:

- `backend-mypy` run [51313886468](https://github.com/KodBena/LengYue/actions/runs/51313886468): passed, including generated Workspace model freshness, legacy mypy allowlist integrity, and `mypy --strict` over `domain scripts repositories`.
- `backend-tests` run [51313886482](https://github.com/KodBena/LengYue/actions/runs/51313886482): full SQLite behavioral suite passed, and PostgreSQL migration upgrade/downgrade passed.

The subsequent commit that records this closeout changes only this worklog file; the verified backend source tree is unchanged. PR #704 remains draft and unmerged, pending independent review. The canonical generalized-defect tracker #703 remains open as institutional memory; only the concrete remediation is reviewable in PR #704.


### 2026-12-23 — PR #704 review F1: remove stale support-module imports

Removed the unused `card` and `card_source` imports from `backup_restore_support.py`; the only SQLAlchemy table object referenced by Python code in that module is `game_source`. The table names inside the parameterized SQL query are SQL text, not Python identifiers.

**Two-question reflection:** (a) The general class is a stale dependency declaration after responsibility extraction. An import list should correspond exactly to the symbols the module actually names; static unused-import enforcement (for example, a linter with F401 enabled) would reject the residue mechanically. (b) The operational lapse was carrying the monolith's complete schema import list into the new shared-support owner rather than deriving imports from the extracted helpers' actual dependencies. This is a cleanup only; SQL, transaction behavior, and adapter contracts are unchanged.


### 2026-12-23 — PR #704 review disposition and module API corrections

**F2 — cross-module helpers are public contracts.** Promoted the restore-support and Library-root plan helpers used across modules from single-underscore names to public names with unchanged typed signatures. Added explicit `__all__` declarations to the two owner modules. The concurrency test now patches the public Cards-adapter dependency by its public name.

**Two-question reflection:** (a) The generalized defect is a mismatch between Python's private-name convention and actual cross-module contract usage. The type-bearing function signatures remain the contract; public names plus explicit owner-module export lists make the intended visibility unambiguous. (b) The operational lapse was extracting helpers into new owner modules while retaining their old monolith-private names even though Cards, Library, and root-policy modules now depend on them.

**F3 — explicit type re-exports.** The three layout value types retained for callers of `domain/backup_archive` now use same-name explicit import aliases. This preserves the runtime import path and makes the re-export visible to strict type checkers using `no_implicit_reexport`.

**Two-question reflection:** (a) The generalized defect is an implicit re-export that exists at runtime but is absent from the module's typed export contract. An explicit alias (or an explicit `__all__`) makes the type-level export representable. (b) The operational lapse was retaining the old import names without marking them as deliberate exports after ownership moved to `backup_archive_layout`.

**F4 — curated archive-I/O facade.** No implementation constants, private path validator, or typing-only TypeVar were re-exported. The facade's docstring now says this is a deliberately curated supported-operation surface, not a byte-for-byte mirror of the old monolith's internal namespace. A narrower supported API is intentional; consumers needing implementation details must import from the actual owner.

**F5 — D/T4 worklog pointer.** The review described PR #690 as still open, but GitHub records it as merged on 2026-12-23 at merge commit `5bccf03cb01b2012bd6cd861b5d5fd36b742aac6`. No active D/T4 resume pointer is owed. Added a historical closeout pointer beside the current D/T7 checkpoint; the detailed D/T4 audit and verification evidence remains in the body of this worklog.

**F6 — orchestration call signature.** The CLI module docstring now states that `export_archive` and `restore_archive` remain import-available but are not call-signature-compatible with the old monolith: callers must supply `repository_root` and `resource_budget`. The documented CLI entrypoint supplies configured defaults.

**F8 — source formatting.** Removed excess trailing blank lines from the eight modules named by the review. No behavior changes.

**F7 — independent CI confirmation from this session.** The reviewer could not query GitHub CI, but the backend workflow records were independently retrieved: at code head `3fbc4c7da3e4ba5a8fc068cd8381c18c2f349f76`, strict mypy passed and the full SQLite backend suite plus PostgreSQL migration upgrade/downgrade passed. The intervening commit `7b4bf093f9d527f4dab513534d9a31d0351d6c7c` changed only this worklog. This review-correction commit changes backend source again, so fresh exact-head CI is required before merge.


### 2026-12-23 — PR #704 review closeout

**Review disposition:**

- **F1 — fixed:** removed unused `card` and `card_source` imports from `backup_restore_support.py`.
- **F2 — addressed:** promoted the helpers used across restore adapter modules to public, explicitly exported owner-module APIs. Their typed signatures and runtime behavior are unchanged; no private-name-as-interface convention remains for these cross-module contracts.
- **F3 — addressed:** marked the three deliberate legacy layout-type re-exports with same-name explicit aliases so strict type checkers recognize them.
- **F4 — rejected as a defect; documentation added:** the archive-I/O facade is intentionally a curated supported API. Re-exporting the old monolith's ZIP implementation constants, private validator, and TypeVar would re-expose implementation details rather than preserve a supported contract. Its docstring now states this boundary explicitly.
- **F5 — corrected disposition:** PR #690 was already merged on 2026-12-23, merge commit `5bccf03cb01b2012bd6cd861b5d5fd36b742aac6`. There is no outstanding D/T4 resume target. The D/T4 historical closeout pointer is now adjacent to D/T7, and the original status snapshot is explicitly labelled as historical.
- **F6 — documentation added:** the CLI module docstring distinguishes import availability of the orchestration names from call-signature compatibility. Direct Python callers must pass `repository_root` and `resource_budget`; the CLI dispatcher supplies configured defaults.
- **F7 — independently verified:** on review-corrected source head `9cd4b76f7f1e94fb146f92b58282ca840d7b8c2e`, all three required GitHub jobs passed: [backend-mypy run 51390956052](https://github.com/KodBena/LengYue/actions/runs/51390956052), [full SQLite backend + PostgreSQL migrations run 51390955921](https://github.com/KodBena/LengYue/actions/runs/51390955921). The workflow results were retrieved directly, not inferred from prior runs.
- **F8 — fixed:** removed excess trailing blank lines from the eight modules named by the review.
- **F9 — accepted:** the positive review of the extraction and the recorded corrective history is retained.

**Two-question reflection for F1:** (a) General class: stale dependencies left behind after responsibility extraction. An import list should contain exactly the symbols named by the module; unused-import linting is the mechanical guard. (b) Operational lapse: carrying a monolith import list into the extracted owner without recalculating the extracted functions' actual dependencies.

**Verification boundary:** the latest reviewed backend source head is `9cd4b76f7f1e94fb146f92b58282ca840d7b8c2e`. This addendum is documentation-only; no backend source changes follow that verified head. PR #704 is ready for merge. Its target remains `feat/626-versioned-backup-restore-pr`, and the merge must preserve the branch's append-only commit history.


### 2026-12-23 — D/T7 PR #704 merged

The review-corrected D/T7 module-responsibility remediation merged into `feat/626-versioned-backup-restore-pr` through [PR #704](https://github.com/KodBena/LengYue/pull/704) at merge commit `587ec06fe99742d858d8a73a1bf9a354f7b726a6`.

The merge commit has first parent `3685234b013f2f3c99d7933588e67f27da29a7e4` (the exact post-D/T5 feature head) and second parent `9246ca4deba5a0e833315630a00a6bf06e5728e9` (the reviewed D/T7 branch head). The subunit's 16-commit history is preserved; no squash, rebase, or force update was used.

**Verified backend source head:** `9cd4b76f7f1e94fb146f92b58282ca840d7b8c2e`. All three exact-head checks passed: [backend-mypy #51390956052](https://github.com/KodBena/LengYue/actions/runs/51390956052), and [backend-tests #51390955921](https://github.com/KodBena/LengYue/actions/runs/51390955921) (full SQLite behavioral suite plus PostgreSQL migration upgrade/downgrade). The final branch commit before merge, `9246ca4`, adds only this worklog review disposition above the verified source head.

The canonical generalized-defect tracker [#703](https://github.com/KodBena/LengYue/issues/703) remains open as institutional memory. PR #704 is closed as merged; D/T7's concrete remediation is complete on the feature branch.

### 2026-12-23 — E/V1 public CLI round-trip witness and CI closeout

**Implementation:** added `backend/tests/integration/test_backup_cli_roundtrip.py` in commit `e8a41d6791fc52057b158bbf00646186a0208e9d`. The isolated subunit branch is `feat/626-versioned-backup-restore-pr-v1-cli-roundtrip`; [PR #705](https://github.com/KodBena/LengYue/pull/705) targets the #676 feature branch. The prior checkpoint commit `80e5604d7e267a257ac8ca5d7c64d4d098b19329` records the scope and two-question assessment before the test implementation. This closeout is append-only; the test commit is not amended or rewritten.

**V1 coverage:**

- The first scenario invokes the public `scripts/backup_restore.py export` and `restore` commands as subprocesses against separate file-backed SQLite databases. Cards, Library, Workspace, and Analysis are each populated. A middle Card row is deleted, leaving source Card PKs `[1, 3]`; the target receives new PKs `[1, 2]`. The witness asserts that stable public UUIDs, branch-parent identity, Library-root identity, tags, Workspace data, Analysis bytes, and display counters survive the round-trip.
- The second scenario exports an included-empty Analysis unit and restores it selectively, proving that it clears the target Analysis rows while Cards, Library, and Workspace remain unchanged. It then exports Workspace alone, whose manifest marks Analysis excluded, and selectively restores Workspace, proving the target Analysis rows remain unchanged when that unit is excluded.
- Both tests exercise the normal source-code identity comparison; they do not pass `--allow-unverified-code`. The implementation is test-only; no production archive, CLI, persistence, or workflow contract changed.

**Two-question closeout:** (a) The type distinction already exists as the closed `UnitState = IncludedUnit | ExcludedUnit` contract. The test consumes those typed manifest states and makes the unrepresentable-state distinction observable in the database; it does not mint a duplicate status type or weaken the archive schema. The generalized gap was unverified end-to-end composition across CLI, archive, provenance, and database boundaries. (b) The operational lapse was that tests covered adapters, validators, and selectors without launching the published CLI against isolated source/target databases.

**Exact-head verification at code head `e8a41d6791fc52057b158bbf00646186a0208e9d`:**

- [backend-tests run 51399593852](https://github.com/KodBena/LengYue/actions/runs/51399593852) — passed. SQLite behavioral job [158815149675](https://github.com/KodBena/LengYue/actions/runs/51399593852) ran `python -m pytest`: **998 passed, 3 skipped, 1 xfailed, 4 warnings in 33.70s**. The log names both V1 tests as PASSED. PostgreSQL migration job [158815149009](https://github.com/KodBena/LengYue/actions/runs/51399593852) passed its upgrade/downgrade command.
- [backend-mypy run 51399593984](https://github.com/KodBena/LengYue/actions/runs/51399593984) — passed. Generated Workspace-model freshness and legacy allowlist integrity passed; `mypy --strict --config-file mypy.ini domain scripts repositories` reported **no issues in 79 source files**.
- This establishes V3 using the existing backend workflow. No duplicate workflow was introduced.

**Disposition:** E/V1 is complete. V3 is satisfied by the existing workflow and its successful exact-head run. No new GDC was created because the finding was a verification gap, not evidence of a separate runtime defect class. E/V2 is the next isolated subsection; F/G remain separate open work.

**Execution note:** local pytest was unavailable from this session because shell DNS could not resolve github.com for a clone. All test evidence above is from the cited GitHub Actions logs; no local run is claimed.


### 2026-12-23 — E/V1 review findings disposition and remediation

**Review:** [PR #705 review findings](https://github.com/KodBena/LengYue/pull/705#issuecomment-8011854192). All five numbered findings were assessed individually; the review's non-blocking grade was not treated as a disposition.

- **F1 — clean checkout:** not a behavioral defect. The test intentionally exercises the normal provenance path, and production restore must reject a dirty producer tree unless the explicit override is supplied. Added the requirement and rationale to `_run_cli`'s docstring. No `skipif` and no provenance bypass: either would weaken the witness.
- **F2 — active Workspace document:** confirmed a real coverage gap. The fixture had populated only `user_workspace_settings`, not the contract's active key. The populated round-trip now seeds the active document using the canonical key and current schema version, with CardId references in both a Board and a review queue. Assertions verify the archived UUID references and `WorkspaceUnitMetadata.card_public_ids`, then verify restore remaps those references to the target database's new Card IDs. The Workspace-only subset fixture also contains a valid active document.
- **F3 — inspect:** added a public CLI `inspect` invocation against the generated archive and asserted its manifest identity output.
- **F4 — schema identity fixture:** documented that `SCHEMA_REVISION` is a synthetic identity shared by source and target; it is not asserted to be the current Alembic migration head.
- **F5 — snapshot shape and deliberate deletion:** replaced positional Card tuples with a typed `CardPersistenceSnapshot(NamedTuple)` and changed assertions to named fields. The deleted intermediate Card's `card_source` row is now explicitly deleted before the Card row, making the fixture's intended gap explicit rather than relying on join behavior.

**Two-question reflection:** (a) No production defect class was established by these findings. The active Workspace path already has a typed distinction between runtime numeric CardIds and archived UUID identities; the missing witness was a fixture that actually entered that typed path. The persistence projection now also gives each observed Card field a named type-level position rather than an unlabelled tuple index. (b) The operational lapse was review/test fixture scope: the test chose a non-active Workspace key and did not invoke the third public CLI command; the remaining findings were fixture documentation and projection hygiene.

**Disposition:** F1 is documented rather than bypassed; F2–F5 are remediated in the test fixture. No production code was changed and no new GDC is justified by these test-maintenance/coverage findings. The changes are committed append-only after the original reviewed head; exact-head CI evidence is pending and must be recorded before this review remediation is called complete. Local pytest remains unavailable in this session because the execution environment cannot resolve GitHub for a clone.


### 2026-12-23 — E/V1 review-remediation CI failure and correction

**Failure evidence:** the first review-remediation test head `0d0c5d99e799655df3f128c20274161085855b2e` failed [backend-tests run 51458267351](https://github.com/KodBena/LengYue/actions/runs/51458267351): 2 failures, 996 passed, 3 skipped, 1 xfailed. Both failures were stale one-document assumptions after the active Workspace document had correctly been added: positional access selected the active document instead of `user_workspace_settings`, and the subset test still expected a Workspace record count of one instead of two.

A subsequent intermediate head, `a91a066f545d3e40d01511afc7464df44f45e88c`, removed those positional/count assumptions but still compared the archived active Workspace document directly with the runtime database projection. [backend-tests run 51459731595](https://github.com/KodBena/LengYue/actions/runs/51459731595) exposed that remaining incorrect equality: archive CardIds are UUID strings by contract, while source database CardIds are integers. That assertion was wrong; the production transformation was correct.

**Two-question reflection:** (a) The general failure class is treating semantically keyed, identity-transformed records as positionally addressable or representation-invariant. The test snapshot now exposes Workspace documents as a `Mapping[WorkspaceDocumentKey, JsonObject]` backed by a read-only mapping, rather than a tuple that permits positional selection. Archive records are independently indexed by their typed document key. The active document's source and archive representations are deliberately distinct: source runtime CardIds are integers; archive references are public UUID strings; restored references are target-database integers. Assertions now verify each boundary with the appropriate identity type. (b) The operational lapse was not carrying the active-document change through every dependent assertion, and then not distinguishing runtime identity from archive identity when comparing projections. The first failing run should have been treated as a failed verification gate, not inferred green from the passing mypy workflow.

**Correction:** commits `57521055ac2a691c8b2a654882e5ef0c41ff00ba`, `a91a066f545d3e40d01511afc7464df44f45e88c`, and `488443dc45a79a00d1c2accc351d212fca23ee7e` are append-only descendants of the reviewed branch head. The final correction:
- removes positional Workspace selection and uses `WorkspaceDocumentKey` throughout the test persistence projection;
- validates exact archive key closure and duplicate-key absence;
- directly compares ordinary Workspace documents, but checks active-document archive UUIDs against the Card records rather than comparing unlike representations;
- validates restored active-document references against the target's new Card primary keys; and
- derives the expected Workspace record count from the source fixture's key-indexed document set.

**Exact-head verification at `488443dc45a79a00d1c2accc351d212fca23ee7e`:**
- [backend-tests run 51459838401](https://github.com/KodBena/LengYue/actions/runs/51459838401) — passed. SQLite full backend suite: **998 passed, 3 skipped, 1 xfailed, 4 warnings in 34.78s**. Both `test_public_cli_roundtrips_all_four_units_without_copying_card_ids` and `test_cli_selected_subsets_distinguish_included_empty_from_excluded` passed. PostgreSQL migration upgrade/downgrade passed.
- [backend-mypy run 51459838315](https://github.com/KodBena/LengYue/actions/runs/51459838315) — passed, including generated Workspace model freshness, allowlist integrity, and strict mypy.
- Local pytest remains unavailable from this session because shell DNS cannot resolve GitHub for a clone; no local run is claimed.

**Disposition:** the two failed CI heads are retained as evidence, not overwritten or hidden. The review-remediation failure was in test assumptions, not in production backup/restore behavior. F1–F5 remain addressed as recorded above; no new runtime GDC is justified. This closeout supersedes the earlier statement that review-remediation CI was pending.


### 2026-12-24 — E/V1 review-remediated subunit merged

**Merge:** [PR #705](https://github.com/KodBena/LengYue/pull/705) merged normally into `feat/626-versioned-backup-restore-pr` at merge commit `6442daacb1ed50afeaf6386d994f7a34044ac2e2`. First parent is the feature branch's prior head; second parent is PR head `c92692ac1aec2a53649e18e50c981f2d7bfa5c52`. The target branch now points at the merge commit. No squash, rebase, or force update was used.

**Scope closed:** E/V1 public CLI round-trip witness, including all-four-unit populated round-trip, selected-unit included-empty/excluded behavior, active Workspace schema-version and CardId identity conversion, `inspect` CLI coverage, clean-checkout provenance documentation, typed/keyed test projections, and fixture cleanup clarity. Production backup/restore code and workflow definitions were unchanged. F1–F5 review dispositions are recorded above.

**Final PR-head verification:** at PR head `c92692ac1aec2a53649e18e50c981f2d7bfa5c52`, [backend-tests run 51460470917](https://github.com/KodBena/LengYue/actions/runs/51460470917) passed (SQLite 998 passed, 3 skipped, 1 xfailed, 4 warnings; both CLI integration tests passed; PostgreSQL migration upgrade/downgrade passed), and [backend-mypy run 51460470809](https://github.com/KodBena/LengYue/actions/runs/51460470809) passed. The intermediate failed test runs and their corrections remain in the append-only review-remediation section above; no failed evidence was overwritten.

**Remaining work:** this closes E/V1 only. E/V2 and the distinct remaining F/G items remain outstanding under outer [PR #676](https://github.com/KodBena/LengYue/pull/676). No production defect class or new GDC was identified by E/V1 review remediation.


### 2026-12-24 — E/V2 focused transaction-policy regression selection

**Scope:** E/V2 only. E/V1 remains closed by the normal merge of PR #705; E/V3 remains satisfied by the existing backend workflow. F/G remain explicitly outside this subunit.

**Two-question reflex before implementation:**

1. **(a) Generalized verification failure:** a curated focused test selection can omit already-observed failure witnesses while still appearing to cover the corrected subsystem. No production/domain type is warranted for a test-selection omission. The appropriate contract is one checked-in focused command that names the prior-failure witnesses explicitly, with pytest node IDs rather than relying on incidental collection from a broad file or an undocumented local command. This is a verification-control correction, not evidence for a new runtime GDC.
2. **(b) Operational lapse:** the original Section A focused command was composed around the newly added export/schema/connection-policy files, without reconciling its selection against the four route regressions independently reproduced by Agent 3 and called out by Agent 2. The corrective selection is checked against that exact four-test set.

**Implementation:** on branch `feat/626-versioned-backup-restore-pr-v2-focused-test-selection`, created from exact feature head `a29a3378ef45d4e14e22576950f44ab8c385fd36`, commit `a6e17825d598280750feb7b2468e6b1cc5d46f88` adds a focused step to the existing `.github/workflows/backend-tests.yml`. It retains the original three focused files and explicitly selects:
- `test_mid_batch_failure_rolls_back_all_rows_and_counters`;
- `test_mid_batch_cross_tenant_parent_rolls_back`;
- `test_cross_tenant_parent_card_id_returns_404`; and
- `test_forests_query_game_source_ordinal_resolves_root_and_descendants`.

The step uses `python -m pytest -vv` so the CI log records each selected node. The existing full SQLite suite and separate PostgreSQL migration test remain unchanged; no workflow duplication or runtime code change was introduced.

**Closure statement:** invariant — every regression witness previously observed under the transaction-policy change is part of the checked-in focused verification selection. Quantification universe — the four named prior-failure tests in the two route modules, plus the original export/schema/connection-policy focused files. Denomination check — all four exact pytest node IDs are present in the workflow command, and the full suite still runs afterward. This is the concordance's enumerated V2 witness set; it does not claim that unrelated route or database behavior has been exhaustively proved.

**Verification pending:** no test result is claimed at this checkpoint. The isolated branch's exact-head backend workflow must demonstrate the focused selection, full SQLite suite, and PostgreSQL migration job. Any failure remains recorded as evidence and must be corrected before E/V2 closes. The command above is also the maintainer's direct rerun command from `backend/`.



### 2026-12-24 — E/V2 isolated subunit merged

**Merge:** [PR #706](https://github.com/KodBena/LengYue/pull/706) merged normally into `feat/626-versioned-backup-restore-pr` at merge commit `6bf474d072ece1bc918db54a5d666706cb92e03c`. First parent: prior feature HEAD `a29a3378ef45d4e14e22576950f44ab8c385fd36`. Second parent: subunit PR head `0c377605de38c8f479d192a448a921659a3524e4`. The two-commit subunit history was retained; no squash, rebase, or force update was used.

**Verification:** exact-head [backend workflow 51524402544](https://github.com/KodBena/LengYue/actions/runs/51524402544) passed. The SQLite job's dependency setup, focused transaction-policy regression selection, and full backend behavioral suite all completed successfully. The independent PostgreSQL migration upgrade/downgrade job also passed. All four concordance node IDs were explicitly included in the focused selection and executed by this run. No local run is claimed.

**Review disposition:** the reviewer returned a null/empty review with no actionable findings. There was no substantive review comment or thread to address; this is not recorded as an approval or as an independent technical verification.

**Closure statement:** invariant — every previously observed regression witness from the old SQLite transaction-policy failure is selected explicitly in the checked-in focused backend gate. Quantification universe — the four named route test IDs and three pre-existing focused test files. Denomination check — exact-head workflow passed the focused step, complete SQLite suite, and PostgreSQL migration job. E/V2 is complete.

**Remaining concordance work:** F1–F5 and G/R1 remain outstanding. G/R2's V3, V1 and B2 overlaps are complete; D2 remains coupled to F2 and is not considered done until the generated graph artifacts are refreshed and verified. The outer PR #676 remains open and draft as delivery to `main`.


### 2026-12-24 — F1: repair PR description repository links

**Two-question reflex:**

1. **(a) Generalized contract failure:** a repository-relative document path copied into a PR-description Markdown link can resolve relative to the GitHub host rather than the intended repository. The correct representation at this boundary is a canonical, fully qualified repository URL. Pinning the URL to a commit also makes the referenced operator procedure and worklog immutable for the life of this review record. This is a metadata-boundary contract, not a production-code defect, so no GDC is inferred.
2. **(b) Operational lapse:** the PR description was authored with relative link targets even though the review expressly required full repository URLs. The rendered destination was not checked in the actual PR context.

**Correction:** updated the live [PR #676](https://github.com/KodBena/LengYue/pull/676) description in place. Both operator-guide occurrences now target `https://github.com/KodBena/LengYue/blob/6f0b74c4f6d58ef3aa48e20b51bc21b60d77244f/docs/backup-restore.md`; the worklog link now targets `https://github.com/KodBena/LengYue/blob/6f0b74c4f6d58ef3aa48e20b51bc21b60d77244f/docs/worklog/2026-12-21-backup-restore-626.md`. The chosen ref is the then-current immutable feature-branch HEAD, not a moving branch name.

**Closure statement:** invariant — every repository document link in the PR description resolves to a fully qualified repository-and-commit URL. Quantification universe — the two operator-guide links and one worklog link cited by the concordance. Denomination check — all three link occurrences were replaced and re-read from the updated PR description; the two distinct destinations include the correct owner, repository, commit, and path. F1 is complete.

**Scope boundary:** no workflow, source, operator guide, worklog historical entry, or unrelated PR description content was changed. F2/D2, F3, F4, F5 and G/R1 remain separate.


### 2026-12-24 — F1 merged; F2 documentation graph regenerated

**F1 merge:** [PR #707](https://github.com/KodBena/LengYue/pull/707) merged normally into feat/626-versioned-backup-restore-pr at merge commit a2e9acaa0f7889ffa549be9714770f4baea0c1e9. First parent was the prior feature head 6f0b74c4f6d58ef3aa48e20b51bc21b60d77244f; second parent was the reviewed F1 branch head b2ffc30b14e6d5b43dc8961102135d4ac8aa8732. The branch history is preserved.

**F2 generator execution:** because the authoring environment cannot clone the repository or provide Graphviz, the existing generator was executed by an isolated GitHub Actions runner. It checked out the exact F1 source commit b2ffc30b14e6d5b43dc8961102135d4ac8aa8732, fetched full history, installed Graphviz, and ran node tools/doc-graph/generate.mjs. Exact run [51526902086](https://github.com/KodBena/LengYue/actions/runs/51526902086) succeeded. Runner-generated commit bd0fa42195b2039a2d090f5384787408d1e36511 is a child of the source commit, not a child of the temporary workflow branch.

The generator reported 555 nodes and 2,668 edges (2,268 resolved, 400 dangling, 0 ambiguous). The report classifies broken references and is advisory/report-only; the counts are not represented as a new gate or as a claim that 400 live documents are broken. The SVG is generated for local viewing but intentionally ignored and not committed. Only the machine-readable manifest, Markdown index, and Markdown report are tracked outputs.

**Transfer:** the three generated blob objects were applied to a clean tree based on F1 merge commit a2e9acaa0f7889ffa549be9714770f4baea0c1e9, producing F2 artifact commit 2c42dc272822694750a2a91256bd7eedf587ec36 on branch docs/626-backup-restore-f2-doc-graph-exact. No temporary workflow or helper script was copied into the remediation branch.

**Two-question reflex:**

1. **(a) Generalized contract failure:** a generated documentation projection can lag its source documents when it is committed independently of the generator that owns its structure. The contract is source manifest/prose → one authoritative generator → derived manifest/index/report. Those projections are not separately authored facts; docs/doc-graph.json is the canonical generated substrate and the Markdown views are projections. The generator's --check mode is the freshness witness. No new runtime/domain GDC is inferred from this derived-document staleness.
2. **(b) Operational lapse:** two documents had been added without invoking the repository's existing generator, leaving the three committed projections stale. The handoff did not require generation as part of the change sequence.

**F2 closure statement (initial exact-artifact check passed; post-worklog refresh pending):** invariant — the three tracked graph projections equal the output of tools/doc-graph/generate.mjs for the reviewed document tree. Quantification universe — the manifest JSON, human-readable graph index, and broken-reference report generated from the repository's documentation corpus. Denomination check — 555 nodes, 2,668 directed reference edges, 2,268 resolved, 400 dangling, zero ambiguous were reported by the exact-source run; the report remains advisory and not a gate. The worklog append above changes the source corpus, so F2 is not closed until a final generator run and --check are made against the complete F2 branch.



### 2026-12-24 — F2 exact-artifact freshness check and closeout checkpoint

The post-worklog generator run [51527512754](https://github.com/KodBena/LengYue/actions/runs/51527512754) succeeded against source commit `85658a2c1879e8635589c74f174524ab603d26aa`. It generated the graph outputs and committed them as `7d27e9d3c3cc585368ff999a190e0387a67c2e8f`, whose parent is that exact source commit.

The exact artifact HEAD then passed `node tools/doc-graph/generate.mjs --check` in [run 51527767425](https://github.com/KodBena/LengYue/actions/runs/51527767425). This confirms that the three tracked outputs matched a fresh execution at commit `7d27e9d3c3cc585368ff999a190e0387a67c2e8f`.

This worklog closeout checkpoint itself changes a Markdown document in the graph corpus. Therefore it is not misrepresented as already covered by run 51527767425: a final regeneration and exact-head `--check` are required after this append. The final run evidence will be added to the PR #676 ledger and F2 PR body, with no further worklog edit after that check.



### 2026-12-24 — F3 source-header audit and two-question assessment (before edits)

**Scope:** concordance F3/D3 only. Read ADR-0006 in full, including its generated-file exception and the statement that source-file pathnames are relative to the subproject root. The correction will not sweep existing files that predate #676; it is bounded to the files newly introduced by this PR.

**Evidence and quantification:** a strict AST audit ran in [Actions run 51528105926](https://github.com/KodBena/LengYue/actions/runs/51528105926) against the exact post-F2 source tree. It compared newly-added backend .py paths with main at `cb0e115b63add2b56a3bc933eebe51db534d48e0`, excluding package __init__.py files, Alembic migration templates and the vendored backend/qeubo tree. It considered 57 new files. The audit found 34 incomplete first-path/license declarations. One of those is the generator-produced `backend/domain/workspace_document_models.py`, which is exempt under ADR-0006's generated-file exception and must not be hand-edited. The remaining 33 hand-authored files require corrections: 28 have a valid per-file license but no correct subproject-relative first path; five lack both the correct first path and the per-file license.

**The 33 in-scope corrections:**

- Domain: `backend/domain/backup_restore.py`, `backend/domain/card_source.py`, `backend/domain/workspace_card_ids.py`, `backend/domain/workspace_document_contract.py`, `backend/domain/workspace_document_path_contract.py`, `backend/domain/workspace_schema_version.py`.
- Repositories: `backend/repositories/backup_export_repository.py`, `backend/repositories/normalized_position_repository.py`, `backend/repositories/workspace_document_contract_repository.py`.
- Scripts: `backend/scripts/backup_restore.py`, `backend/scripts/benchmark_workspace_card_id_transforms.py`, `backend/scripts/check_mypy_allowlist.py`, `backend/scripts/generate_workspace_document_models.py`, `backend/scripts/read_workspace_schema_version.py`.
- Integration tests: `backend/tests/integration/repositories/test_backup_export_repository.py`, `backend/tests/integration/repositories/test_backup_restore_repository.py`, `backend/tests/integration/repositories/test_display_counters_restore.py`, `backend/tests/integration/repositories/test_normalized_position_repository.py`, `backend/tests/integration/test_database_connection_policy.py`, `backend/tests/integration/test_migration_portability_postgres.py`, `backend/tests/integration/test_workspace_schema_version_wrapper.py`.
- Unit tests: `backend/tests/unit/domain/test_backup_archive.py`, `backend/tests/unit/domain/test_backup_restore.py`, `backend/tests/unit/domain/test_card_source.py`, `backend/tests/unit/domain/test_json_types.py`, `backend/tests/unit/domain/test_mypy_allowlist.py`, `backend/tests/unit/domain/test_workspace_card_ids.py`, `backend/tests/unit/domain/test_workspace_document_contract.py`, `backend/tests/unit/domain/test_workspace_document_model_generation.py`, `backend/tests/unit/domain/test_workspace_schema_version.py`, `backend/tests/unit/repositories/test_workspace_document_contract_repository.py`, `backend/tests/unit/test_backup_archive_io.py`, `backend/tests/unit/test_backup_restore_cli.py`.

**Two-question reflex:**

1. **(a) Generalized contract failure:** a source module may exist without a self-locating, correctly rooted pathname and per-file license declaration. More generally, source files can be structurally incomplete with respect to the file-level metadata contract that lets them stand alone when copied, reviewed or vendored. The file-level contract is not a runtime domain type: it is an ordered module-header schema of subproject-relative path, purpose and license. The current advisory path-presence checker measures only a subset; it does not validate the license line or reject a wrong `backend/` prefix. The exact boundary witness for this remediation is AST extraction of the module docstring and equality against the relative path plus the required license declaration. No runtime type change is warranted.
2. **(b) Operational lapse:** newly introduced files were authored with mixed conventions; some omitted the header entirely, others carried a repo-root/backend-prefixed path or a purpose-only docstring. The existing advisory presence checker did not catch the license and root-relative parts, and the final authoring/review pass did not compare each new module against ADR-0006's complete three-part shape.

**Planned correction:** preserve each file's existing purpose statement and body; insert or correct only the first docstring line to the exact path relative to backend/, and add the exact Public Domain license line where absent. Do not alter runtime code, signatures, test behavior, generated files, or existing files outside this new-file set.

**Closure statement (header edits implemented; full PR CI pending):** invariant — every newly-added hand-authored backend Python source file in the quantified #676 diff has a module docstring whose first content is its backend-relative pathname, followed by its existing purpose statement, and ending with the per-file Unlicense declaration. Quantification universe — the 57 newly-added non-exempt Python paths, minus the one generated Workspace-model file; 33 files require repair, with 28 path-only corrections and five path-plus-license additions. Denomination check — post-edit AST audit must report zero incomplete headers over the same universe; the full backend CI and strict-mypy workflow must remain green on the exact PR head.



### 2026-12-24 — F3 ADR-0006 source-header correction and audit

**Implementation:** commit `9f4d1ad6f2041999065e3bf36d37b0169a0bdd42` updates exactly the 33 hand-authored files enumerated in the pre-edit F3 entry. Each module docstring now begins with the exact pathname relative to the backend subproject root, preserves the existing purpose text, and ends with the per-file Public Domain (The Unlicense) declaration. The five files that lacked a license statement received the declaration; the other 28 received a missing/corrected path line. No runtime source, public signature, test assertion, behavior or generated output changed. The generator-produced `backend/domain/workspace_document_models.py` was deliberately not hand-edited.

**Post-edit verification:** [Actions run 51528917814](https://github.com/KodBena/LengYue/actions/runs/51528917814) checked out the exact implementation commit, recalculated the new-file set against main, parsed each Python module with the AST, and required the first non-empty module-docstring line to equal its backend-relative path and its last non-empty line to carry the required Unlicense declaration. Result: **56 new hand-authored, non-exempt Python files; 0 incomplete headers**. The one generated model file was excluded under ADR-0006. This is the same strict predicate used before implementation; it is not merely the advisory path-substring checker.

**Closure statement:** invariant — every newly added hand-authored Python module in the quantified #676 diff carries the correct backend-relative path, purpose and per-file license in its module header. Quantification universe — 57 newly-added non-exempt paths identified against main; one generated Workspace-model file excluded by ADR-0006, leaving 56 hand-authored files. Denomination check — 33 corrections were made; the exact-head post-edit audit found 0 incomplete headers among all 56. This discharges the source-header content requirement. Full backend behavior and strict-mypy workflows are still required on the isolated PR head; no code-test result is claimed by this audit.



### 2026-12-24 — F4 worklog handoff correction

**Finding:** the latest `Resume here` text described the F3 branch, but the file-level metadata still named the E/V2 branch and its older starting revision. That made the handoff internally inconsistent and failed the requirement that the execution record identify its current branch and provenance.

**Two-question reflex:**

1. **(a) Generalized handoff contract:** a resumable execution record must bind its status text to one exact repository, branch, starting revision, latest verified HEAD, relevant PRs, current contracts, evidence, remaining risks, and executable next steps. A stale branch identity makes an otherwise detailed handoff ambiguous. This is a process/document contract rather than a runtime domain invariant; a structured, consistently refreshed handoff schema is the corrective discipline. No runtime GDC is inferred.
2. **(b) Operational lapse:** the Resume section had been updated as the branch advanced, but the worklog's top-level Branch/Base metadata was not updated at the same time. There was no final cross-check between the top matter and Resume before the checkpoint was committed.

**Correction:** refreshed the top matter and Resume block together. The top matter now records the exact F4 branch and F3 starting revision, plus the outer delivery target `main` and its exact base. The Resume names all current PRs, implementation heads, exact verification runs, measured test baseline, inherited frontend failure and its matching mainline evidence, product invariants, unresolved obligations, commands and paths, and next concrete steps. Historical entries remain append-only; only the designated current Resume and top metadata were refreshed.

**Closure statement:** invariant — top-level provenance and Resume describe the same current execution branch and exact starting revision, while preserving the outer delivery branch/base. Quantification universe — the worklog's two current metadata locations and all Resume fields required by AGENTS.md §Session continuity worklogs. Denomination check — repository, active branch, exact branch base/start SHA, outer target/main base, latest implementation and verification heads, relevant PRs, contracts, evidence, unresolved risks, next steps, commands and paths are now present and internally consistent. F4 is complete on this branch; no production code or new GDC was created.



### 2026-12-24 — F5 generalized-defect records and outward-survey graph

**Finding:** D5 required one canonical GDC record for each confirmed generalized class, with an outward survey. The first filing pass had created #675 for SQLite referential integrity and #677 for the exported literal, but it had not represented every minimum class as a distinct institutional record. Later #679 had already become the canonical silent-detachment tracker. Reusing #675 or #677 for unrelated classes would collapse distinct invariants and produce ambiguous closure criteria.

**Two-question reflex for the F5 omission:**

1. **(a) Type/contract:** a confirmed generalized class needs one canonical, independently falsifiable GDC record with an invariant, triggering witness, typed contract that forecloses the class, the two-question reflex, scoped outward survey, and closure statement. A concrete PR or a comment in a neighboring tracker is not a substitute for that canonical artifact.
2. **(b) Operational lapse:** the initial filing pass created only the then-recognized SQLite referential-integrity tracker and exported-literal tracker. Review comments and later remediation established further classes, but the coordinator pass did not reconcile every concordance finding against the canonical GDC inventory before claiming the issue-recording work complete.

**Canonical mapping for the minimum F5 set:**

| Concordance class | Canonical GDC | Relationship |
| --- | --- | --- |
| Repair migration against dirty legacy data | [#712](https://github.com/KodBena/LengYue/issues/712) | New: migration source-state/reconciliation/destination ordering; related to #675 and #699, distinct invariant. |
| Global transaction policy | [#713](https://github.com/KodBena/LengYue/issues/713) | New: operation-owned snapshot transaction semantics; related to #675 connection policy, distinct invariant. |
| Rebinding by database-local ID | [#714](https://github.com/KodBena/LengYue/issues/714) | New: portable identity must differ from target-local surrogate keys; distinct from #679 missing-target handling. |
| Silent detachment on required target miss | [#679](https://github.com/KodBena/LengYue/issues/679) | Existing canonical GDC retained open; not duplicated. |
| Hand-mirrored Workspace document shape | [#715](https://github.com/KodBena/LengYue/issues/715) | New: one structural contract and derived traversals; distinct from #677 exported literal and #681 parser duplication. |

**Additional canonical records preserved:** #675 (SQLite referential integrity), #677 (exported load-bearing literal), #678 (union discriminators), #680 (validated archive capability), #681 (shared parser), #682 (atomic keyed persistence), #683 (closed literal boundary), #684 (archive resource budget), #699 (dialect DDL semantics), and #703 (module responsibility). #571 remains the umbrella structural audit. None is closed or repurposed by F5.

**New issue records:** [#712](https://github.com/KodBena/LengYue/issues/712), [#713](https://github.com/KodBena/LengYue/issues/713), [#714](https://github.com/KodBena/LengYue/issues/714), and [#715](https://github.com/KodBena/LengYue/issues/715). Each has the generalized-defect-class label and records its invariant, generalized failure class, triggering witness, type/contract answer, operational lapse, outward survey, explicit unexamined scope, closure statement, and permanent-tracker lifecycle.

**Cross-links appended:** comments were added to existing #675, #677 and #679 and to each new issue. The comments connect the new records to umbrella audit #571, concrete PR #676, and related but distinct records (#699, #680, #681, etc.). Earlier issue bodies were not rewritten; the graph is extended through append-only comments.

**Outward-survey limits:** the four new issue bodies distinguish confirmed surfaces, disconfirmed candidates in the current #676 implementation, and unexamined adjacent surfaces:
- #712 does not claim the seven pre-Alembic direct-engine bootstrap scripts identified under #675 have been surveyed for legacy repair semantics.
- #713 does not claim every SQLAlchemy engine or direct DBAPI construction path in every subproject was audited.
- #714 does not claim every import/export format outside the #626 archive was surveyed.
- #715 does not claim every persisted JSON or cross-language document contract outside the active GlobalStore Workspace was surveyed.
No candidate outside these quantified surfaces is silently counted as clean.

**Closure statement:** invariant — every minimum confirmed F5 generalized class has one canonical, labeled GDC record with a scoped outward survey, and related records are cross-linked without collapsing their distinct invariants. Quantification universe — the five minimum concordance classes and their current repository surfaces, plus the already-existing #675/#677 records and later C/D GDCs relevant to #676. Denomination check — four new issues were created (#712–#715); the fifth minimum class reuses existing #679; issue comments connect all four new records to #571 and #676 and connect the new classes to #675/#677/#679 where relevant. F5 issue creation and cross-linking are complete; the permanent GDCs remain open.


### 2026-12-24 — G/R1 per-record restore query investigation and pre-edit contract

**Finding:** the first-round Agent 3 review and the second-round concordance identify an N+1 persistence pattern: `restore_cards` inserts Cards and CardSource rows per snapshot, resolves tag IDs with a SELECT for each tag occurrence (and inserts absent tags per occurrence), and creates CardTag links one at a time. `restore_library` inserts each game-source row independently and reattaches existing Library-root CardSource rows with one UPDATE per root. The current `position_id_for_snapshot` also invokes the C6 normalized-position owner once per snapshot. This is a query-amplification class, not merely a slow line.

**Two-question reflex (recorded before implementation):**

1. **(a) Type/contract:** the general class is a collection-valued persistence operation represented as per-record database calls. A restore unit is already a validated aggregate; its adapter should project that aggregate into typed batch rows, execute the batch through the owner of the relevant table family, and map all generated IDs by stable identity. For tag IDs, the type contract is a total mapping from the requested set of names to their database IDs after conflict-safe insertion and a set lookup. For normalized positions, extend the existing C6 atomic owner to accept a collection of already validated `CanonicalPosition` values and return all content-hash-to-ID associations in the same persistence boundary; this preserves the C6 conflict/RETURNING guarantee inside a stable restore snapshot. No mapping may assume SQL RETURNING preserves input order.
2. **(b) Operational lapse:** implementation translated each archive object directly into one or more statements in Python loops; the existing bulk tag write path in `CardRepository.attach_tags` was not extracted as a shared tag identity owner, so restore duplicated a slower per-tag lookup/write sequence.

**Outward survey of the triggering persistence surface:** current source files were inspected:
- `backend/repositories/backup_restore_cards.py`: per-item Card insert with RETURNING, per-item CardSource insert, per-tag SELECT and optional tag insert, per-association CardTag insert.
- `backend/repositories/backup_restore_library.py`: per-item game_source insert; per-existing-root CardSource update.
- `backend/repositories/backup_restore_support.py`: per-snapshot delegation to the C6 normalized-position get-or-create owner.
- `backend/repositories/card_repository.py`: an existing four-step batched tag path (lookup existing names, bulk insert missing names, lookup current links, bulk insert missing associations); reuse this instead of introducing a parallel tag writer.
- `backend/repositories/normalized_position_repository.py`: C6 sole atomic conflict-returning owner; extend this owner for batch resolution.

The named universe is the Cards/Library restore adapters and the two shared persistence owners above. No claim is made here that every repository method in the application has been surveyed for N+1 query patterns.

**Planned correction, before edits:** materialize typed Card/Game/Source/Association rows; use SQLAlchemy's executemany/insert-many-values APIs for batch writes, allowing the dialect layer to page bulk RETURNING statements; resolve Card IDs by returned `public_id`, game IDs by returned `client_game_id`, position IDs by returned content hash, and tag IDs by tag name. Use conflict-safe insert semantics for global unique tag names and one bounded set lookup; reuse the new helper from `CardRepository.attach_tags`. Batch preserve-existing root-link updates as an executemany operation. Keep source relationship plans, transaction capability, preflight ordering, per-tenant filters and counter owner unchanged.

**Closure statement (pending implementation):**
- **Invariant:** restore adapters do not issue a database round-trip per Card, Library game, CardSource, CardTag or tag-name occurrence; generated identifiers are correlated by stable identity, and every batch resolves completely before dependent writes proceed.
- **Quantification universe:** Cards, CardSource, CardTag, Library game-source rows, preserved Library-root source updates, tag ID resolution, and the shared normalized-position get-or-create path used by Cards/Library restore.
- **Denomination check:** post-change SQL event instrumentation must show batch execution counts independent of the number of rows for an in-range fixture; the tag-name set is resolved with one conflict-safe batch insert and one bounded SELECT; position hashes are resolved through the shared atomic batch owner; all restored stable identities and relationships match the archive. The full SQLite suite, PostgreSQL migration/restore coverage and strict mypy must pass on the exact branch head.



### 2026-12-24 — G/R1 batched persistence implementation and exact-head verification

**Implementation:** the initial per-record SQL loops were replaced by batch persistence owners and typed row projections:

- `backend/repositories/normalized_position_repository.py`: added `get_or_create_normalized_positions`, which accepts `CanonicalPosition` values, deduplicates by content hash, refuses conflicting canonical content for the same hash, performs dialect-specific conflict-returning batch upsert, checks returned rows, and returns an immutable content-hash-to-ID mapping. The existing single-position function delegates to the batch owner.
- `backend/repositories/tag_repository.py`: added the shared tag identity owner. It deduplicates requested names and uses a dialect-specific conflict-safe no-op upsert with `RETURNING id, name`. The mapping is built by returned name, never row position, and missing/duplicate/unrequested results fail closed. No per-tag SELECT is issued; this also avoids a separate read-after-conflict lookup that could be invisible in a PostgreSQL REPEATABLE READ snapshot.
- `backend/repositories/card_repository.py`: `CardRepository.attach_tags` now uses the shared tag identity owner and keeps its idempotent bulk CardTag-link insertion.
- `backend/repositories/backup_restore_support.py`: snapshot positions are resolved as a collection; the snapshot-to-ID function is now a pure lookup into the validated mapping and rejects a missing hash.
- `backend/repositories/backup_restore_cards.py`: Cards are inserted in a typed batch with `RETURNING id, public_id`; CardSource rows are inserted in one batch; unique tag names are resolved through the shared owner; CardTag links are inserted in one batch. The returned Card IDs are keyed by stable public UUID and exact set coverage is required.
- `backend/repositories/backup_restore_library.py`: game-source rows are inserted in a typed batch with `RETURNING id, client_game_id`; existing CardSource Library-root links are updated via one executemany operation. Game IDs are keyed by stable client-game UUID and exact set coverage is required.
- `backend/tests/integration/repositories/test_backup_restore_repository.py`: added a SQLAlchemy `before_cursor_execute` execution-count witness using a dedicated temporary **file-backed SQLite database**, 24 Cards, 12 Library games, repeated and distinct tags (including an existing global tag), and shared normalized positions. It checks set-based executions for Card, CardSource, CardTag, Library game-source, root-link updates, normalized-position resolution, and absence of tag-name SELECTs; it verifies the restored source, tag, game, and position relationships by stable identities.

**Two-question reflex:** the pre-edit entry records the generalized class and operational lapse. During implementation, two contract refinements were made:
1. Tag IDs are returned directly by the no-op conflict upsert, rather than issuing one SELECT per name or a follow-up set SELECT. This gives one total identity map from the same statement and avoids relying on visibility of a concurrent conflicting row inside the restore snapshot.
2. The integration witness owns a file-backed DB rather than using the shared in-memory integration fixture. This aligns its execution mode with the persistent SQLite backup/restore path.

**Failed test-oracle runs and correction:** early CI executions found that the new query-count helper used `startswith("insert into card")`, which also matched the `card_source` and `card_tag` tables. This made a correct one-Card-batch / one-CardSource-batch / one-CardTag-batch result appear as three Card inserts. The source implementation was not changed to satisfy that false count. The helper now requires the exact table boundary `insert into {table} (`, and the assertion requires one Card insert execution. The failed exact-head runs remain visible: [51532251118](https://github.com/KodBena/LengYue/actions/runs/51532251118), [51532479013](https://github.com/KodBena/LengYue/actions/runs/51532479013), and [51532654019](https://github.com/KodBena/LengYue/actions/runs/51532654019). They are retained as historical test-oracle failures; no failed evidence was overwritten.

**Exact-head verification at implementation HEAD `e0a2791cbb0b676237412c992b567b4855196c67`:**
- [backend-tests 51533145520](https://github.com/KodBena/LengYue/actions/runs/51533145520) — passed. SQLite suite: **999 passed, 3 skipped, 1 xfailed, 4 warnings in 19.70s**; the new batch persistence test is explicitly PASSED. PostgreSQL 16 migration upgrade/downgrade job: **2 passed**.
- [backend-mypy 51533145535](https://github.com/KodBena/LengYue/actions/runs/51533145535) — passed, including generated model freshness, allowlist integrity, and strict mypy.
- This is the implementation-head verification. The worklog append itself changes the branch head; the final docs-only descendant must rerun the same workflows before PR #717 is marked ready and this unit is closed.

**Closure statement (implementation present; final docs-head rerun pending):**
- **Invariant:** collection-valued restore persistence is performed through batch owners; no Card, Library game, CardSource, CardTag or tag-name occurrence causes its own SQL persistence round-trip. All generated IDs are mapped by stable domain identity and batch result closure is checked before dependent writes proceed.
- **Quantification universe:** Cards, CardSource, CardTag, Library game-source rows, preserved Library-root source updates, tag identity resolution, normalized-position identity resolution, and `CardRepository.attach_tags` reuse.
- **Denomination check:** the file-backed fixture uses 24 Cards and 12 Library games. The exact SQL execution-count witness passed on implementation head `e0a2791c`; the full SQLite suite, PostgreSQL migration upgrade/downgrade, and strict mypy also passed. No wall-time or total-memory bound is claimed. Final docs-only PR head rerun remains required.




### 2026-12-24 — PR #717 findings: operation-scoped tag resolution and snapshot retry

**Review findings confirmed:** all three observations supplied against PR #717 head `c3845db2` were reproduced from the source. The `attach_tags` docstring described a different SQL strategy from its callee; ordinary tag attachment used the restore-oriented no-op conflict UPDATE for every requested existing global tag; and `row.name not in unique_names` performed tuple membership for every returned row.

**Two-question reflex and two generalizations:**

1. **(a) Vertical generalization — defect class and type:** the failure class is *transaction-specific persistence semantics erased at a shared repository boundary*. A helper that needs a stable restore snapshot was exposed as an ordinary `AsyncSession` operation and reused by a request-scoped caller. The operation's isolation precondition was not carried by its parameter type. The type correction is two distinct contracts: ordinary tag resolution accepts `AsyncSession`; restore-only tag resolution requires `RestoreTransactionSession`, the existing `NewType` capability minted only by `restore_transaction`. Existing global tags are never updated to manufacture visibility.
2. **(a) Horizontal generalization — underlying structural relation:** a persistence collaborator's effect policy depends on a property of the caller's transaction, but that property is absent from the capability in its signature. The homeomorphic risk is any shared repository helper whose SQL semantics, retry discipline, or locking behavior changes with an ambient transaction precondition that its input type does not express. Reuse must preserve the operation's capability, not erase it.
3. **(b) Operational lapse:** the initial G/R1 implementation consolidated two callers around a shared helper because their output mapping was the same, without checking that their isolation contracts differed. The SQLite execution-count witness did not exercise PostgreSQL statement snapshots, the PostgreSQL CI job tested migrations but not the new tag path, and the stale docstring was not reconciled against emitted SQL.

**Corrected implementation:**

- `backend/repositories/tag_repository.py`: ordinary `get_or_create_tag_ids(AsyncSession, names)` now performs paged `INSERT ... ON CONFLICT DO NOTHING`, followed by bounded, paged set SELECTs. Under PostgreSQL READ COMMITTED, the SELECT statement sees a concurrent insertion winner after the conflicting INSERT completes. Existing tag rows are not updated. The helper materializes `requested_names = set(names)` once and reuses it for returned-row membership and missing-name closure; validation is O(N) expected time, not O(N²).
- The restore-only `get_or_create_tag_ids_for_restore(RestoreTransactionSession, names)` first resolves names already visible in the restore snapshot, inserts only names missing from that snapshot using `ON CONFLICT DO NOTHING ... RETURNING`, and refuses an incomplete mapping. It does not claim `RETURNING` can expose a concurrently-created row outside a PostgreSQL REPEATABLE READ snapshot.
- `RetryableSnapshotConflict` represents an incomplete snapshot mapping. `run_restore_transaction` owns the entire target-dependent restore callback (target/schema reads, relationship preflights, and writes) and retries the complete operation in a fresh session/snapshot, up to three attempts. It retries PostgreSQL SQLSTATE `40001`, SQLite `SQLITE_BUSY_SNAPSHOT`, and the explicit incomplete-snapshot condition; it does not retry only the failed statement. Exhaustion fails loudly.
- `backend/repositories/backup_restore_cards.py` calls only the restore-capability resolver. `CardRepository.attach_tags` uses the ordinary non-updating resolver. Its docstring now describes the actual SQL contract.
- The initial G/R1 implementation entry above is preserved as historical evidence. Its `DO UPDATE ... RETURNING`/no-follow-up-SELECT tag design and its claim that it solved REPEATABLE READ conflict visibility are superseded by this correction.

**Outward survey of the implicated structure:** inspected the only two current callers of the shared tag identity owner (`CardRepository.attach_tags` and Cards restore), the tag-table owner, the restore transaction capability, the database snapshot boundary, and the public restore executor. The helper split is now reflected in typed signatures and the operation callback. The PostgreSQL witness below exercises both READ COMMITTED attachment and the REPEATABLE READ restore path. This is not a claim that every direct tag-table writer or every transaction policy in the repository has been exhaustively audited; those surfaces remain outside this #717 correction's named universe. The concrete instance is appended to permanent GDC [#713](https://github.com/KodBena/LengYue/issues/713) in comment [#8025198364](https://github.com/KodBena/LengYue/issues/713#issuecomment-8025198364).

**Regression witnesses added/updated:**

- `test_attach_tags_does_not_update_existing_global_tag_rows` captures the SQL generated by ordinary attachment and asserts `ON CONFLICT DO NOTHING` with no `DO UPDATE`.
- `test_tag_identity_resolution_deduplicates_and_pages_sqlite_parameters` verifies 1,001 distinct names plus duplicates resolve to a total identity mapping across parameter pages.
- The file-backed 24-Card / 12-Library-game restore query witness now asserts one bounded snapshot tag SELECT, one missing-only `DO NOTHING` insert batch, and no conflict UPDATE; it continues verifying stable Card/game/position/tag identities and relationships.
- `test_repeatable_read_restore_replays_after_concurrent_tag_creation` uses a private PostgreSQL schema in the dedicated `lengyue_test` database. It deterministically holds an uncommitted READ COMMITTED tag insert while the ordinary resolver attempts the same name, then proves the ordinary resolver sees the winner after commit. It next establishes a REPEATABLE READ restore snapshot, commits a competing tag insertion from another session, and proves the restore callback is replayed with a fresh snapshot and resolves the winner on attempt two. PostgreSQL's expected `40001` serialization failure was observed in the server log and handled by the full-transaction retry.
- The PostgreSQL 16 job now runs this concurrency witness alongside the migration upgrade/downgrade witness.

**Test-oracle correction:** an intermediate run failed because the query-count assertion searched for the literal substring `" from tag "`, while SQLAlchemy emitted a newline between `FROM tag` and `WHERE`. The lookup itself was present; the oracle failed to normalize SQL whitespace. The capture now normalizes all SQL whitespace before assertions. The failed run is retained: [backend-tests 51539821903](https://github.com/KodBena/LengYue/actions/runs/51539821903). This is distinct from the earlier insert-table-prefix false match recorded above; neither failure was hidden or waived.

**Exact code-head verification — `51ddb79a94427e43f015bc71c7cbc1c4a1e6de32`:**

- [backend-tests run 51540307967](https://github.com/KodBena/LengYue/actions/runs/51540307967) — passed. SQLite behavioral suite: **1,001 passed, 4 skipped, 1 xfailed, 4 warnings in 19.66s**. PostgreSQL 16.16 job: **3 passed**, including the READ COMMITTED concurrent-winner test, the REPEATABLE READ complete-restore retry test, and migration upgrade/downgrade.
- [backend-mypy run 51540307960](https://github.com/KodBena/LengYue/actions/runs/51540307960) — passed, including strict mypy.
- Earlier failed/cancelled runs remain in Actions history. The exact-head results above are the passing evidence; they do not erase those attempts.

**Closure statement:**

- **Invariant:** ordinary tag attachment does not update existing globally-shared tag rows; restore tag resolution requires the typed stable-snapshot capability; all requested tag names map to IDs or fail closed; a concurrent winner outside the snapshot causes the entire restore operation to restart with a fresh snapshot; result-set membership is set-based.
- **Quantification universe:** `get_or_create_tag_ids`, `get_or_create_tag_ids_for_restore`, `CardRepository.attach_tags`, Cards restore's tag association path, `RestoreTransactionSession`, `run_restore_transaction`, and their SQLite/PostgreSQL test witnesses.
- **Denomination check:** SQL capture proves no conflict UPDATE in ordinary attachment; the 1,001-name SQLite test proves paged complete mapping; the restore witness proves snapshot SELECT plus missing-only DO NOTHING batch; PostgreSQL 16.16 proves ordinary concurrent-winner visibility and full restore replay after a snapshot conflict; exact-head SQLite, PostgreSQL, and strict-mypy CI all pass. No wall-time, memory, or repository-wide tag-writer claim is made.

**Remaining documentation obligation:** the generated documentation graph has not yet been regenerated after this worklog append. Earlier F2/F4 graph checks are historical exact-head results only; the graph must not be described as fresh until the generator is rerun against the final full-history branch and `--check` passes.


### 2026-12-24 — final documentation graph refresh completed after G/R1

After the corrective G/R1 worklog entry, the documentation graph was regenerated using full Git history and Graphviz. The temporary generator runner pushed the generated projection commit `cb49bcf10aa8cea49e6fea2194cd26c2e2a71d9f` to the G/R1 branch. The tracked graph reports **555 nodes, 2,669 directed edges (2,269 resolved, 400 dangling, zero ambiguous)**. The SVG remains generated/ignored and was not committed.

The exact committed graph then passed `node tools/doc-graph/generate.mjs --check` at the same commit in [run 51541834120](https://github.com/KodBena/LengYue/actions/runs/51541834120). This closes the final post-worklog graph freshness obligation; the earlier F2/F4 checks remain historical evidence for their respective earlier heads.


### 2026-12-24 — PR #717 review comment 8026723842 remediation

**Review scope:** the follow-up review comment [#8026723842](https://github.com/KodBena/LengYue/pull/717#issuecomment-8026723842) identified seven defects/regressions. All seven have concrete implementation and regression witnesses on PR #717. The changes are in code head `fe4978a1bda13c318d15a028bc80922a73462aab`; no merge was performed.

**Findings and corrections:**

1. **Ordinary tag attachment was not read-only for existing names.** `get_or_create_tag_ids(AsyncSession, names)` now SELECTs existing tags first, returns without a write when all names exist, inserts only names missing from that read with conflict-safe RETURNING, and SELECTs only unresolved names to see a concurrent winner. The restore-specific resolver remains a distinct `RestoreTransactionSession` operation; it does not pretend a fixed snapshot can see a later commit.
2. **Restore retries had no backoff or operator-visible diagnostic.** `run_restore_transaction` now logs the closed retry reason and next attempt, then applies bounded exponential backoff with jitter before replaying the complete callback in a fresh session/snapshot.
3. **PostgreSQL deadlocks were omitted.** SQLSTATE `40P01` joins `40001`, SQLite `SQLITE_BUSY_SNAPSHOT`, and explicit `RetryableSnapshotConflict` as a closed transient retry set. Other DBAPI failures still propagate without retry. A deadlock test verifies the second attempt, jittered delay boundary, and warning.
4. **Cards restore had an unpaged public-ID preflight.** A shared validated `SQLiteInParameterPage[T]` boundary fixes page size at 900 bind values and is now used by tag lookups, Cards restore public-ID ownership preflight, and ordinary Card tag-link lookup. The CardTag write uses executemany, so the large association set is not lowered into one parameter-heavy multi-VALUES statement.
5. **Batch persistence weakened row-level diagnostics.** Cards and Library game-source inserts still use batched RETURNING on the success path, but each batch is enclosed by a savepoint. On IntegrityError only, a typed diagnostic receives the batch rows plus a required stable-identity projection. It returns either `IsolatedBatchIntegrityFailure[Identity]` or `UnisolatedBatchIntegrityFailure[Identity]`. Rolled-back prefix probes locate the first failing row in logarithmic probe executions; if the full failure does not reproduce, the result carries a bounded identity sample. Mapping-closure errors also include stable-ID samples.
6. **SQL-count tests encoded SQL rendering and a one-page fixture.** Query instrumentation now classifies compiled SQLAlchemy `Insert`, `Update`, and `Select` nodes by table identity, counts DBAPI executions, and derives an upper bound from dialect insertmanyvalues pagination metadata. The PostgreSQL concurrency listener also recognizes a typed `Insert`; ordinary existing-tag behavior is proved with a trigger that rejects any attempted write.
7. **Restore-only tag paging had no large witness.** The restore resolver now has an 1,801-name SQLite integration witness that exercises multiple SELECT pages, multiple INSERT RETURNING pages, duplicate requested names, cross-page name/ID correlation, and stable identity on a second read. Separate 1,001-name witnesses cover ordinary attachment and the restore public-ID preflight.

**Two-question reflex:**

- **(a) Generalized defect classes and foreclosing types/contracts:**
  - Transaction semantics erased at a shared persistence boundary: ordinary callers require the non-updating `AsyncSession` resolver; snapshot restore requires the branded `RestoreTransactionSession`; only the full-operation owner applies retry policy. `RestoreRetryReason` is a closed enum, so unrelated database failures do not enter the retry path.
  - Unbounded collection lowered to a bind-parameter list: `SQLiteInParameterPage[T]` is immutable, non-empty, and refuses values over the shared cap; repository queries consume that page instead of the original arbitrary collection.
  - Batch write loses stable archive-row attribution: typed batch rows require `public_id` / `client_game_id`, the diagnostic requires an identity projection, and its result is a two-variant generic type that cannot confuse an isolated row with an unisolated batch.
  - Persistence tests assert compiler presentation instead of operation semantics: the oracle is a compiled SQLAlchemy statement/table classification plus a dialect-derived execution bound, while read-only behavior is checked via database effect.
- **(b) Operational lapses:** the no-op upsert designed for snapshot visibility was reused in the ordinary request path without preserving its all-existing read-only fast path; retry behavior was tested without a competing writer that remained active long enough to make immediate retries meaningful; deadlock classification was absent; the initial tag-only paging helper was not followed by an outward query survey of the same restore/attachment surfaces; the batching refactor carried forward successful identity correlation but not failure attribution; and SQL-text assertions were adjusted after false failures rather than replaced by a semantic oracle.

**Outward survey and limits:**

- **Transaction/tag surface confirmed:** `get_or_create_tag_ids`, `get_or_create_tag_ids_for_restore`, `CardRepository.attach_tags`, and `run_restore_transaction`, including the existing PostgreSQL snapshot/concurrency witness.
- **Collection predicate surface confirmed:** the shared tag resolver, Cards restore's public-ID preflight, and CardRepository's CardTag-link lookup use bounded pages. The inspected `backup_restore_analysis.py`, `backup_restore_roots.py`, `backup_restore_workspace.py`, `backup_restore_support.py`, and `backup_restore_library.py` contained no additional collection-valued `IN` predicate at the reviewed PR head. Other repository/service queries remain unexamined; no repository-wide `IN` audit is claimed.
- **Batch failure surface confirmed:** Cards `public_id` and Library game-source `client_game_id` batch insert paths. Association batches, normalized-position batches, and other bulk persistence owners remain unexamined by this tracker.
- **Test-oracle surface confirmed:** `test_backup_restore_repository.py`, `test_card_repository.py`, and `test_tag_repository_postgres.py` were corrected. Other test suites that inspect rendered SQL remain unexamined.

**Canonical issue graph / institutional record:**

- Existing transaction-scope GDC [#713](https://github.com/KodBena/LengYue/issues/713) remains open. This review's ordinary-tag, backoff, and deadlock findings were appended there in [comment #8027125136](https://github.com/KodBena/LengYue/issues/713#issuecomment-8027125136).
- New permanent GDC trackers: [#720 — SQLite-bound collection predicates must carry a bounded parameter-page contract](https://github.com/KodBena/LengYue/issues/720); [#721 — Batch restore failures must retain stable archive-row attribution](https://github.com/KodBena/LengYue/issues/721); [#722 — Persistence tests must classify SQL operations instead of parsing rendered SQL](https://github.com/KodBena/LengYue/issues/722).
- These are generalized-defect trackers and remain open after the concrete PR #717 remediation. They explicitly preserve the unexamined surfaces and do not claim a repository-wide audit.

**Exact code-head verification — `fe4978a1bda13c318d15a028bc80922a73462aab`:**

- [backend-tests run 51550794456](https://github.com/KodBena/LengYue/actions/runs/51550794456) — passed. SQLite backend suite: **1,007 passed, 4 skipped, 1 xfailed, 4 warnings in 35.04s**. PostgreSQL 16 job: **3 passed** in 0.60s, including the READ COMMITTED / REPEATABLE READ tag concurrency witness and both migration portability tests.
- [backend-mypy run 51550794462](https://github.com/KodBena/LengYue/actions/runs/51550794462) — passed; generated Workspace model check, allowlist integrity check, and `mypy --strict` all passed.
- The focused SQLite transaction-policy selection also passed in the full backend job before the complete suite.

**Correction history:** the first implementation commit `f279fc2d9b848fe8cc9738c272d9a50e42c54f6f` accidentally removed adjacent dialect INSERT and TypedDict definitions while extracting the old local page helper. Strict mypy caught the four undefined-name errors; the following commit `b65e5356d075f894125b8e4c7bb1cdda9ac980eb` restored those definitions. The later typed diagnostic refinement is the final code head above. Failed CI evidence remains in Actions history; it has not been overwritten or hidden.

**Execution boundary:** GitHub Actions verified the exact code head. This API-only session has no local checkout or executable `./autoharn`, so the mandated work-ledger query was not run. The repository has no doc-graph workflow, and the previous graph projection at `cb49bcf10aa8cea49e6fea2194cd26c2e2a71d9f` has not been regenerated after adding the three GDC references. Those two documentation/governance execution obligations remain explicit; neither is represented as complete. This worklog append creates a docs-only descendant, which must receive its own backend workflow result before the PR is considered fully verified.

**Closure statement:**

- **Invariant:** ordinary tag attachment never writes existing global tag rows; restore snapshot conflicts replay the entire operation only for a closed transient set with observable bounded backoff; dynamically sized SQLite `IN` predicates consume validated pages; Cards/Library batch failures preserve stable archive identity or state that attribution could not be isolated; persistence test oracles classify typed SQLAlchemy operations instead of matching SQL text.
- **Quantification universe:** the transaction/tag operations, three confirmed bounded-`IN` consumers, Cards and Library game-source batch insert failure paths, and three SQL instrumentation surfaces enumerated above.
- **Denomination check:** 1,801 restore-tag names; 1,001 ordinary attach names; 1,001 restore preflight public IDs; savepoint rollback and typed stable-ID failure witness; one deadlock retry witness; SQLite 1,007 passing / 4 skipped / 1 xfailed; PostgreSQL 3 passing; strict mypy passing.
- **Lifecycle:** PR #717 remains open/unmerged. #713 and #720–#722 remain permanent, open institutional-memory records.



### 2026-12-24 — G/R1 PR #717 merged into the delivery branch

[PR #717](https://github.com/KodBena/LengYue/pull/717) merged normally into `feat/626-versioned-backup-restore-pr` at merge commit `56acb952c288788a9ff1fa4ab80aa0e5ff087c3b`. Its first parent is the prior #676 feature head `cc30826e9b2d419b05ac82b0eddf55e92015fea0`; its second parent is the fully remediated PR head `1f1ca26cdc3372e2dafb626552be0ae14a1d7f1a`. The two histories are retained; no commit was amended, squashed, force-pushed, or otherwise rewritten.

The final PR head passed [backend-tests 51551280497](https://github.com/KodBena/LengYue/actions/runs/51551280497): SQLite **1,007 passed, 4 skipped, 1 xfailed, 4 warnings**; PostgreSQL **3 passed**. [backend-mypy 51551280572](https://github.com/KodBena/LengYue/actions/runs/51551280572) passed, including generated Workspace model freshness, allowlist integrity, and strict mypy. The seven findings from review comment [#8026723842](https://github.com/KodBena/LengYue/pull/717#issuecomment-8026723842) were remediated on code head `fe4978a1bda13c318d15a028bc80922a73462aab`, recorded append-only at `1f1ca26`, and the four original inline review threads were resolved. The additional permanent trackers #720–#722 and the new concrete materializations under #713 remain open as institutional-memory GDCs; their lifecycle is not coupled to this merge.

**G/R1 closure statement:** batched Cards, CardSource, CardTag, Library game-source, normalized-position, and existing-root persistence is merged; tag resolution now has distinct ordinary-session and restore-snapshot capabilities; complete restore retries cover the closed transient set with bounded jittered backoff and observable diagnostics; SQLite collection predicates consume bounded typed pages; Cards/Library batch failures preserve stable archive-row attribution or explicitly report unisolated failure; persistence tests classify typed SQLAlchemy operations and use dialect-derived execution bounds. The named witnesses cover the 24-Card / 12-game batch fixture, 1,801 restore-tag names, 1,001 ordinary-tag names, 1,001 restore preflight public IDs, PostgreSQL snapshot/deadlock retry behavior, and strict typing. No repository-wide N+1, IN-predicate, or SQL-test-oracle audit is claimed.

**Remaining #676 scope after this merge:** the implementation and subsection PR stack are complete through G/R1. The immediate remaining concordance items are the final post-review full-history documentation graph regeneration/check and the local `./autoharn led` query, which this GitHub-API-only execution environment cannot run. The graph projection at `cb49bcf` predates the final review worklog and new GDC references and must not be called current until checked again. The wider, explicitly unexamined outward surveys remain tracked separately: #675 (seven pre-Alembic direct-engine scripts), #699 (complete dialect/version matrix), #720 (other repository/service collection predicates), #721 (other batch-persistence owners), and #722 (other SQL-rendering test oracles). These are not silently counted as clean and the GDC trackers remain open by design.




### 2026-12-24 — post-#717 delivery-head verification and remaining #676 scope

**Feature head at this checkpoint:** `d4df79df1cfb61561315fb6d833ea4524346b4cf`, a worklog-only descendant of #717 merge commit `56acb952c288788a9ff1fa4ab80aa0e5ff087c3b`. Outer PR #676 remains open/draft to main.

**Exact-head verification at `d4df79df`:**

- [backend-tests 51554342603](https://github.com/KodBena/LengYue/actions/runs/51554342603) — passed. SQLite **1,007 passed, 4 skipped, 1 xfailed, 4 warnings in 29.68s**; PostgreSQL migration/portability job **3 passed**.
- [backend-mypy 51554342549](https://github.com/KodBena/LengYue/actions/runs/51554342549) — passed, including strict mypy.
- [backend-workspace-contract 51554342555](https://github.com/KodBena/LengYue/actions/runs/51554342555) — passed, **50 tests**.
- [frontend-static-ci 51554342562](https://github.com/KodBena/LengYue/actions/runs/51554342562) — failed the same two known baseline tests: `tests/integration/BoardTab-close-guard.test.ts:204` and `tests/unit/engine/util.test.ts:348`. Both failures are present on main in [baseline run 50906263548](https://github.com/KodBena/LengYue/actions/runs/50906263548), at the same assertions. No frontend code changed in this #676 worklog update; the failures are disclosed, not reclassified as passed or suppressed.

**Documentation graph:** full-history generation and `node tools/doc-graph/generate.mjs --check` passed at the pre-addendum source `d4df79df` in [run 51554464663](https://github.com/KodBena/LengYue/actions/runs/51554464663): **555 nodes, 2,669 edges (2,269 resolved, 400 dangling, zero ambiguous)**; the existing tracked projections already matched, so no graph commit was needed. This worklog addendum is a new documentation source revision; the exact-head `--check` must be repeated after it.

**Concrete #676 items still open after G/R1:**

- [#696 — Bound decoded working-set memory during backup export and restore](https://github.com/KodBena/LengYue/issues/696): open. D/T5's single-Analysis-payload bound is useful but does not bound the full decoded Python object graph, defensive collection copies, or export-side materialization. The issue still requires a measured memory envelope / peak-RSS evidence and bounded streaming or budgeted staging. This remains required within #676.
- [#698 — Enforce request-body byte budgets before FastAPI decoding](https://github.com/KodBena/LengYue/issues/698): open. A route/service check after FastAPI has decoded the body does not protect parser allocations. The issue still requires a typed ASGI receive-boundary budget, coverage of body-bearing routes, adversarial pre-decode tests, amplification measurements, and deployment documentation. This remains required within #676.
- `./autoharn led`: the work-ledger query is still not executed. This GitHub-API-only session has no local worktree or executable; the result must be run and recorded in the local repository environment.

**Permanent GDC lifecycle correction:** issues #720, #721, and #722 had been closed despite each issue's own lifecycle clause specifying a permanent tracker that stays open after the concrete PR #717 witnesses land. They were reopened and append-only lifecycle comments were added: #720 [comment 8028030774](https://github.com/KodBena/LengYue/issues/720#issuecomment-8028030774), #721 [comment 8028031508](https://github.com/KodBena/LengYue/issues/721#issuecomment-8028031508), #722 [comment 8028032191](https://github.com/KodBena/LengYue/issues/722#issuecomment-8028032191). Their concrete #717 materializations are complete; their broader outward surveys remain open. The same permanent/open posture applies to #675, #684, #695, #697, #699, #712–#715 and #713.

**Outward-survey boundaries, not clean claims:** #675 still has seven pre-Alembic legacy scripts that directly construct engines and remain unexamined; #699's complete declared SQLite/PostgreSQL dialect/version matrix remains incomplete; #720 has other repository/service `IN` predicates unexamined; #721 has association/normalized-position and other bulk persistence diagnostics unexamined; #722 has other backend SQL-capture tests unexamined. These tracker scopes must not be conflated with the concrete PR #717 work that is now merged.

**Disposition:** the E/V/F stack and G/R1 are merged into the #676 feature branch. The current remaining concrete #676 implementation work is #696 and #698, together with the local work-ledger query, the final exact-head doc-graph check, and final delivery review. #676 remains draft and #626 remains open until the delivery is complete and merged to main.
