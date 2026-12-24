"""
db/schema.py

SQLAlchemy table definitions for the spaced-repetition core.

Tenancy: tables split between tenant-scoped (`card`, `card_source`,
`card_tag`, `game_source`, `documents`) and intentionally global
(`users`, `normalized_position`, `tag`). Tenant-scoped tables carry a
non-null `user_id` foreign key; reads are filtered on it via the
WHERE-clause-fusion pattern that gives the codebase its 404-not-403
invariant. Per-table comments below name which side each table sits
on and why; the system-level model is documented in
`docs/notes/tenancy.md`.

License: Public Domain (The Unlicense)
"""
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    LargeBinary,
    MetaData,
    String,
    Table,
    Uuid,
    func,
)

metadata = MetaData()

# Dialect-agnostic BigInt for Auto-Incrementing Primary Keys
BigIntAuto = BigInteger().with_variant(Integer, "sqlite")

# 1. Users
users = Table(
    "users", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("username", String(64), nullable=False, unique=True),
    Column("bcrypt_hash", String, nullable=True),
    Column("has_password", Boolean, default=False)
)

# 2. Normalized Positions
#
# Item 34a (generic-naming pass): columns renamed to be domain-agnostic.
#   pos_hash       -> content_hash
#   normalized_sgf -> canonical_content
# The column names now match the NormalizedPosition DTO field names
# (domain/normalizer.py), eliminating the adapter-boundary translation
# that item 30b introduced. Existing installs must run
# scripts/migrate_34a_rename_columns.py before pulling this schema.
#
# This table is intentionally global, not per-tenant. Two users uploading
# the same SGF resolve to the same normalized_position row (content-
# addressed via content_hash). Tenant data is at the card layer above;
# this layer is dedup-shared.
normalized_position = Table(
    "normalized_position", metadata,
    Column("id", BigIntAuto, primary_key=True, autoincrement=True),
    Column("content_hash", LargeBinary, nullable=False, unique=True, index=True),
    Column("canonical_content", String, nullable=False)
)

# 3. Game Sources
#
# Tenant-scoped. The description, player names, and raw_content
# originate with a specific user's upload, even when two users happen
# to upload the same content (they each get their own game_source
# row, while sharing the underlying normalized_position row). See
# docs/notes/tenancy.md for the system-level tenancy model.
#
# Item 24 (tenancy): user_id added. The column has a default=1 so the
# migration can backfill existing rows to local_user without running
# an UPDATE; new rows inserted by CardService.insert_game_source
# explicitly supply user_id from the tenant context.
#
# Existing installs must run scripts/migrate_24_add_user_id_to_game_source.py
# before pulling this schema.
#
# Note on filter coverage: existing read paths reach game_source via
# card_source ⋈ card joins (stats, lineage), which already filter on
# card.user_id post-items-15/16. game_source.user_id is therefore
# defense-in-depth — used today by writes (insert_game_source stamps
# the column from the caller's user_id), available tomorrow for any
# direct game_source query that doesn't go through the card chain.
#
# Game-source dedup: client_game_id added — an opaque,
# client-managed UUID stamped at board-creation time on the frontend
# and sent on every mint from that board's lifetime. The partial
# unique index `uniq_game_source_user_client_game_id` (declared just
# below the table) collapses repeated mints from one board into a
# single game_source row via the get-or-create path in
# repositories.card_repository.get_or_create_game_source_by_client_id.
# The column was nullable so legacy callers (and any pre-rollout
# frontend traffic) kept the always-create behavior; the partial
# predicate kept the unique constraint inert for those rows. See
# docs/dispatch/backend-to-frontend-game-source-dedup-status.md for
# the dedup contract.
#
# Per-user-id-enumeration design (closing the client_game_id-may-be-
# None exception, Decision 4's disposition table): the column is now
# NOT NULL. `insert_game_source` (the plain create-card-root path,
# which historically never set client_game_id) now mints a fresh
# UUID unconditionally, matching `get_or_create_game_source_by_
# client_id`'s and the library import path's existing behavior. The
# partial-unique-index predicate above (`client_game_id IS NOT NULL`)
# is now trivially always-true post-migration but left as-is —
# functionally still a correct unique index, and removing it isn't
# required by this change (ADR-0004 minimal-touch).
#
# Existing installs must run
# scripts/migrate_add_client_game_id_to_game_source.py before
# pulling this schema.
#
# SGF library arc: created_at + the typed metadata columns
# (date, result, ruleset, board_size) plus the metadata_extra
# JSON column extend game_source to serve as a first-class games
# library, not only a card-mint side-effect. The typed columns
# are the ones the list view sorts and filters on; metadata_extra
# is the forward-compat lever absorbing every SGF property that
# isn't (yet) sort-worthy (komi, handicap, time controls, event
# name, round number, every other SGF property). The rule for
# promoting a property from extras to a typed column: when the
# list view wants to sort or filter on it.
#
# created_at carries both `default=func.now()` and
# `server_default=func.now()`. The DDL default works for fresh
# CREATE TABLE installs (SQLAlchemy emits DEFAULT (CURRENT_TIMESTAMP)
# / DEFAULT NOW()), but SQLite ADD COLUMN — which the migration
# uses to extend the existing table — cannot accept a non-constant
# default in every dialect-compatible form, so the existing column
# on migrated DBs ends up without a DDL default. The Python-side
# `default=func.now()` closes that gap: SQLAlchemy emits the
# CURRENT_TIMESTAMP / NOW() expression in every INSERT, so the
# value lands on the row regardless of whether the column itself
# carries a DDL default. The column is declared nullable (matching
# card.creation_date) so existing rows backfill cleanly without
# ALTER COLUMN SET NOT NULL, which SQLite doesn't support.
#
# Per ADR-0008's classification discipline: the typed columns
# (date, result, ruleset, board_size, player_white, player_black)
# are Band-1-portable — chess has all the same shapes. Komi and
# handicap are Go-specific and live in metadata_extra for that
# reason. A Chess adoption populates the same typed columns from
# PGN's tag pairs without schema change.
#
# Existing installs must run
# scripts/migrate_add_sgf_library_columns.py before pulling this
# schema. Design rationale at docs/notes/sgf-library-plan.md.
game_source = Table(
    "game_source", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("position_id", BigInteger, ForeignKey("normalized_position.id")),
    Column("user_id", Integer, ForeignKey("users.id"), nullable=False, default=1),
    Column("player_white", String, nullable=True),
    Column("player_black", String, nullable=True),
    Column("raw_content", String, nullable=True),
    Column("description", String, nullable=True),
    Column("client_game_id", Uuid, nullable=False),
    Column("created_at", DateTime(timezone=True), default=func.now(), server_default=func.now()),
    Column("date", String, nullable=True),
    Column("result", String, nullable=True),
    Column("ruleset", String, nullable=True),
    Column("board_size", Integer, nullable=True),
    Column("metadata_extra", JSON, nullable=True),
    # Per-user display enumeration (per-user-id-enumeration design,
    # Decision 2/3): a per-user, gaps-on-delete ordinal assigned via
    # `user_display_counters` at insert time. Wire-facing display
    # value replacing the raw PK for anything a user *reads* (the
    # library list's row numbering); never round-tripped as a
    # reference. See `user_display_counters` below and
    # `.claude/dispatch-reports/per-user-id-enumeration-design.md`.
    Column("display_ordinal", Integer, nullable=False),
)

# Game-source dedup: partial unique index on (user_id, client_game_id) where
# client_game_id is set. Both SQLite (3.8.0+) and Postgres support
# the WHERE-bounded unique index. The partial predicate is the
# load-bearing detail: legacy rows with NULL client_game_id remain
# isolated, and the index provides database-level honesty (concurrent
# inserts sharing a (user_id, client_game_id) key serialize correctly
# rather than racing through the SELECT-then-INSERT window).
Index(
    "uniq_game_source_user_client_game_id",
    game_source.c.user_id,
    game_source.c.client_game_id,
    unique=True,
    sqlite_where=game_source.c.client_game_id.isnot(None),
    postgresql_where=game_source.c.client_game_id.isnot(None),
)

# SGF library arc: compound `(user_id, sort_col, id)` indexes.
#
# Every library list query filters on user_id (per the tenancy
# spine's 404-not-403 invariant) then sorts on one of the
# typed columns with `id` as the deterministic tiebreaker. The
# leading user_id makes the index a perfect covering scan for
# the list query — no sort, no per-row filter, just an index
# range scan bounded by limit + offset.
#
# The (user_id, position_id) index supports the library
# service's dedup check (`SELECT id FROM game_source WHERE
# user_id = :user AND position_id = :pos`) without a sequential
# scan. Non-unique because the existing card-mint flow can
# produce multiple game_source rows for one (user_id,
# position_id) when two distinct boards loaded the same SGF
# pre-dedup; only client_game_id-based dedup is enforced at
# the DB level.
Index(
    "ix_game_source_user_position",
    game_source.c.user_id,
    game_source.c.position_id,
)
Index(
    "ix_game_source_user_created_at_id",
    game_source.c.user_id,
    game_source.c.created_at,
    game_source.c.id,
)
Index(
    "ix_game_source_user_date_id",
    game_source.c.user_id,
    game_source.c.date,
    game_source.c.id,
)
Index(
    "ix_game_source_user_player_white_id",
    game_source.c.user_id,
    game_source.c.player_white,
    game_source.c.id,
)
Index(
    "ix_game_source_user_player_black_id",
    game_source.c.user_id,
    game_source.c.player_black,
    game_source.c.id,
)
Index(
    "ix_game_source_user_result_id",
    game_source.c.user_id,
    game_source.c.result,
    game_source.c.id,
)
Index(
    "ix_game_source_user_ruleset_id",
    game_source.c.user_id,
    game_source.c.ruleset,
    game_source.c.id,
)
Index(
    "ix_game_source_user_board_size_id",
    game_source.c.user_id,
    game_source.c.board_size,
    game_source.c.id,
)

# Per-user-id-enumeration design: sibling of `uniq_card_user_display_
# ordinal` below the `card` table — a user cannot have two
# game_source rows at the same display ordinal.
Index(
    "uniq_game_source_user_display_ordinal",
    game_source.c.user_id,
    game_source.c.display_ordinal,
    unique=True,
)

# 4. Cards
card = Table(
    "card", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("num_moves", Integer, nullable=False),
    Column("alpha", Float, nullable=False),
    Column("beta", Float, nullable=False),
    Column("t", Float, nullable=False),
    Column("last_reviewed_at", DateTime(timezone=True), nullable=True),
    Column("num_reviews", Integer, default=0),
    Column("suspended", Boolean, default=False),
    Column("user_id", Integer, ForeignKey("users.id"), nullable=False, default=1),
    Column("creation_date", DateTime(timezone=True), server_default=func.now()),
    Column("grading_parameter", JSON, nullable=True),
    Column("normalized_position_id", BigInteger, ForeignKey("normalized_position.id")),
    # Per-user-id-enumeration design: `card` had no opaque
    # stable-reference handle (unlike `game_source.client_game_id`);
    # `public_id` is its sibling, minted once per row and never
    # reused. Reference role — round-tripped by the frontend to
    # identify which card a request means (`parent_card_id` on
    # create, `/cards/{id}` addressing today per the design's named
    # path-param exception). `display_ordinal` is the display role
    # (per-user, gaps-on-delete, non-guessable-as-global-count) — see
    # `user_display_counters` below.
    Column("public_id", Uuid, nullable=False),
    Column("display_ordinal", Integer, nullable=False),
)

# Unique compound index: a user cannot have two cards (or two
# game_sources, via the sibling index below) at the same display
# ordinal. Belt-and-braces alongside the atomic counter increment in
# `user_display_counters` (Decision 2's "add regardless" instruction)
# — the two independent-enforcement-layers posture `docs/notes/
# tenancy.md` already applies elsewhere.
Index(
    "uniq_card_user_display_ordinal",
    card.c.user_id,
    card.c.display_ordinal,
    unique=True,
)

# public_id uniqueness as a standalone named index rather than
# Column(unique=True) — a table-level inline UNIQUE constraint blocks
# SQLite's `ALTER TABLE ... DROP COLUMN` on that column entirely
# (confirmed via tests/integration/test_alembic_bootstrap.py's
# create_all-then-strip harness); a separate CREATE UNIQUE INDEX can
# be dropped independently, matching the migration's
# `op.create_index("ix_card_public_id", ...)` for upgrading installs.
Index("ix_card_public_id", card.c.public_id, unique=True)

# 5. Card Source
card_source = Table(
    "card_source", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("card_id", Integer, ForeignKey("card.id", ondelete="CASCADE"), unique=True, nullable=False),
    Column("card_source_id", Integer, ForeignKey("card.id", ondelete="SET NULL"), nullable=True),
    Column("game_source_id", Integer, ForeignKey("game_source.id", ondelete="SET NULL"), nullable=True),
    Column("is_primary_source", Boolean, default=False, nullable=False),
    Column("created_at", DateTime(timezone=True), server_default=func.now()),
    # A card has at most one incoming source edge. Both references NULL
    # is the explicit detached-root state produced when its parent card
    # or library source is deleted (ON DELETE SET NULL), and is also
    # required for Cards-only restore. The domain/archive boundary uses
    # a discriminated source union; this DB constraint enforces its
    # relational cardinality without making detached roots impossible.
    CheckConstraint(
        "card_source_id IS NULL OR game_source_id IS NULL",
        name="check_at_most_one_source"
    )
)

# Item 21b: explicit index on card_source.card_source_id.
# Every recursive lineage CTE in tree_engine.{build_selection_cte,fetch_lineage}
# joins card_source to itself on `card_source.card_source_id = base.card_id`.
# Without this index the join scans the full table per recursion step. SQLite
# tolerates it on hobby-scale data; Postgres at scale won't.
Index("ix_card_source_parent", card_source.c.card_source_id)

# 6. Tags
#
# Intentionally global, not per-tenant. Tag NAMES like "joseki" or
# "endgame" mean the same thing across users; what's tenant-specific
# is which cards a user has tagged, which lives in card_tag (with the
# tenancy enforced via the card_id FK to card.user_id). Tag *usage
# statistics* surfaced by StatsRepository.get_tag_usage are filtered
# through the caller's cards, so each user sees counts that reflect
# only their own card collection. See docs/notes/tenancy.md.
tag = Table(
    "tag", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("name", String, nullable=False, unique=True),
    Column("num_observations", Integer, default=0),
    Column("sigma_last_updated", DateTime(timezone=True), nullable=True)
)

# 7. Card-Tag Association
card_tag = Table(
    "card_tag", metadata,
    Column("card_id", Integer, ForeignKey("card.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tag.id", ondelete="CASCADE"), primary_key=True)
)

# Item 21b: explicit index on card_tag.tag_id.
# tag_id is the second column of the composite PK, so the implicit PK index
# does not serve reverse lookups (tag → cards) — used by the tag DSL filter
# subquery in repositories/tag_dsl_sql.TagDSLCompiler._conjunction_to_sql.
Index("ix_card_tag_tag_id", card_tag.c.tag_id)

# 8. Documents (Frontend UI State & Settings)
#
# Tenant-scoped via composite primary key. The frontend's per-user
# workspace state (board sets, palettes, registry overrides, etc.)
# lives here keyed by (key, user_id) so two users can independently
# store data under the same key without collision. See
# docs/notes/tenancy.md.
#
# Item 23 (tenancy): composite primary key (key, user_id). Without
# this, the first user to write a key would lock all others out of
# it.
#
# The frontend's existing key naming convention (e.g.,
# "user_workspace_settings") becomes redundant under tenancy but
# isn't actively harmful — those keys just become per-user, with
# the `user_workspace_` prefix as a no-op string on each row. A
# future cleanup can strip the prefix; not part of this migration.
#
# Existing installs must run scripts/migrate_23_add_user_id_to_documents.py
# before pulling this schema. The migration backfills existing rows
# to user_id=1 (local_user from ALLOW_PASSWORDLESS_LOGIN).
documents = Table(
    "documents", metadata,
    Column("key", String, primary_key=True),
    Column("user_id", Integer, ForeignKey("users.id"), primary_key=True, default=1),
    Column("data", JSON, nullable=False),
    Column("updated_at", DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
)

# 9. Analysis Bundles (cross/analysis-persistence arc)
#
# Tenant-scoped via composite primary key. One row per (user_id,
# board_id) — the user's "save analyses for this board" lifecycle
# anchor. The board is the unit; replacing a row replaces the whole
# bundle (the frontend's "Save analyses" action is full-bundle).
#
# `payload` is opaque bytes from the database's perspective. The
# adapter (repositories/analysis_bundle_repository.py) holds the
# codec dispatch table that translates between the request bundle's
# canonical-JSON wire shape and whatever `scheme` the operator
# configured for writes. Existing rows with older schemes remain
# readable indefinitely — the dispatch table only grows. See the
# wire-shape and codec-envelope rationale in
# docs/dispatch/backend-to-frontend-analysis-persistence-status.md.
#
# Tenancy: the composite PK `(user_id, board_id)` is the
# database-level isolation enforcement. Two users with the same
# RFC4122 v4 UUID (astronomically unlikely; the frontend's
# precursor migration 24 → 25 ensures BoardId is RFC4122 v4) get
# distinct rows. Read paths in the adapter fuse `user_id` into
# every WHERE clause, preserving the codebase's 404-not-403
# invariant.
#
# `record_count` and `byte_size` are denormalized for cheap
# per-user storage reporting (`GET /analysis-bundles` sums them
# without needing to decode the payloads) and for the per-user
# quota check inside the upsert transaction. `byte_size` is the
# post-transcoding size — the same number `GET /analysis-bundles`
# returns as `stored_byte_size` per bundle, so the frontend's
# storage panel and the backend's quota check operate on the
# same value (per Confirmation C3 in the dispatch).
#
# Existing installs must run
# scripts/migrate_create_analysis_bundles.py before pulling this
# schema. Fresh installs pick up the table via metadata.create_all.
# `format_descriptor` and `uncompressed_byte_size`: added for the
# v2 wire shape (cross/analysis-bundle-compression-v2 arc). v1 rows
# (scheme ∈ {"json", "json+gzip"}) leave both NULL — the backend
# can introspect those rows' payloads and `record_count`/`byte_size`
# already cover everything the storage panel needs. v2 rows
# (scheme = "v2-brotli") cannot be introspected backend-side
# (payloads are SPA-encoded then brotli-wrapped); the SPA-provided
# `format_descriptor` is the encoding metadata the SPA's decoder
# needs to undo what it did, and `uncompressed_byte_size` is the
# pre-compression byte count surfaced to the user as the "saved
# X% vs. unencoded" figure. Both nullable because v1 rows don't
# have meaningful values and we don't want to backfill synthetic
# data. Design rationale at
# docs/notes/analysis-bundle-compression-plan.md.
analysis_bundles = Table(
    "analysis_bundles", metadata,
    Column("user_id", Integer, ForeignKey("users.id"), primary_key=True, default=1),
    Column("board_id", Uuid, primary_key=True),
    Column("scheme", String, nullable=False),
    Column("payload", LargeBinary, nullable=False),
    Column("record_count", Integer, nullable=False),
    Column("byte_size", Integer, nullable=False),
    Column("format_descriptor", JSON, nullable=True),
    Column("uncompressed_byte_size", Integer, nullable=True),
    Column(
        "updated_at",
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    ),
)

# 10. User Display Counters (per-user-id-enumeration design)
#
# One row per user, seeded at first-mint time (lazy upsert — see
# `CardRepository._next_display_ordinal`). Tenant-scoped via the
# `user_id` primary key itself, not a secondary column: each user
# owns exactly one counter row.
#
# Assignment mechanism (Decision 2): `UPDATE ... SET next_card_
# ordinal = next_card_ordinal + 1 RETURNING next_card_ordinal` is an
# atomic read-modify-write the row lock protects even under
# concurrent mints, once the row exists. `next_card_ordinal` /
# `next_game_ordinal` hold "the ordinal that will be assigned to the
# NEXT insert" (i.e. start at 0; the first card gets ordinal 1 after
# the increment).
#
# Renumbering never happens (gaps-on-delete, Decision 2) — a deleted
# card's ordinal is never reissued, so a user-authored reference to
# "card 3" (a screenshot, a note, a spaced-repetition history entry)
# stays valid forever even if earlier cards are removed.
user_display_counters = Table(
    "user_display_counters", metadata,
    Column("user_id", Integer, ForeignKey("users.id"), primary_key=True),
    Column("next_card_ordinal", Integer, nullable=False, default=0),
    Column("next_game_ordinal", Integer, nullable=False, default=0),
)
