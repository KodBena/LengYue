# Shipped static resources

This directory holds **immutable, read-only assets committed to git and
baked into every deployment** (local dev, test, and the Docker image) —
distinct from `backend/data/`, which is the *mutable* per-installation
directory for `cards.db` and the JWT secret, is entirely `.gitignore`d,
and in Docker is the mount point for the `cards_data` named volume.

Co-locating a shipped asset with `backend/data/` was the root cause of
a packaging defect (see `docs/docker.md` and ledger rows 806/807): the
`.dockerignore`/`.gitignore` `data/` exclusions (correct for keeping
a developer's live database out of git and out of images) swept the
static resource out along with it, and the Docker volume mount at
`/app/data` would have shadowed it even if it had been copied. A
resource that ships with the application belongs in its own
tracked, non-ignored directory — this one — never inside the mutable
data directory.

## `visit_distribution.json`

Served via `GET /resources/visit-distribution` (see
`backend/api/dependencies.py::STATIC_RESOURCE_REGISTRY` and
`backend/api/routes/resources.py`). Consumed by the frontend's
suggestion-color calibration
(`frontend/src/composables/board/suggestion-color-calibration.ts`) to
build an ECDF over KataGo visit ratios so the move-suggestion color
gradient walks its LUT uniformly across the population's natural skew,
rather than through the uncalibrated fallback ramp.

**Provenance.** The committed `visit_distribution.json` is the real
calibration dataset (1000 quantiles derived from actual KataGo visit
counts), first committed to git 2026-08-08. It previously lived only
as an untracked file at `backend/data/visit_distribution.json` on the
maintainer's machine — swept out of both git and the Docker build
context by the `data/` ignore patterns, which is the outage this
directory exists to fix. (The relocation fix was authored in a
checkout that had no copy of the file; a flagged synthetic placeholder
shipped in the branch and was replaced with the real data at merge
time by the orchestrator — see ledger row for the merge witness.)

## `workspace-document-contract.json`

This file is the canonical cross-language contract for the active Workspace
document key, every persisted numeric CardId path, and the known structural
key catalog. The backend validates
the closed contract in `domain/workspace_document_path_contract.py` (re-exported
by `domain/workspace_document_contract.py`) and loads it through
`repositories/workspace_document_contract_repository.py`. The
single traversal engine in `domain/workspace_card_ids.py` consumes the
declared path table for scanning, archival, remapping, and restoration; it
does not maintain its own copy of the nested Workspace shape.

Path markers are structural: `?` means an optional, non-null property;
`~` means a required nullable property; `!` means a required non-null
property. Markers after `[]` constrain array elements. `*?` denotes
entries that may be absent from the per-board partial map; a present null
entry is still invalid.

The backend's CardId-bearing structural models are generated from this
same path table into `domain/workspace_document_models.py`; they are not
a second hand-maintained nested shape. The generator closes the object,
array, and mapping branches needed to reach each declared CardId leaf and
uses the `structural_fields` catalog for the known `BoardState`,
`SessionState`, `ReviewSessionData`, and `ReviewCardLoadFailure` keys.
CardId path markers remain authoritative for legacy partial-document
requiredness.

Unknown fields are an explicit forward-compatibility channel, not an
accidental opacity hole. Every generated nested model uses
`extra="allow"` with `__pydantic_extra__: dict[str, JsonValue]`; unknown
JSON fields are validated and preserved by `model_dump` and by the
archive/remap/restore round trips, while non-JSON values — including
`NaN` and infinite floats — are rejected. This deliberately does not
reject fields introduced by a newer frontend.
It also does not claim recursive validation of every nested frontend
object: `object`, `array`, and `json` catalog entries validate their
container or JSON shape, not the complete game tree or every UI value.
The generated `optional_non_null_fields` ClassVar is reserved implementation
metadata; a same-named JSON extension is preserved as data but cannot alter
validation, which reads the class attribute. The small top-level
`schemaVersion` / `activeBoardIndex` / `profile` envelope remains an owned
backend contract. Runtime documents use positive
numeric CardIds and archived documents use UUID CardIds; the two states
have separate decoders. Every document `PUT` validates recursive JSON with
finite floats; the active `user_workspace_01` key additionally passes through
the runtime Workspace decoder before the upsert, while other keys retain their
generic JSON-object contract. Backup export and restore remain a second
validation boundary. From `backend/`, regenerate the models with
`python -m scripts.generate_workspace_document_models`; a committed test
checks generated-file freshness.

The frontend constant, structural catalog, and path tuple in
`src/generated/workspace-document-contract.ts` are generated from this
resource. `src/types/workspace-card-id-path-parity.ts` derives the CardId
paths recursively from `ReturnType<typeof buildPersistencePayload>` and
asserts exact equality with the generated path tuple. It also asserts
exact key-set equality for the four catalogued frontend interfaces.
Consequently a new CardId field or a missing/renamed catalogued key fails
`vue-tsc` until the canonical contract and backend models are updated
together. The generated TypeScript binding also checks field value compatibility against the catalog: scalar kinds (`string`, `number`, `integer`, `boolean`, and numeric `cardId`), object-versus-array containers, nullability, and recursive JSON-serializability of open object/array/JSON values. Compile-time negative witnesses prove that changing `BoardState.turn` from `string` to `number`, or replacing an open JSON object with a non-JSON object, fails `vue-tsc`. This does not define the complete nested game-tree or UI value schema: open fields remain open beyond their declared JSON/container contract. The value check closes the catalog-to-TypeScript scalar drift seam; it does not prove frontend/backend rollout ordering.

Do not edit the generated TypeScript by hand. From `frontend/`, run
`npm run contract:workspace-document:generate` after changing the JSON.
`npm run contract:workspace-document:check` and `frontend-static-ci`
verify that the checked-in generated module matches this authority.

## Adding a new shipped resource

1. Drop the file here (`backend/resources_data/`), not in
   `backend/data/`.
2. Register it in `STATIC_RESOURCE_REGISTRY`
   (`backend/api/dependencies.py`).
3. Done; no service, adapter, or route change required.
