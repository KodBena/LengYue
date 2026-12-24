# SQLite migration portability — 2026-12-23

## Trigger and severity

The complete backend pytest job added during PR #694 executed 994 tests. Five migration integration tests failed with sqlite3.OperationalError near ALTER in revision 0004_per_user_id_enumeration, while attempting to emit ALTER TABLE card ALTER COLUMN display_ordinal SET NOT NULL.

SQLite is the default DATABASE_URI and the database configured by docker-compose.yml. The failing revision is byte-identical on main and the backup feature branch. This is a mainline schema-upgrade failure, not a feature-branch-only test problem. In an adopting medical or other high-assurance application, a database migration that cannot reach the required schema can block service upgrades and access to persisted operational data; severity is calibrated to that critical-surface availability/integrity consequence.

## Generalized defect and two questions

Vertical generalization: schema transitions are emitted as DDL without ensuring the operation exists on every supported database engine/version. 0004's NOT NULL transition is unsupported by SQLite; direct DROP COLUMN is also unavailable on the SQLite versions the migration corpus explicitly accommodates.

Horizontal generalization: this applies to upgrade and downgrade operations in every Alembic revision, across all database dialects and supported engine versions. It is not limited to one ALTER statement.

1. Type/discipline: a schema transition is represented as an explicit operation and routed through a dialect-aware migration boundary. SQLite table-recreation transitions use Alembic batch operations; engines with native support use their native DDL through the same logical operation.
2. Operational lapse: 0004 correctly branches for SQLite in its data backfill, but omitted dialect-aware handling for nullability changes. Earlier backend CI only exercised a hand-selected subset and did not execute the full migration integration suite. Revisions 0002 and 0003 similarly used direct column drops in downgrade paths despite the older SQLite versions explicitly accommodated by the migration corpus.

## Outward survey

The repository Alembic revision directory was enumerated:

- 0001: baseline stamp, no schema DDL.
- 0002: SQLite/non-SQLite upgrade branch for created_at; downgrade had six direct column drops.
- 0003: adds nullable Analysis columns; downgrade had two direct column drops.
- 0004: four unconditional direct NOT NULL alterations in upgrade; downgrade had a direct nullability alteration and three direct column drops.
- 0005: data-only migration, SQLite-specific data rewrite.
- 0006 (present on the backup feature branch): uses batch_alter_table(..., recreate="auto") in upgrade and downgrade.

The supported SQLite surface is grounded in the migration source itself: 0002 explicitly accounts for versions older than 3.31, and 0004 describes its window-function path as portable across SQLite >=3.25. SQLite DROP COLUMN begins at 3.35, so direct drops in 0002/0003/0004 downgrades are within the same class. The schema comments also explicitly state that SQLite does not support ALTER COLUMN SET NOT NULL.

## Correction

- 0002 downgrade removes all six columns within one batch_alter_table transition.
- 0003 downgrade removes both Analysis columns within one batch transition.
- 0004 upgrade groups nullability changes per table and applies them through one typed, dialect-aware batch operation per table.
- 0004 downgrade restores client_game_id nullability and removes added columns through per-table batch transitions.
- Add a SQLite integration witness that exercises 0004 upgrade, verifies all four NOT NULL columns, required unique indexes and FK integrity, then downgrades through 0004, 0003 and 0002 and verifies column shape, nullability and row preservation.

## Verification status

Pending CI on this branch:
- full backend pytest, including the five previously failing migrations and the new upgrade/downgrade witness;
- strict mypy.

PostgreSQL execution remains unexamined. No claim is made that the cross-dialect GDC is closed until the PostgreSQL migration path has an executable witness.

### 2026-12-23 — backend test workflow and cross-dialect migration witness

The first run of the new backend pytest workflow failed before collection: the workflow attempted to install `backend/requirements-dev.txt`, which exists only on the backup feature branch after D/T4 and is not part of `main`. The mainline backend declares test dependencies in `backend/tests/requirements-test.txt`. The workflow now installs that actual manifest, records the pytest-asyncio and SQLite versions, and runs uncurated pytest discovery from the backend root.

The workflow now has two independent database jobs:

- **SQLite full suite:** all backend tests execute against the existing integration fixtures. This is where the five 0004 migration failures were first observed.
- **PostgreSQL 16 migration witness:** a clean service database is constructed at the pre-0004 schema, seeded with a NULL legacy `client_game_id`, stamped at 0003, upgraded through 0005, then downgraded through 0004, 0003, and 0002. The witness checks all four nullability changes, generated UUID values, required indexes, foreign-key declarations, and preservation of the seeded rows.

The PostgreSQL witness is also collected and skipped in the regular SQLite pytest suite when `POSTGRES_TEST_DATABASE_URI` is absent. Its dedicated CI job supplies the isolated service URI. This makes PostgreSQL migration behavior executable evidence rather than an inference from Alembic's `recreate="auto"` semantics.

**Verification remains pending on the current head.** The previous run failed during dependency setup and executed no tests; it is not evidence for or against the migration correction. The next fresh-head runs must complete the full SQLite suite and the PostgreSQL 16 upgrade/downgrade witness. The SQLite runtime version will be present in the job log; older SQLite versions explicitly accommodated by the migration corpus remain a separate minimum-version verification obligation.


### Integration into the versioned-backup mandate — 2026-12-23

This migration correction was discovered while executing PR #676 and is being
integrated into its feature branch, not delivered as an independent mainline
change. The source work and original evidence are preserved in the second
parent of the integration commit; the resulting stacked PR targets
`feat/626-versioned-backup-restore-pr`.

The database choice belongs to the operator through `DATABASE_URI`. The two
CI jobs are independent conformance environments, not a product choice,
deployment prerequisite, or instruction to select one backend. The SQLite job
runs the complete backend suite using the existing SQLite integration
environment. The PostgreSQL job exercises the same migration upgrade and
downgrade sequence against a PostgreSQL service. The current snapshot
transaction contract explicitly supports SQLite and PostgreSQL and refuses
unknown dialects; this work does not silently expand that declared set.

Severity is calibrated by the substitution test: a migration transition that
cannot execute on a supported deployment backend can block a service upgrade
and leave persisted operational data behind an unusable schema. The defect
therefore belongs inside the #676 remediation mandate even though it was
revealed by a test added while implementing that mandate.

The migration GDC [#699](https://github.com/KodBena/LengYue/issues/699)
remains open as institutional memory. Concrete remediation [#700](
https://github.com/KodBena/LengYue/issues/700) is not considered complete
until the stacked correction is merged into the #676 feature branch and its
verification is repeated on the integrated exact head. SQLite minimum-version
coverage remains an explicit open surface; PostgreSQL verification currently
covers version 16.16 only.


### PR #702 review remediation — 2026-12-23

Review comment [7986244112](https://github.com/KodBena/LengYue/pull/702#issuecomment-7986244112):

- Corrected the 0002/0003 and SQLite witness comments: Alembic batch mode
  recreates SQLite tables for these DROP/ALTER operations independent of the
  runtime's native DROP COLUMN support. Executing on the oldest supported
  SQLite runtime remains an explicit, unverified coverage item.
- Made 0004 downgrade removal presence-aware for each added index and column;
  only present columns are supplied for removal, and the helper skips an empty
  table transition.
- Added an executable metadata assertion that the batch-recreated
  `card`, `game_source`, and `analysis_bundles` tables do not opt into
  SQLite `AUTOINCREMENT` or `WITHOUT ROWID`. A future use of either option
  now fails the witness until an explicit `copy_from` strategy is supplied.
- Guarded the PostgreSQL witness's destructive schema reset with a validated
  `DedicatedTestDatabaseUri` type: its database must be named `lengyue_test`.
  The Alembic-config constructor accepts only that validated type. Renamed the witness to disclose that
  it traverses revisions 0004 and 0005.
- Added per-ref workflow concurrency without cancelling an already-running
  conformance run.
- Historical revision files are intentionally edited in place. Alembic tracks
  revision identifiers, not file hashes: an already-stamped database does not
  replay a revised upgrade body. The 0004 upgrade correction applies to
  databases that have not yet stamped 0004; revised downgrade bodies are used
  when a database later downgrades across those revisions. No automatic
  reconciliation of already-stamped schemas is claimed.

The review's remaining coverage boundary is retained explicitly: CI does not
yet execute the full backend behavioral suite on PostgreSQL, and the oldest
supported SQLite runtime is not yet a CI execution target. The PostgreSQL
migration witness is destructive by design but now refuses any database name
other than the dedicated test database.
