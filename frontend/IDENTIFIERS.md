# Frontend identifier map

A namespace repository for the SPA: every *identifier type* in the
frontend, with its primitive, encoding, origin class, construction
site, lifetime, cardinality, and soundness notes. Use this to answer
"what identifiers exist, how is each constructed, what is its lifetime
and representation cost" without trawling the type catalog — since the
2026-06-10 split (history-lessons audit §3.15) the per-domain modules
under `src/types/` plus `src/store/schema.ts`, barreled through
`src/types.ts` — which mixes identifier types with value objects,
state containers, and the `GlobalStore` schema.

This is the identifier-subset companion to `frontend/FILES.md` (the
per-file navigation map). Where FILES.md answers "where does this
concern live," this map answers "what is this id, and where does it
come from."

**This is a lookup reference, not an end-to-end orientation
document.** Partial consultation is the intended consumption mode —
read the rows you need. The read-end-to-end discipline that governs
`frontend/CLAUDE.md`, the ADRs, and the handoff (ADR-0002 applied to
documentation) **does not apply to this file**, exactly as it does
not apply to FILES.md.

**Companion docs.**

- `frontend/FILES.md` — the per-file navigation map this mirrors.
- `frontend/CLAUDE.md` — authoring discipline; the "Type-driven
  design" section is the normative source for branded-type
  construction (construction goes through the ACL or a dedicated
  factory; raw `number`/`string` does not flow through the domain;
  an `as` cast needs a justifying comment or it doesn't ship).
- `src/types.ts` — the barrel over the declaration sites: identifier
  types below are declared in `src/types/ids.ts` (the agnostic brands
  and `Brand<>` itself), `src/types/game.ts` (the game-coupled
  brands), `src/types/knobs.ts` (`KnobId`, `StorePath`), and
  `src/store/schema.ts` (`NavNodeId`, the identity fields). Not
  covered: `src/types/backend.ts` (the OpenAPI-generated wire
  schemas, which are **excluded** from this catalog — they are not
  domain identifiers, they are the wire boundary the ACL re-brands
  across).
- `docs/adr/0003-frontend-portability-and-domain-boundaries.md` —
  the band definitions (`[B1]`/`[B2]`/`[B3]`) referenced per-id below.

## Scope

This catalog covers identifier types declared in the type catalog
(`src/types/*.ts` and `src/store/schema.ts`, re-exported through the
`src/types.ts` barrel). It does **not** cover:

- Wire schemas in `src/types/backend.ts` (OpenAPI-generated; the
  snake_case shapes the ACL consumes, not domain identifiers).
- Unbranded id-shaped fields on the proxy wire surface — see the
  "Unbranded id-shaped fields" note below for the two that exist
  (`terminateId`, `clusterId` in `src/engine/katago/types.ts`).

## The three encodings

"Identifier" spans three distinct mechanisms in this codebase. The
catalog records which each id uses, because the construction and
soundness story differs per mechanism:

- **`Brand<K, T>`** (`type Brand<K, T> = K & { readonly __brand: T }`,
  `src/types/ids.ts:18`) — a Haskell-style phantom newtype: runtime-identity
  with the primitive `K`, typecheck-distinct via the phantom
  `__brand` field. The majority mechanism. Construction is an
  identity-function cast (`s as BoardId`) at a factory or the ACL.
- **Template-literal union** — `NavNodeId = `game:${number}` |
  `root:${number}`` (`src/store/schema.ts:751`). The discriminator is a
  *structural property of the value*, not a phantom tag, so the
  brand is self-describing and JSON-round-trips without an erase
  step. One inhabitant.
- **Bare alias** — `StorePath = string` (`src/types/knobs.ts:48`).
  Deliberately and documentedly unbranded: its header names the
  deferred v2 (`Path<GlobalStore>`) and the interim runtime guard
  (`src/lib/knobs.ts::validateRegistry`). One inhabitant; the
  non-brand is the documented decision, not an omission.

## Catalog

### Server-persisted UUIDs (`Brand<string, …>`)

These cross the wire to a backend UUID-typed column or persist to a
synced document, and are re-branded from a wire value at the ACL or
constructed client-side as an RFC4122 v4 UUID.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `BoardId` | string | client UUID (RFC4122 v4) | factory `asBoardId` (`board-factory.ts:20`); created at `board-factory.ts:62` via `asBoardId(generateUUID())`; ACL re-brand from wire at `library-service.ts:95,109,135,141` and `analysis-persistence-service.ts:176` | persisted (crosses wire to `analysis_bundles.board_id`; survives in synced docs) | ~1–20 open boards | Sound at the factory/ACL. Redundant casts downstream: `App.vue:66`, `ReviewSessionPanel.vue:48`, `SidebarWidget.vue:32` (the source `BoardState.id` is already `BoardId`, `src/types/game.ts:89`). The two re-id-to-retain-a-tab sites are clean as of 2026-06-10: `loadIntoBoard.ts:55` (assignment with the "both sides are branded" comment) and `useReviewSession.ts:264` (the former `as any` there, this row's old `[leaky]` example, was removed in the cast-hygiene arc — `BoardState.id` is a mutable `BoardId`, so the re-id is plain assignment). |
| `AnalysisTabId` | string | client UUID | `AnalysisTabsEditor.vue:47` (`crypto.randomUUID() as AnalysisTabId`); single canonical construction site, self-documented at `:45` | persisted (user tab layout in `AppSettings.analysisTabs`) | ~1–20 user tabs | Sound; single justified site. |
| `BookmarkId` | string | client UUID | `useQeubo.ts:842` (`generateUUID() as BookmarkId`); single construction site | per-session (qEUBO/PBO bookmarks; pinned ones persist to `qeuboPinnedBookmarks`) | ~0–dozens | Sound; single site. |

### Server-persisted numeric primary keys (`Brand<number, …>`)

Backend row ids. The ACL is the only place the raw `number` becomes
the brand; everything downstream should treat them as opaque.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `CardId` | number | server PK | ACL re-brand at `backend-service.ts` (`raw.id as CardId`, etc.) | persisted (DB row id; flows in synced docs and the card forest) | large (100s–1000s in a real deck) | Sound at the ACL. **Brand-stripped downstream** past the ACL via `as unknown as number`: `useMinting.ts:50` (justified, `:42`), `useCardTreeData.ts:282,452,482`, `useCardTreeHydration.ts:44`, `card-tree-echarts.ts:249`, `ForestDirectory.vue:237`. See `[leaky]` erosion (b). **Per-user-id-enumeration design** (`.claude/dispatch-reports/per-user-id-enumeration-design.md`): `id`/`CardId` stays the raw PK — a named allowlist exception alongside `GET /cards/{card_id}`'s path param — because it's the addressing value every already-fetched, tenant-scoped card round-trips through (PATCH, review, card-tree parent linking, `known-positions.ts`'s `ContentHash → CardId` map). `CardDisplayOrdinal` (below) is the non-leaking sibling for anything a user *reads*. |
| `GameSourceId` | number | server PK | ACL re-brand at `backend-service.ts` and `library-service.ts` (`wire.id as GameSourceId`) | persisted (DB row id) | ~10s–100s | Sound at the ACL. Same `as unknown as number` stripping at `ForestDirectory.vue:236`. See `[leaky]` erosion (b). Same per-user-id-enumeration framing as `CardId` above — still the addressing value for `/library/games/{id}`. **Browse-leak-fix** (ledger rows 417/423) closed the `/stats/forests` + `/lineage/*` deferred exception this row used to name: those endpoints no longer surface `GameSourceId` at all — `ForestStat`/`RootGroup`/`CardLineageTree` carry `GameDisplayOrdinal` instead. |
| `CardDisplayOrdinal` | number | server-computed, per-user counter | ACL re-brand at `backend-service.ts::mapToReviewCard` (`raw.display_ordinal as CardDisplayOrdinal`) | persisted (`card.display_ordinal`) | small, per-user (starts at 1) | Sound; single ACL site. Display-role only — never round-tripped as a reference; distinct brand from `CardId` prevents accidental interchange. Display sites: `card-tree-echarts.ts`'s on-canvas node label. |
| `GameDisplayOrdinal` | number | server-computed, per-user counter | ACL re-brand at `library-service.ts::fromWireGameListItem`/`fromWireGame` and `backend-service.ts::mapForestStat`/`mapResolvedRoot`/`fetchTreeByRoot` (`raw.display_ordinal`/`raw.game_source_display_ordinal as GameDisplayOrdinal`) | persisted (`game_source.display_ordinal`) | small, per-user (starts at 1) | Sound; multiple ACL sites (list + detail projections, plus the browse-leak-fix additions). Display sites: `LibraryTable.vue`'s `#` column, `ForestTreeNav.vue`'s game-id chip. **Browse-leak-fix** (ledger rows 417/423): also the `NavSelection`'s `{kind:'game'}` payload and `ForestNavGameNode.gameSourceId` — the per-user-scoped addressing value the Forest navigator now selects/groups by, replacing the raw `GameSourceId`. |
| `CardPublicId` | string (UUID) | server-minted at card-creation | ACL re-brand at `backend-service.ts::mapToReviewCard`/`mapForestStat`/`mapResolvedRoot`/`fetchTreeByRoot` (`raw.public_id`/`raw.root_card_public_id as CardPublicId`) | persisted (`card.public_id`, unique) | large (100s–1000s in a real deck) | Sound; multiple ACL sites. Reference-role opaque handle, `card`'s sibling of `GameSourceId`'s `client_game_id`/`BoardId` counterpart. **Browse-leak-fix** (ledger rows 417/423): now genuinely consumed as a request-addressing value — `POST /lineage/tree-by-root`'s `root_card_public_id` body field, `NavSelection`'s `{kind:'root'}` payload, `ForestNavRootNode.rootCardId`, `CardLineageTree.rootCardPublicId`, `RenderTree.rootCardId`, `CardTreeWidget`'s `forestStats` Map key and `collapse-tree` emit. Closes the "not yet consumed" gap this row used to name. |

### Server-derived content hashes

Not an entity identity — a `ContentHash` identifies a *position*, not a
row; several `CardId`s can share one (a duplicate mint). Card-position-
annotations Stage A.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `ContentHash` | string | server-computed SHA-256 (lowercase hex) | ACL re-brand at `backend-service.ts` (`mapToReviewCard`'s `raw.content_hash as ContentHash`; `hashPosition`'s `raw.content_hash as ContentHash`; Stage B's `hashPositionsBatch`'s `raw.content_hashes as ContentHash[]`) | per-session (known-positions map / node-position-hashes cache); not itself persisted client-side | one per distinct owned position (≤ card count) for known-positions; one per hashed tree node for node-position-hashes | Sound at the ACL — three construction sites (single, matches the wire's `content_hash: string`; batch, matches `content_hashes: string[]`), all re-branding backend output (`domain.card.Card._serialize_content_hash` / `PositionHashResponse.content_hash` / `PositionHashBatchResponse.content_hashes`). Consumed by `state/known-positions.ts`'s `Map<ContentHash, CardId>` and (Stage B) `state/node-position-hashes.ts`'s `Map<NodeId, ContentHash>`. |

### Local ids (board-scoped, not server-issued)

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `NodeId` | string | local id — `'root-'+short` / `'node-'+short` (short = `Math.random().toString(36)`, **not** a UUID) | factory `asNodeId` (`board-factory.ts:21`); roots at `board-factory.ts:50` (`asNodeId('root-'+uuid())`); SGF-loaded nodes at `sgf-loader.ts:74` (justified single-site brand mint `('node-'+uuid()) as NodeId`, threaded through `transform`/`hydrate` — replaced the three bare `as any` at the former `:76,77,89` in the 2026-06-10 cast-hygiene arc); a fresh node in `logic.ts:116` (`'node-'+Math.random()… as NodeId`); ACL re-brand at `analysis-persistence-service.ts:163` | per-session board-scoped; **some persist** as ledger / trajectory composite keys (see "representation cost" below) | **Highest in the system**: one per game-tree node, ~340–1000+ per board × N boards | **`[leaky]`** — the soft underbelly. **27** raw `rg "as NodeId" src` line matches (re-measured 2026-06-10 after the branded-path-types arc retired 14 redundant element/array re-casts at path consumers; 8 of the 27 are prose mentions in comments, not casts, and 2 are the vacuous empty-path mints in `useVariationPath.ts:29,45`). Two distinct causes, only one self-inflicted: (1) `Object.keys(board.nodes)` returns `string[]` though `board.nodes` is `Record<NodeId, GameNode>` (`src/types/game.ts:98`) — a TypeScript limitation, the cast is unavoidable and the `useActivePath.ts:19-23` comment names it the "Category C" boundary; (2) genuine self-inflicted widening, e.g. `useActivePath.ts:14-15` declares `path: string[]` / `currId: string` instead of `NodeId`, forcing the re-brand at `:24` (the former `useReviewSession.ts` examples were retired by the branded-path-types arc). Two generators mean **NodeId is not UUID-shaped**, so any consumer assuming a `'\|'`-free UUID form is on thin ice (`stability-trajectory-store.ts` embeds it in a `\|`-delimited key — safe only because the short form has no `\|`). See erosion (a). |

### Branded path shapes (`Brand<NodeId[], …>`)

Not per-entity identities — composite *shape* brands over `NodeId[]`
(the brand is on the array, not the elements), declared next to
`NodeId` in `src/types/game.ts:75-76`. They close the
root→leaf-vs-root→current confusion class the 2026-05-15 match
postmortem records (two shipped bugs; §5b's deferred intensification,
executed via history-lessons audit §3.4 / work-status item
`branded-path-types`). The named union `RootedPath`
(`src/types/game.ts:88`) is the sanctioned either-shape acceptor for
consumers that operate on a caller-supplied line with explicit turn
indices (`analysis-service.ts::analyzeRange`); widening a parameter
back to bare `NodeId[]` is the silent erasure the union exists to
avoid. **Array operations (slice / concat / map) erase these brands**
— re-branding goes through the named producers below, never an inline
cast.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `RootToLeafPath` | NodeId[] | derived tree-walk — root → the active variation's leaf (via `activeChildIndex`) | sole producer `getActiveVariationPath` (`engine/util.ts:76` mint); two vacuous empty-path mints (`useVariationPath.ts:29,45`, justified — no board resolved) | ephemeral (per-call / per-computed; never persisted) | one per consumer per recompute | Sound; single producer plus the justified empties. Threaded through `useVariationPath` (`ComputedRef<RootToLeafPath>`) into the chart substrate (`useAnalysisTimeline`, `useChartNavigation`, `useEnrichedData`, `useStabilityMetrics`, `useStabilityCrossCorrelations`, `useTriangularHeatmap`). |
| `RootToCurrentPath` | NodeId[] | derived tree-walk — root → an explicitly-named position ("current" is the canonical role; the position is always an explicit parameter, never global cursor state) | producers `getPath` (`engine/navigator.ts:31` mint) and the named prefix conversion `rootToCurrentPrefix` (`engine/navigator.ts:47` mint); test-fixture mint in `tests/unit/engine/analysis/review-scoring.test.ts:75` | ephemeral; never persisted | one per consumer per call | Sound; two named producers + the standard test-fixture mint. Required by the per-move-scoring seam (`engine/analysis/review-scoring.ts::scorePerMoveDelta`) and produced at the analysis-query move-list sites (`buildAnalyzeQuery`, `analyzeActiveNode`). |

### Static config-key vocabularies (`Brand<string, …>`)

These are not generated per-entity; they are fixed string vocabularies
(persistence keys, action ids, registry keys) where the brand prevents
typos from silently mis-routing.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `KeybindingActionId` | string | static literal (`<domain>.<verb>`) | factory `asActionId` (`composables/keybindings-catalog.ts:44`) feeding the `ACTIONS` const (`keybindings-catalog.ts:57-78`, `as const satisfies Record<string, KeybindingActionId>`); `Object.keys` re-brand at `keybindings-capture.ts:183` | persisted (rebind overrides in settings) | 20 declared (grows with actions) | Sound; dedicated factory + a satisfies-checked catalog (id literals pinned by the catalog's persisted-id test). |
| `AnalysisPanelId` | string | static literal (frozen persistence keys) | factory `pid` (`panel-ids.ts:15`); the `PANEL_ID` SSOT | persisted (an `AnalysisTab.panelIds` references these; renaming orphans saved tabs — `src/types/ids.ts:109-117`) | ~10 panels | Sound; dedicated factory, frozen-forever contract documented. |
| `KnobId` | string | static literal (`<domain>.<name>`, registry keys) | **no single factory**: string-template `` `qeubo.${name}` as KnobId `` at `useQeubo.ts:140`, `PaletteEditor.vue:99,127`; `key as KnobId` casts at `KnobRegistryEditor.vue:55`, `defaults.ts:471` | persisted (knob registry on the profile) | ~10s–100s | Mild `[leaky]` — branded at 4+ template sites rather than one constructor. Low cardinality and semantically-string, so the leak is cosmetic, not load-bearing. |
| `ExtractorId` | string | static vocabulary — keys of the open-ended `STABILITY_EXTRACTORS` map | authoritative construction at the map literal (`stability-extractors.ts`, one array cast); `DEFAULT_EXTRACTOR_ID` for the panel default | session (composable params, trajectory composite-key component) | ~6 | Sound; single construction site. Component of the `stability-trajectory-store` key. |
| `MetricId` | string | static vocabulary — keys of the open-ended `STABILITY_METRICS` map | authoritative construction at the map literal (`lib/stability-trajectory.ts`, one array cast); `DEFAULT_METRIC_ID` for the panel default | session (composable params, metric selector) | ~4 | Sound; symmetric sibling of `ExtractorId` (branded together so the two parallel stability vocabularies can't be swapped). |

### Derived content hashes (`Brand<string, …>`)

Not per-entity identities — DJB2 hashes over a structured analysis descriptor,
branded distinct so the analysis-ledger's two provenance-stratified stores
cannot be cross-read: a `RawKey` against the enrichment store (or an
`EnrichedKey` against the raw store) is a **compile error** (ADR-0002's
strongest channel). See `state/analysis-ledger.ts` and the stratification
consult (`docs/notes/consult/opus-consult-2026-06-08-ledger-keying-typeful-defense.md`).

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `RawKey` | string | derived DJB2 hash of `{overrideSettings [domain-bound], model [domain-bound]}` (palette-independent; legs band-called per the keyed-cache rule in `frontend/CLAUDE.md` "Type-driven design" — the keying machinery itself is agnostic) | sole factory `deriveAnalysisKeys` (`state/analysis-config.ts`); re-branded at `analysis-bundle.ts` replay via the `r:` configHash-prefix split | per-session (ledger raw-store key); persisted inside bundles under an `r:`-prefixed configHash | ~1–few per session (one per model×overrides) | Sound; single factory. Bucket key, not a collision-free identity — DJB2 birthday bound, identical to the prior single composite hash. Prefix audit answered safe (2026-06-10 history-lessons audit §3.5): `r:` mints only in `projectLedgerToBundle`, parses only in `replayBundleIntoLedger`; legacy persisted values (bare DJB2 hex / `default`) cannot start with `r:` (no `:` at index 1). |
| `EnrichedKey` | string | derived DJB2 hash of `{analysis_config [domain-bound], overrideSettings [domain-bound], model [domain-bound]}` (legs band-called per the keyed-cache rule in `frontend/CLAUDE.md` "Type-driven design" — the keying machinery itself is agnostic) | sole factory `deriveAnalysisKeys` (`state/analysis-config.ts`); **byte-equal to the legacy composite `configHash`**; re-branded at `analysis-bundle.ts` replay (`e:` prefix + legacy bare-hash branch) | per-session (ledger enrichment-store key); persisted inside bundles | ~1–dozens per session (one per palette×overrides×model) | Sound; single factory. Back-compat: equal to the pre-stratification hash so legacy persisted bundles' `config_hash` resolves as the enriched key. Prefix audit answered safe (2026-06-10 history-lessons audit §3.5): `e:` mints only in `projectLedgerToBundle`, parses only in `replayBundleIntoLedger`; legacy values (bare DJB2 hex / `default`) cannot start with `e:` (no `:` at index 1). |

### Ephemeral & discriminated string brands (analysis + card-tree + game-tree + render-resource) (`Brand<string, …>`)

`BranchKey` is an ephemeral directed game-tree edge identity; `QueryId` is an ephemeral SPA-minted correlation id; `CardTreeExpandKey` is a discriminated per-card key (`String(cardId)` vs `bucket:<cardId>`);
`SpriteKey` is a composite render-resource cache key. All branded so a bare
string can't slip into the maps / signatures they key.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `QueryId` | string | SPA-minted, semantic-prefixed (`range`/`ponder`/`play`/`query`/`match`-`<…>`); echoed back by the proxy as the wire `id` | sole factory `asQueryId` (`services/query-id.ts`); the wire-response `id` is re-branded through it at the analysis-service / `usePlayFromPosition` correlation boundary (justified ACL casts — the proxy echoes the SPA's own id) | session-ephemeral (analysis-service bookkeeping maps + queue telemetry); never persisted | ~1–100s per session | Sound; single factory. The wire `KataGoAnalysisQuery.id` stays `string` (the serialized form); the brand lives on the SPA bookkeeping side. |
| `CardTreeExpandKey` | string | discriminated: `String(cardId)` (a card row) or `bucket:<cardId>` (a cold-leaf bucket header) | factories `cardExpandKeyFor` / `bucketIdFor` (`useCardTreeProjection.ts`); shape discriminator `isBucketKey` | persisted (`CardTreeNavState.manuallyExpanded`, per-board UISession) | ~0–dozens per board | Sound; two named factories are the only construction sites. Persisted brand erases to string in JSON; only ever written via the factories. |
| `BranchKey` [B2] | string | composite directed edge `(parent NodeId, child NodeId)`; both endpoint identities are the complete dependency set | sole factory `treeBranchKey` (`composables/forest/useTreeExpansion.ts`); length-prefixed pair encoding | ephemeral per `TreeWidget` instance; never persisted | at most the visible variation edges for one tree | Sound; length-prefix encoding is injective for arbitrary NodeId string contents, with no UUID or delimiter-safety assumption. |
| `SpriteKey` | string | composite `${color}-${rpx}` over the stone-sprite store's full dependency set — `color` [domain-bound] (StoneColor being drawn), `rpx` [agnostic] (device-pixel sprite radius); legs band-called per the keyed-cache rule in `frontend/CLAUDE.md` "Type-driven design" | sole factory `spriteKey` (`composables/cards/thumbnail-render-resources.ts`); declaration carries the dependency-set contract (`src/types/game.ts`) | session-ephemeral (shared sprite store; never persisted) | a few (colours × on-screen radii) | Sound; single factory, module-private — no consumer ever constructs or parses one. |
| `BranchRangeKey` [B2] | string | composite: the ordered sequence of `${decisionNodeId}:${chosenChildId}` pairs (`|`-joined) at every node along the active `RootToLeafPath` with more than one child — `decisionSequence` [tree-positional] is the sole leg (no Go content, no palette/config dependence; band-called per the keyed-cache rule in `frontend/CLAUDE.md` "Type-driven design"). A single-child node contributes nothing, so the key is stable across ordinary forward play and changes only when an ancestor's `activeChildIndex` genuinely diverges (a branch switch) | sole factory `deriveBranchRangeKey` (`composables/analysis/branch-range-key.ts`) | per-board, persisted as the key-space of `BoardState.analysisRanges` (design proposal §1 Candidate C; commissioner adjudication, ledger rows 112/119 — the map is deliberately UNCAPPED, no LRU) | unbounded per board (one per distinct branch stem a user has visited; growth is bounded in practice by session-visited branches, not enforced) | Sound; single factory. Legacy-blob carry-over: schema migration 61 → 62 (`store/migrations.ts`) computes this same key from a frozen blob's current active path to convert a pre-existing single-slot `analysisRange` — that computation is intentionally inlined there (frozen migration body) rather than importing this factory. |

### Ephemeral indices (`Brand<number, …>`)

Derived, per-render index newtypes. Never persisted as ids in their
own right (though `PlyIndex` endpoints persist inside
`BoardState.analysisRange`). The pair exists to prevent off-by-colour
bugs — the two count moves in different spaces.

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `ColorMoveIndex` | number | derived index — 0-indexed within one colour's move sequence (native to KataProxy's triangular heatmap) | checked mint at `composables/analysis/useTriangularHeatmap.ts::colorMoveIndexFromNumber`; `useAnalysisProjection.ts:75`; justified re-mints at `MergedDeltaPanel.vue:259,276,288` | ephemeral (per-render) | bounded ~340 | Sound by design. Forward conversion to `PlyIndex` through `colorMoveToPly`; inverse `plyToColorMove` rejects wrong-parity plies (`null`). Rationale at `src/types/game.ts:23-42`. |
| `PlyIndex` | number | derived index — 0-indexed position into a `variationPath: NodeId[]` (PlyIndex 0 = root) | output of `colorMoveToPly` in `useTriangularHeatmap.ts`; endpoints in `BoardState.analysisRange: [PlyIndex, PlyIndex]` (`src/types/game.ts:110`) | ephemeral; range endpoints persist | bounded ~340 | Sound by design; `plyToColorMove` accepts only the parity belonging to its colour and returns `null` otherwise. |

### Template-literal id

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `NavNodeId` | string | composed literal `game:${id}` / `root:${id}` | `useForestNavigation.ts:113,117` (`` `game:${gameSourceId}` as NavNodeId ``) | persisted (`UISession.forestNav.expanded`) | ~10s–100s | Sound; the `game:`/`root:` discriminator is structural (self-describing), so this is **not** `Brand<>`-based. Serializable to JSON without an erase step. |

### Bare alias (documented non-brand)

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `StorePath` | string | dot-separated `GlobalStore` path string | n/a (`= string`, no brand) | persisted (inside `KnobDecl`) | low | Deliberately unbranded (`src/types/knobs.ts:38-48`): the header defers the v2 `Path<GlobalStore>` discriminated union and names the interim runtime guard `validateRegistry`. A documented decision, not a missing brand. |

### Under-determined identity ids (`Brand<string, …>`)

| Name | Prim. | Origin | Construction | Lifetime | Cardinality | Status / notes |
|------|-------|--------|-------------|----------|-------------|----------------|
| `ProfileId` | string | server UUID (intended) / **NIL-UUID sentinel (actual)** | **only** the NIL-UUID sentinel: `store/index.ts:81,691`, `defaults.ts:602` (`NIL_UUID as ProfileId`). **No re-brand from a real server value exists anywhere in `src/`.** | persisted (the identity field on `ProfileState`/`SessionState`) | 1 | **`[under-determined]`** — see prose below. |
| `SessionId` | string | server UUID (intended) / **NIL-UUID sentinel (actual)** | **only** the sentinel: `store/index.ts:80,690` | persisted | 1 | Same as `ProfileId`. |

`ProfileId` and `SessionId` are branded fields (`ProfileState.id`,
`SessionState.id`/`SessionState.profileId`, `src/store/schema.ts:813,822,823`)
whose only *constructed* value across the whole SPA is the NIL-UUID
sentinel `'00000000-0000-0000-0000-000000000000'` (`defaults.ts:12`).
There is no `as ProfileId` / `as SessionId` re-brand from a wire value.
After login, the store's `profile`/`session` are hydrated by
`deepMerge` from a synced document (`store/index.ts:600-601`), and the
*authenticated identity* is tracked separately on `AuthState` as
`userId?: number` (`useAuth.ts:129`, set from `/auth/me`'s `me.id`) —
a **bare, unbranded `number`**, not a `ProfileId`. The branded ids
thus name an intended server-UUID namespace that the current data flow
never populates with a real value. This is recorded honestly rather
than smoothed over; firming it up (does the synced document ever carry
a real profile/session UUID? should `AuthState.userId` be branded?) is
maintainer-directed work.

## Where representation cost is load-bearing

This section is *descriptive*, a bridge to a future memory-profiling
discipline — not a prescription to migrate anything. The project's
perf discipline is counts and retained size, not absolute heap
(ADR-0009); the rule below follows from it.

Of the string-branded ids, **`NodeId` is the only one where the
string-vs-number representation tradeoff plausibly bites.** It has the
highest cardinality (one per game-tree node, ~340–1000+ per board ×
N boards), and — unlike the others — it is allocated into composite
`Map`-key substrings on the **hot proxy-stream path**, per packet:

- `state/analysis-ledger.ts:23` keys an inner `Map<NodeId, …>` by the
  `NodeId` directly, and emits a changed-key signal `` `${hash}:${nodeId}` ``
  (`:52,182`) per record.
- `state/stability-trajectory-store.ts:46,52` keys trajectories by
  `` `${configHash}|${extractorId}|${nodeId}` ``, built per extractor
  per packet in `record` (`:108-114`).

Every other id is either already a `number` (`CardId`,
`GameSourceId`, `ColorMoveIndex`, `PlyIndex`), low-cardinality
(`BoardId`, `AnalysisTabId`, `AnalysisPanelId`, `KnobId`,
`KeybindingActionId`, identity ids), or semantically-string
(`NavNodeId`, whose `game:`/`root:` discriminator *is* the value).
For those the representation choice is not load-bearing.

**Caveat, and the reason this is descriptive only:** the retained
delta from migrating `NodeId` to a numeric handle is not known.
Map-key strings may already be interned, the per-packet allocations
may be short-lived (collected before they accumulate), and the
short-id form is human-readable in DevTools (a deliberate choice —
`board-factory.ts:25-28`). **Measure the retained-size delta on a
realistic workspace before treating this as actionable.** It is named
here so a future memory-profiling pass has a starting hypothesis, not
because a migration is warranted today.

## Unbranded id-shaped fields (out of scope, recorded for completeness)

Two id-shaped fields on the proxy wire surface are deliberately
unbranded — they are proxy wire vocabulary (`[B3]`), bounded by what
`src/engine/katago/types.ts` documents, not domain identifiers:

- `terminateId: string` (`src/engine/katago/types.ts:318`).
- `clusterId?: string | number` (`src/engine/katago/types.ts:333`).

These are not in the catalog because they never enter the domain as
branded handles; they are consumed and discarded at the proxy
boundary.

## Known erosions (documented, not yet fixed)

In the spirit of FILES.md's immature-files allowance, the soft spots
are surfaced here rather than hidden. Each carries a status tag.
**These are documented, not scheduled — fixing any of them is
separate, maintainer-directed work. Do not refactor code off the back
of this map.**

- **(a) `[leaky]` — `NodeId` cast proliferation.** 27 raw
  `rg "as NodeId" src` line matches (re-measured 2026-06-10 after the
  branded-path-types arc; see the `NodeId` row for the breakdown —
  8 of the 27 are comment mentions, not casts). Two causes (see the
  `NodeId` row): the unavoidable
  `Object.keys(Record<NodeId, …>) → string[]` limitation, and genuine
  self-inflicted widening where a local is typed `string` instead of
  `NodeId` and re-branded later. `useActivePath.ts:14-15` remains the
  standing example of the self-inflicted class — and the
  branded-path-types arc adds a second axis to its honesty deficit:
  it is an unbranded root→current producer (a hand-rolled duplicate
  of `getPath`'s walk, reading the `activeBoard` global rather than
  taking the position explicitly) that sits entirely outside the new
  `RootToCurrentPath` brand's coverage. It currently has **no
  importers under `src/`** (checked 2026-06-10), so the erosion is
  inert; it was deliberately left untouched by that arc (fixing or
  retiring an importer-less file is maintainer-directed work, per
  this section's own preamble). The self-inflicted subset is the
  fixable part; the `Object.keys` subset wants a small typed-keys
  helper if it is ever addressed. Compounding risk: the two-generator
  origin means `NodeId` is **not UUID-shaped**, so any code assuming a
  delimiter-free UUID form (e.g. the `|`-delimited trajectory key) is
  correct only by the short form's accident, not by contract.

- **(b) `[leaky]` — brand-stripping past the ACL.** The invariant is
  that brands erase *only* at the ACL (`backend-service.ts`,
  `library-service.ts`). It is violated downstream by 9
  `as unknown as number` sites in UI / echarts code (`useMinting.ts:50`,
  `useCardTreeData.ts:282,452,482`, `useCardTreeHydration.ts:44`,
  `card-tree-echarts.ts:249`, `ForestDirectory.vue:236,237`) that
  strip `CardId`/`GameSourceId` back to raw `number` for a wire-shaped
  payload or a thumbnail-cache key. Only `useMinting.ts:42` carries a
  justifying comment; the rest are bare. These belong behind a
  re-brand helper at the call boundary, not scattered double-casts.

- **(c) `[under-determined]` — `ProfileId` / `SessionId`.** Branded
  identity fields whose only constructed value is the NIL-UUID
  sentinel; the real identity is an unbranded `AuthState.userId: number`.
  See the "Under-determined identity ids" prose above.

*(Erosion (d) — the `[dead]` `CardSetKey` / `ReviewSessionId` brands —
was retired 2026-06-10: the types.ts split (history-lessons audit
§3.15) deleted both after re-verifying zero references at HEAD.)*

## Cross-references

- `frontend/FILES.md` — the per-file map this mirrors.
- `frontend/CLAUDE.md`, "Type-driven design" — the normative
  construction discipline (factory or ACL; `as` needs justification).
- `docs/adr/0003-frontend-portability-and-domain-boundaries.md` —
  the band vocabulary; most ids here are `[B2]` (game-tree-coupled,
  e.g. `NodeId`, the index newtypes) or `[B3]` (Go/KataGo-bound),
  with the identity and config-key ids `[B1]`.
- **Cross-boundary sibling.** The proxy (`proxy/`, KataProxy)
  performs the analogous discipline on its own side: the four
  namespaces a proxy chain crosses — `ClientId → InternalId →
  CanonicalId → WireId` — are distinct branded types via
  `typing.NewType` (runtime-identity with `str`, typecheck-distinct),
  with the framework parameterised on the upstream/downstream
  namespace pair. See the umbrella `CLAUDE.md`'s proxy section and
  `proxy/docs/roadmap-identity-type-branding.md`. The SPA's
  `Brand<K, T>` is the TypeScript analogue of the proxy's `NewType`
  brands; this map is the frontend sibling of that namespace
  contract.

## Updating this map

Mirrors FILES.md's "Updating FILES.md when files change":

- **Add a branded id** → add a row to the right group (origin /
  lifetime class), with primitive, encoding, construction site,
  lifetime, cardinality, and a soundness note. Same PR.
- **A construction site moves** → update its `file:line` in the row.
- **Delete a type** → remove its row (and any `[dead]` entry).
- **Fix an erosion** → drop its status tag (`[leaky]` /
  `[under-determined]`) and update the "Known erosions" section.
- **Promote an under-determined id** (e.g. a real `ProfileId`
  re-brand lands) → move it out of the under-determined group and
  retire erosion (c).

Drift between a row's construction-site citation and the actual code
is the silent-failure mode this map exists to surface (ADR-0002
applied to documentation). The immature-files allowance applies: an
id whose role is still settling should be represented honestly with a
status tag rather than wedged into a clean-sounding line.
