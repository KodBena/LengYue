# Versioned study backup and restore

The backup command is the supported recovery boundary for persisted study
state. It is a logical, tenant-scoped archive, not a copy of the live
SQLite file. It captures the selected persistence units from one database
snapshot and records enough provenance to refuse a restore against
incompatible code or schema.

## Default operation

From the repository's `backend/` directory, with the backend Python
environment and its normal `.env` configuration active:

```bash
python scripts/backup_restore.py export
```

With no unit flags, export includes every unit:

1. **Cards** — card state, review parameters, stable card identities,
   lineage, tags, referenced normalized positions, and the card ordinal
   counter.
2. **Library** — tenant-owned imported games, raw source content, typed
   metadata, referenced normalized positions, and the library ordinal
   counter.
3. **Workspace** — every tenant-owned persisted document, including the
   active workspace document and its `schemaVersion`.
4. **Analysis** — analysis-bundle bytes and their original scheme,
   format descriptor, record count, stored size, uncompressed size,
   and update timestamp. Payloads are copied as opaque bytes; restore
   does not decode or re-encode them.

The default destination is
`~/.local/share/lengyue/backups/lengyue-backup-<UTC timestamp>.zip`.
An explicit destination can be supplied:

```bash
python scripts/backup_restore.py export /path/to/study-backup.zip
```

The command refuses to overwrite an existing destination. It writes a
temporary `.partial` archive and atomically renames it only after the
database snapshot and ZIP have completed successfully.

## Inspect and restore

Inspect verifies the ZIP structure, manifest, declared entry set, byte
sizes, and SHA-256 digests without connecting to the database:

```bash
python scripts/backup_restore.py inspect /path/to/study-backup.zip
```

Restore all units included in the archive:

```bash
python scripts/backup_restore.py restore /path/to/study-backup.zip
```

When restoring an archive deliberately exported with a subset, the
default restores every unit that the manifest marks as included. To
restore only selected included units, repeat `--unit`:

```bash
python scripts/backup_restore.py restore /path/to/study-backup.zip \
  --unit cards --unit library
```

The same `--unit` option selects export units:

```bash
python scripts/backup_restore.py export /path/to/cards-and-library.zip \
  --unit cards --unit library
```

A unit not selected for restore is left untouched. Each selected unit is
a **replacement** of that unit's data for the target tenant, not a merge:
Cards replaces that tenant's cards; Library replaces its imported game
sources; Workspace replaces its documents; Analysis replaces its saved
analysis bundles. All selected replacements happen in one database
transaction. A failure rolls back the selected units together.

The default local tenant is `local_user`. For another already-existing
tenant, supply `--username <username>` to both export and restore. The
command does not create user accounts or copy credentials.

## Composable unit relationships

Cards and Library are independently restorable:

- Cards archive lineage uses stable `card.public_id` references for
  parent cards and stable `game_source.client_game_id` references for
  library roots. Database-local integer IDs are never serialized.
- A card source is one of three typed states: a branch, a Library root,
  or a detached root. If Cards is restored without a matching Library
  source in the target database, the card is restored as a detached
  root. It does not acquire a dangling foreign key.
- If Cards and Library are both selected, the restore binds their
  stable references after both units have been recreated.
- If only Library is restored, existing card roots are rebound to
  restored games with the same stable `client_game_id`; references
  without a matching restored game become detached roots.
- Referenced normalized positions are restored by content hash and
  canonical content. Existing matching positions are reused; a
  same-hash/different-content condition aborts the transaction.
- Card tags are restored by name. Global tag statistics/counters are
  not copied.

These rules preserve the relationship that can be represented in the
selected units without fabricating a parent or exporting another
tenant's rows.

## Code and schema pairing

Every archive manifest records:

- archive format identifier and format version;
- source Git commit, branch/detached state, and whether the source
  working tree was dirty (or an explicit unknown reason);
- the live backend Alembic revision;
- explicit included/excluded state for all four persistence units;
- each archive entry's unit, path, record count where applicable,
  uncompressed byte size, and SHA-256 digest.

When Workspace is included, the manifest also records the frontend
workspace schema version compiled into the producing checkout and the
schema-version marker found in each archived workspace document.
When Workspace is excluded, the code-schema field is null and no
frontend schema source is required.

Before any selected-unit replacement begins, restore verifies archive
integrity, unit completeness, stable identities, card-graph structure,
workspace version metadata (when Workspace is selected), and the source
code identity. It then reads the target database's Alembic revision and
requires an exact match before executing any replacement writes. When
Workspace is selected, the producing checkout's workspace schema
version must also match the active workspace document's marker. The
restore command **never runs Alembic or frontend hydration migrations**.

The intended recovery sequence is therefore:

1. Inspect the archive and read its producer commit.
2. Check out that commit in a clean working tree.
3. Bring the target installation up using that checkout's normal
   startup/migration procedure.
4. Restore the archive into the intended tenant.
5. Resume study on that matching code/data pair.

A dirty or unknown producer identity is recorded honestly and is not
silently treated as a reproducible build. The advanced
`--allow-unverified-code` flag permits restore when either side has an
unknown identity or is marked dirty. It does **not** permit a known
commit mismatch: a different known commit still requires checking out
the archived commit. The flag never bypasses backend or workspace
schema checks. Use it only when exact producer provenance cannot be
verified and the consequences are understood.

## Docker

The backend image intentionally excludes both `.git` and the frontend
source tree. Build it through the repository wrapper so the image
receives the Git commit, dirty-state marker, and workspace schema
version from the complete source checkout:

```bash
bash scripts/docker-compose-with-build-identity.sh up --build -d
```

Create and inspect backups inside the backend container:

```bash
docker compose exec backend python scripts/backup_restore.py export
docker compose exec backend python scripts/backup_restore.py inspect \
  /app/data/backups/<archive-name>.zip
```

The default Docker archive directory is
`/app/data/backups/`, inside the persistent `cards_data` volume.
Copy a finished archive to the host with its exact name:

```bash
docker compose cp backend:/app/data/backups/<archive-name>.zip ./study-backup.zip
```

For restore, check out the producer commit, rebuild through the wrapper,
copy the archive into the volume, and invoke restore:

```bash
git checkout <producer-commit>
bash scripts/docker-compose-with-build-identity.sh up --build -d
docker compose cp ./study-backup.zip backend:/app/data/backups/study-backup.zip
docker compose exec backend python scripts/backup_restore.py restore \
  /app/data/backups/study-backup.zip
```

If Docker images are built directly with `docker compose` rather than
through the wrapper, provenance is recorded as unknown or unavailable;
the normal restore path will refuse that unverified identity. The
wrapper is therefore part of the backup/recovery contract, not just a
convenience script.

## Deliberate exclusions and safety boundaries

The archive contains only the selected tenant's Cards, Library,
Workspace, and Analysis records plus the shared content-addressed
position data and tag names needed to reconstruct them.

It does **not** export:

- user rows, password hashes, JWT signing keys, or browser
  authentication tokens;
- other tenants' cards, game sources, documents, or analysis bundles;
- global tag statistics/counters or unrelated global tables;
- qEUBO/PBO Redis research state, which is not tenant-owned study data.

Restore targets an existing tenant and assigns every recreated
tenant-owned row to that target. It refuses cross-tenant source
relationships rather than importing or silently detaching another
tenant's data. It does not extract arbitrary ZIP paths to the filesystem.
The archive verifier imposes a 6 GiB expanded-entry limit and validates
every listed byte before restore begins.

## Operational notes

- SQLite backup export uses a real read transaction under WAL, so the
  four units share one consistent snapshot; the main `cards.db` file is
  never copied while the application is live.
- SQLite connections enable foreign-key enforcement centrally.
  Integration tests use the same connection factory.
- Schema revision 0006 makes the source relationship constraint agree
  with the documented `ON DELETE SET NULL` lifecycle: a card may have
  at most one parent reference, and both references NULL represents a
  detached root. The migration reconciles only the orphan references
  covered by the pre-existing `SET NULL`/`CASCADE` declarations and
  aborts on unclassified or cross-tenant references.
- Keep a copy of the resulting ZIP outside the machine/volume being
  protected. A backup stored only in the same Docker volume is not a
  disaster-recovery copy.
