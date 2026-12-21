# Versioned, composable backup/restore — worklog

- **Status:** Active
- **Date:** 2026-12-21
- **Branch:** feat/626-versioned-backup-restore
- **Base:** main at cb0e115b63add2b56a3bc933eebe51db534d48e0
- **Issue:** [#626 — Versioned, composable backup/restore for persisted study state](https://github.com/KodBena/LengYue/issues/626)

## Resume here

Implement one typed, versioned archive contract over the actual user-owned persistence units. The default export must include Cards, Library, Workspace documents, and Analysis bundles; restore must accept any included subset without mutating unselected units. The archive must identify its format, producer code identity, live backend schema revision, and workspace schema version(s). Restore must validate the archive and compatibility before opening a write transaction; it must not run or synthesize migrations.

The archive is tenant-scoped. It must not include user credentials, other tenants' rows, global tag counters, unrelated shared data, or browser authentication material. Shared normalized positions and tag definitions are dependencies to resolve by content hash / tag name, not global tables to export wholesale.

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
