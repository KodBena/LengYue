# Runtime and compatibility requirements

This document is the operator-facing record of the runtime and database
requirements the project actually promises. It distinguishes a **hard
compatibility floor** from a **currently tested/build target** and from a
version that was merely observed in one environment.

## How to read a version requirement

Every specific version stated here has a provenance: the capability or
tooling constraint that requires it, the repository location that uses it,
and the evidence for the version boundary. A tested version is not
automatically a minimum; a build target is not automatically an end-user
runtime requirement.

The authoritative sources are deliberately not duplicated:

- Backend dependency pins: `backend/requirements.txt` and
  `backend/requirements-dev.txt`.
- Frontend dependency ranges and the Node engine range:
  `frontend/package.json` and `frontend/.npmrc`.
- Runtime enforcement: `backend/core/database.py`.
- CI conformance environments: `.github/workflows/backend-tests.yml`.

A package pin records the dependency set tested by the project. It should
not be read as a claim that the pinned version is the minimum version that
could work. Where a package version becomes a true compatibility floor, the
feature or behavior that makes it necessary must be recorded here.

## Requirements at a glance

| Component | Requirement or observed point | Classification | Provenance |
|---|---|---|---|
| SQLite | **3.35.0 or newer** | Hard runtime compatibility floor | Production backend DML uses SQLite `RETURNING`, first supported by SQLite 3.35.0. The backend checks the version on the actual SQLite connection before DDL or application SQL. |
| SQLite minimum-line CI witness | 3.35.5 | Test point, not the product floor | Last patch release in the 3.35 series. CI compiles this exact SQLite amalgamation into a temporary Python DB-API driver and runs the full backend suite through SQLAlchemy and aiosqlite. |
| SQLite ordinary CI witness | 3.46.1 (recorded by run 51560979862) | Historical observed test point | The normal Python 3.13 CI environment reported this linked SQLite version. It is evidence for one environment, not the lower bound. |
| PostgreSQL | 16 in CI; 18.6 observed in the maintainer's active deployment | Supported dialect; no minimum server version declared | PostgreSQL has its own CI migration/concurrency path and a separate live deployment observation. Neither observation establishes a minimum PostgreSQL release. |
| Python | 3.13 | Current backend test/build target; **not a proven language minimum** | Backend CI, the Docker backend image, and the Tauri sidecar build currently use Python 3.13. The repository does not declare a lower `requires-python` bound. |
| Node.js | `^26.0.0` | Frontend development/build requirement | `frontend/package.json` declares this engine range and `frontend/.npmrc` sets `engine-strict=true`. It is not a runtime requirement for users of a prebuilt frontend. |

## Database engines

### SQLite — supported, including the zero-configuration default

The backend defaults to SQLite:

```text
sqlite+aiosqlite:///./cards.db
```

**Minimum supported runtime: SQLite 3.35.0.** The reason is not a preference
for a recent SQLite release. It is the oldest SQLite feature level that
supports the production SQL the backend currently emits: the SQLite
`RETURNING` clause on top-level `INSERT`, `UPDATE`, and `DELETE`
statements.

The SQLite project documents that `RETURNING` has been supported since
3.35.0 (2021-03-12):

- [SQLite RETURNING documentation](https://www.sqlite.org/lang_returning.html)
- [SQLite release history](https://www.sqlite.org/changes.html)

The repository has multiple SQLAlchemy DML `returning(...)` call sites,
including card writes and other repository operations. The existing comment
in `backend/repositories/card_repository.py` already identifies this
SQLite feature dependency. Removing or replacing only one call site would
not lower the application floor: the full production query set must work.

The floor is enforced in `backend/core/database.py`:

1. When SQLAlchemy opens a SQLite DBAPI connection, the connection hook
   executes `SELECT sqlite_version()` on that exact connection.
2. The returned string is parsed into a `SQLiteVersion`.
3. A `SupportedSQLiteRuntime` capability can only be constructed for
   versions at or above 3.35.0.
4. An older or malformed runtime raises a specific compatibility error.
   The connection is not admitted for migrations or application work.

The check is per connection, not a check of the host's `sqlite3` command,
a Python executable that may not be running the backend, or a guessed
version inferred from the Python release. This matters because Python's
`sqlite3` module links to a particular SQLite library, and packaged
runtimes can differ from the host.

**3.35.0 is a compatibility floor, not deployment advice.** SQLite 3.35.0
is an old release. Operators should use a currently maintained SQLite
library supplied by their operating system or application runtime, with
applicable security and correctness updates. A newer SQLite version is
supported subject to the backend's normal integration coverage.

#### Historical SQLite feature references are not additional product floors

A few older version numbers remain in migration comments because they
describe the introduction of a particular SQL feature. They must not be
misread as separate supported-runtime promises:

- **3.25.0 — window functions.** Revision 0004 uses
  `ROW_NUMBER() OVER (...)`; SQLite window functions arrived in 3.25.0.
  This is a feature-specific historical floor, but the application floor
  is already 3.35.0 because of `RETURNING`.
- **3.33.0 — `UPDATE FROM`.** SQLite added this syntax in 3.33.0.
  Revision 0004 currently uses a PostgreSQL `UPDATE ... FROM` form and a
  SQLite correlated-subquery form. The two ranked subqueries differ in how
  they treat partially-populated `display_ordinal` state. The 3.35 floor
  means the syntax is available on SQLite, but that is not proof that the
  two query forms are semantically interchangeable. Keep the SQLite form
  until that separate equivalence question is resolved.
- **`CURRENT_TIMESTAMP` in `ADD COLUMN`.** SQLite prohibits
  `CURRENT_TIME`, `CURRENT_DATE`, and `CURRENT_TIMESTAMP` defaults
  in `ALTER TABLE ... ADD COLUMN`; this restriction is not limited to
  pre-3.31 SQLite. Revision 0002 therefore adds `created_at` as nullable
  and backfills existing rows with an `UPDATE`. The branch is still
  necessary for SQLite generally. Its rationale is a DDL restriction,
  not a workaround for only older SQLite releases. See
  [SQLite ALTER TABLE documentation](https://www.sqlite.org/lang_altertable.html).
- **3.53.0 — native nullability changes.** SQLite added native
  `ALTER COLUMN SET/DROP NOT NULL` in 3.53.0 (2026-04-09). The project's
  compatibility floor remains 3.35.0, so Alembic batch table-recreation
  transitions remain necessary for the complete supported range. Do not
  remove them merely because a newer SQLite can perform this operation
  natively. See the [SQLite ALTER TABLE documentation](https://www.sqlite.org/lang_altertable.html).

The existing Alembic batch operations are deliberate dialect-aware schema
transitions, not a claim that the project supports a large matrix of old
SQLite versions. The SQLite runtime contract does not authorize rewriting
migration revisions already stamped by deployed databases.

#### Check the SQLite library used by the backend

Run from `backend/`:

```bash
python -m scripts.check_database_runtime
```

The command uses the configured `DATABASE_URI`, connects through the
normal SQLAlchemy/aiosqlite path, and prints the version returned by the
database connection. For an explicit file or in-memory database:

```bash
DATABASE_URI='sqlite+aiosqlite:////path/to/cards.db' \
  python -m scripts.check_database_runtime

DATABASE_URI='sqlite+aiosqlite:///:memory:' \
  python -m scripts.check_database_runtime
```

An unsupported SQLite runtime fails with the same typed compatibility
error used at application startup.

#### Which execution paths are covered

The compatibility check is on the two supported **online** database
composition paths:

- **Application startup:** `main.py` constructs `Database.from_uri`.
  Its first connection is opened for `metadata.create_all`, so the
  connection hook validates SQLite before schema creation. The pre-Alembic
  migration chain is only called later in that same startup sequence, after
  this check has passed.
- **Online Alembic CLI:** `backend/alembic/env.py` uses
  `AlembicDatabase.from_uri` when it opens its own connection. This is the
  path used by standalone online `alembic upgrade` commands and applies
  the same actual-connection check.

The pre-Alembic startup chain invokes seven historical modules:
`migrate_23_add_user_id_to_documents.py`,
`migrate_24_add_user_id_to_game_source.py`, `migrate_34a_rename_columns.py`,
`migrate_34b_drop_default_visits_column.py`,
`migrate_34b_relocate_default_visits.py`,
`migrate_add_client_game_id_to_game_source.py`, and
`migrate_create_analysis_bundles.py`. They construct their own low-level
engines, but the supported application startup path calls the chain only
after its primary `Database.from_uri` connection has passed the SQLite
runtime check. These modules are bootstrap internals, not a standalone
operator migration interface; the backend README explicitly says not to
invoke them directly.

`migrate_stamp_library_imports.py` and `migrate_to_sqlite.py` are older
one-off utilities outside the current bootstrap chain. They are not
supported migration entry points and do not establish additional database
compatibility promises. Other direct-engine scripts under `backend/scripts/`
are developer probes/utilities, not application serving or migration
composition paths.

Offline `alembic upgrade --sql` only renders SQL and has no database
connection to validate; the generated SQL is a preview, not an online
execution path.

### PostgreSQL — supported separately

PostgreSQL is a supported dialect and has its own migration and integration
witnesses. The backend dependency set currently pins the `psycopg` driver;
the working URI shape is:

```text
postgresql+psycopg://user:password@host/database
```

The CI migration job currently uses the PostgreSQL 16 major line. The
maintainer's active deployment was observed on PostgreSQL 18.6. These are
conformance observations, **not** a declared PostgreSQL minimum. This
document does not infer a minimum server version from either observation.

SQLite's runtime version check is not applied to PostgreSQL. PostgreSQL
connections use PostgreSQL transaction isolation and migration behavior.

### MySQL, MariaDB, and other engines — not currently supported

SQLAlchemy having a dialect for a database does not make that database a
drop-in LengYue backend. The database composition boundary currently admits
only SQLite and PostgreSQL; other backend names fail with an explicit
`UnsupportedDatabaseDialectError` before an engine is constructed.

Adding MySQL or another database is possible in principle, but it is a
separate compatibility project. It would need to establish, implement, and
test at least:

- the database connection and transaction-snapshot contract (including the
  behavior currently expressed as SQLite `BEGIN` versus PostgreSQL
  `REPEATABLE READ`);
- generated-value and atomic-write behavior for every use of SQLAlchemy
  `RETURNING`, including a typed adapter where the target engine cannot
  honor the existing contract directly;
- schema types, UUID/JSON behavior, indexes, constraints, defaults, and
  migration DDL across every Alembic revision and the legacy bootstrap path;
- backup/restore and migration upgrade/downgrade behavior;
- integration tests against the actual target server in CI, including
  failure and rollback cases.

The clean/hexagonal repository interfaces help isolate database operations,
but the migration layer and a number of query/transaction assumptions are
still dialect-specific. A new dialect should be admitted by an explicit
typed capability only after those contracts and their conformance witnesses
exist; adding its SQLAlchemy URI alone is insufficient.

To inspect the observed PostgreSQL server version, run the same diagnostic
command with a PostgreSQL `DATABASE_URI`. It reports the server version
without implying that the reported version is a compatibility floor.

## Build and development runtimes

### Python — 3.13 is the current supported build/test target

Backend CI, the backend Docker image, and the Tauri sidecar build currently
use Python 3.13. This is the project's **tested/build target**, not a
claim that 3.13 is the minimum Python version that could run the source.
There is no backend `requires-python` declaration establishing a lower
language floor, and no CI matrix currently proves support for other Python
minor versions.

Python 3.13 does not determine the SQLite version by itself. A Python
distribution may link its `sqlite3` module to a different SQLite library
than another Python 3.13 build. The live-connection SQLite check remains
the authority for the database runtime.

Changing the Python support target requires updating the CI, Docker, and
Tauri build paths together and running the backend behavioral and packaging
checks on the proposed target. Until such evidence exists, other Python
minor versions are not promised.

### Node.js — frontend build only

The frontend declares Node.js `^26.0.0` in its package manifest and sets
`engine-strict=true` in `.npmrc`. This is the requirement for installing
frontend development dependencies and running its build tooling. It is not
a backend requirement and is not a user runtime requirement when the
frontend is delivered as prebuilt static assets or a packaged desktop app.

## Distribution paths and what remains unpinned

Docker Compose and Tauri are available project paths, but their use by the
maintainer has not established a separate deployed SQLite runtime version.
The Docker backend image is based on `python:3.13-slim`; the Tauri sidecar
is built using a Python 3.13 environment. Neither declaration pins the
SQLite library that the resulting Python runtime actually loads.

When those distribution paths are used for supported releases, the runtime
diagnostic above should be run as part of build/release verification and
the observed SQLite version should be recorded. Until then, this document
does not claim a specific Docker- or Tauri-bundled SQLite version.

## Changing a requirement

A compatibility-floor change must update its whole ownership chain in one
change: the typed runtime capability and error, the minimum-version test
witness, the connection boundary, the migration/query proof, and this
provenance record. Lowering a version number in documentation or changing a
CI image alone does not lower the feature requirement. Raising the floor
also withdraws compatibility from existing users and must be treated as an
explicit support-policy change.

The general rule is simple: a version number without a named technical
reason, an implementation witness, and a way to verify the relevant
runtime is not a complete requirement.

## License

Public Domain (The Unlicense).
