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
