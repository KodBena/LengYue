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
