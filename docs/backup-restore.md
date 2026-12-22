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

A restore that intentionally accepts unmatched Library roots must say so
explicitly:

```bash
python scripts/backup_restore.py restore /path/to/study-backup.zip \
  --allow-detached-library-roots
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

The target-database preflights and all selected replacement writes run in one
stable database snapshot. SQLite starts the physical transaction before the
first read (the driver's legacy SELECT behavior otherwise does not do so);
PostgreSQL uses REPEATABLE READ. If a concurrent writer changes the database
after a SQLite restore has established its read snapshot, SQLite may reject
the later write rather than allow a stale preflight to authorize replacement.
The restore transaction then rolls back all selected units; retry after the
concurrent operation has completed. Archive structure, checksums, and
code/schema compatibility are verified before opening the target transaction.

The default local tenant is `local_user`. For another already-existing
tenant, supply `--username <username>` to both export and restore. The
command does not create user accounts or copy credentials.

## Composable unit relationships

Cards and Library are independently selectable, but their cross-link
must be restored together when preserving the original relationship is
important:

- Cards archive lineage uses stable `card.public_id` references for
  parent cards and stable `game_source.client_game_id` references for
  library roots. Database-local integer primary keys are not serialized.
- A card source is one of three typed states: a branch, a Library root,
  or a detached root. An archived Library root must resolve by stable
  `client_game_id` against the selected Library unit or the target
  tenant's existing Library. The default restore refuses before replacing
  either unit when that identity is absent.
- Select Cards and Library in the **same restore invocation** for the
  simplest full-fidelity recovery.
- If separate invocations are required, restore **Library first, then
  Cards**. The later Cards restore binds its archived roots to the
  already-restored games. Restoring Cards first without matching Library
  targets now fails closed by default.
- A Library-only restore rebinds existing card roots to restored games
  with the same stable `client_game_id`. If a replacement Library omits
  a game that an existing card root references, restore refuses rather
  than severing that relationship silently.
- The explicit `--allow-detached-library-roots` override permits those
  unmatched Library roots to become detached roots. The command reports
  the affected card/game identities after commit. This is a deliberate
  loss of lineage: a later Library-only restore cannot infer which
  detached cards formerly referenced the omitted games. Already-detached
  archive roots remain explicit detached roots and do not require this
  override.
- Referenced normalized positions are restored by content hash and
  canonical content. Existing matching positions are reused; a
  same-hash/different-content condition aborts the transaction.
- Card tags are restored by name. Global tag statistics/counters are
  not copied.

Workspace stores some card references as numeric CardIds. In the archive,
the active workspace's `BoardState.sourceCardId`, review queue, and
grind-tracking references are converted to stable `card.public_id`
UUIDs. Restore converts them back to the target tenant's CardIds:

- When Workspace and Cards are selected together, every reference is
  checked against the Cards unit and rebound to the newly inserted IDs.
- When Workspace is restored alone, every referenced public UUID must
  already exist in the target tenant; otherwise restore aborts before
  replacing any unit.
- When Cards is restored without Workspace, the existing active
  workspace is remapped through its current CardIds → public UUIDs →
  new CardIds. If a referenced card is absent from the incoming Cards
  unit, restore refuses rather than allowing an old integer to point
  at an unrelated card after SQLite reuses it.

Card-tree expansion keys already use public UUID identities and are
preserved as-is.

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
workspace schema version compiled into the producing checkout, the
schema-version marker found in each archived workspace document, and
the stable `card.public_id` UUIDs referenced by the active workspace.
The archive rewrites its numeric CardIds to those UUIDs; it never
serializes database-local card primary keys.
When Workspace is excluded, the code-schema field is null and no
frontend schema source is required.

Before any selected-unit replacement begins, restore verifies archive
integrity, unit completeness, stable identities, card-graph structure,
and the Cards-to-Library root coverage required by the selected restore
mode. An unmatched Library root is rejected unless
`--allow-detached-library-roots` explicitly authorizes detachment.
Restore also verifies Workspace version metadata (when Workspace is
selected) and source code identity. It then reads the target database's
Alembic revision and requires an exact match before executing any
replacement writes. When
Workspace is selected, the producing checkout's workspace schema
version must also match the active workspace document's marker. Export
also refuses to create a Workspace archive if that active document is
missing its marker or is not at the exporting checkout's schema version.
The restore command **never runs Alembic or frontend hydration migrations**.

The backend schema identity currently requires exactly one Alembic head.
Multi-head Alembic configurations are deliberately refused rather than
serialized ambiguously; supporting them requires an explicit format
revision and a canonical ordered head set.

The intended recovery sequence is therefore:

1. Close every browser tab, desktop client, and other running SPA session
   connected to the target tenant. An already-open client can still send a
   debounced Workspace PUT and overwrite the restored document.
2. Inspect the archive and read its producer commit.
3. Check out that commit in a clean working tree.
4. Bring the target installation up using that checkout's normal
   startup/migration procedure.
5. Restore the archive into the intended tenant.
6. Resume study on that matching code/data pair.

If the live database has already been migrated past the archive's backend
revision, do not attempt a schema downgrade. Create a fresh database using
the archive's producer checkout, start that checkout so its normal startup
path prepares the schema, and restore into that fresh database. Keep the
newly restored database separate from the upgraded database until its
contents have been verified.

A dirty or unknown producer identity is recorded honestly and is not
silently treated as a reproducible build. The advanced
`--allow-unverified-code` flag permits restore when either side has an
unknown identity or is marked dirty. It does **not** permit a known
commit mismatch: a different known commit still requires checking out
the archived commit. The flag never bypasses backend or workspace
schema checks. Use it only when exact producer provenance cannot be
verified and the consequences are understood.

## Resource budget

The archive has one resource-budget contract shared by export, inspection,
and restore. The defaults are:

| Resource axis | Default | Denomination and derivation |
| --- | ---: | --- |
| Expanded ZIP entry bytes, including manifest | 6 GiB | 2 GiB from the existing per-tenant Analysis storage quota plus a separately declared 4 GiB backup allowance for Cards, Library, and Workspace. The latter is a backup capacity policy because those three units have no existing aggregate persistence quota. |
| One Analysis payload | 100 MiB | Reuses the existing Analysis bundle request-body cap. Export checks the stored byte-size column before selecting the payload BLOB; the writer and archive verifier enforce the same per-payload ceiling. |
| Serialized manifest | 8 MiB | A 32 MiB manifest parsing working-set budget divided by a 4× allowance for decoded model/object amplification. |
| ZIP central directory | 8 MiB serialized | A 32 MiB in-memory directory budget divided by a 4× expansion allowance. The end-of-central-directory record is checked before constructing Python's `ZipFile`, so the directory is bounded before `ZipInfo` objects are allocated. |
| ZIP entries, including manifest | 8,176 | The stricter of a 32 MiB ZIP-directory working-set budget at 4 KiB per entry (8,192 entries), and the manifest allowance after a 16 KiB fixed reserve at 1 KiB of serialized metadata per entry (8,176 entries). Archive paths are limited to 256 UTF-8 bytes so the per-entry reservation remains meaningful. |

The non-Analysis allowance can be changed through
`BACKUP_ARCHIVE_NON_ANALYSIS_BUDGET_BYTES`; the Analysis limits follow the
existing `ANALYSIS_PERSISTENCE_USER_QUOTA_BYTES` and
`ANALYSIS_PERSISTENCE_BUNDLE_MAX_BYTES` settings. The command's `--help`
output reports the active limits.

Export accounts for each member before opening it and each JSONL chunk before
writing it. An entry-count violation is refused before that ZIP member is
opened; a byte-budget violation is refused before the write that would cross
the ceiling. The manifest is charged as both one ZIP entry and expanded bytes.
The verifier applies the same budget before parsing the manifest or reading an
Analysis payload, then performs the existing checksum and entry-closure checks.
The Analysis payload cap also bounds the current restore adapter's one-payload
at-a-time `bytes` allocation.

The 2 GiB Analysis quota and 4 GiB non-Analysis allowance are enforced as
separate axes; neither unit group can consume the other's unused allowance.
The composed 6 GiB ceiling also includes the manifest. The 4 GiB non-Analysis
allowance is an explicit application policy, not a claim that a Docker volume
has a measured or reserved capacity. Operators
must still ensure the backup destination has enough free disk for the ZIP and
its temporary `.partial` file, and should size the allowance accordingly.
The archive limits apply to uncompressed entry bytes; compressed ZIP size and
temporary disk consumption are separate physical quantities.

## Docker

The backend image intentionally excludes both `.git` and the frontend
source tree. Build it through the repository wrapper so the image
receives the Git commit, dirty-state marker, and workspace schema
version from the complete source checkout. The wrapper invokes host `python3` for the shared, standard-library-only schema parser; no host virtualenv or third-party Python packages are needed:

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

For restore, first close all browser/desktop clients. Check out the
producer commit and start that checkout normally once so its startup path
can prepare the backend schema. Then stop the application services and
run restore in a one-off container:

```bash
git checkout <producer-commit>
bash scripts/docker-compose-with-build-identity.sh up --build -d
docker compose cp ./study-backup.zip backend:/app/data/backups/study-backup.zip
docker compose stop frontend backend
docker compose run --rm --no-deps backend \
  python scripts/backup_restore.py restore \
  /app/data/backups/study-backup.zip
docker compose up -d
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
Export enforces the shared resource budget incrementally; inspection and restore enforce the same limits before archive contents are used. See Resource budget for the derivations and active defaults.

## Operational notes

- SQLite backup export explicitly issues `BEGIN` inside its own session
  transaction under WAL, so all selected units share one consistent read
  snapshot. No SQLAlchemy begin listener or non-default transaction mode
  is installed globally; request-serving and integration-test connections
  retain the driver's normal transaction policy. The main `cards.db` file
  is never copied while the application is live.
- Application and integration-test SQLite connections enable foreign-key
  enforcement centrally through Database.from_uri(). Alembic uses a
  separate AlembicDatabase boundary: SQLite FK enforcement is disabled
  before its explicit outer transaction so batch table recreation can copy
  legacy rows. The complete Alembic revision sequence then runs inside that
  transaction, followed by a whole-database foreign_key_check before commit.
  Any remaining violation aborts and rolls back the migration sequence with
  the table, row identifier, referenced table, and FK ordinal. This check is
  owned by the Alembic execution boundary, not by revision 0006, so future
  revisions inherit it without having to remember to add their own check.
  The exception cannot be selected through the application Database API.
- Schema revision 0006 makes the source relationship constraint agree
  with the documented `ON DELETE SET NULL` lifecycle: a card may have
  at most one parent reference, and both references NULL represents a
  detached root. Before changing the CHECK, the migration logs the counts
  of affected legacy rows. It removes only orphan `card_source` rows
  whose card is absent and orphan `card_tag` rows whose card or tag is
  absent; it does not delete cards, games, or tags. It nulls dangling
  source references covered by the pre-existing `SET NULL` declarations.
  Cross-tenant references and any unrelated remaining FK violation abort
  the migration. Keep a database-level backup before upgrading a legacy
  installation.
- Keep a copy of the resulting ZIP outside the machine/volume being
  protected. A backup stored only in the same Docker volume is not a
  disaster-recovery copy.
