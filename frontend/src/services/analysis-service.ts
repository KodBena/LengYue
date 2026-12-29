/**
 * src/services/analysis-service.ts
 * Bridges KataGo (Turns) to the Ledger (Nodes).
 * License: Public Domain (The Unlicense)
 */

import { KataGoClient } from '../engine/katago/katago-client';
import {
  type Player,
  type KataCoord,
  type KataAnalysisResponse,
  type KataErrorResponse,
  type WinrateFraming,
  type KataGoActionQuery,
  type KataGoResponse,
} from '../engine/katago/types';
import {
  resolveWinrateFraming,
  normalizePacketToWhiteFraming,
} from '../engine/katago/winrate-framing';
import {
  finalizeAnalysisRouting,
  type UnroutedAnalysisQuery,
} from '../engine/katago/query-routing';
import {
  parseVersionResponse,
  parseModelsResponse,
  requiresDeltaAnalysisRefusal,
} from '../engine/katago/version-probe';
import {
  buildPerQueryCapabilities,
  shouldWarnTranspositionUnmet,
  shouldRequestStencilCoverSources,
  shouldWarnStencilCoverUnmet,
} from '../engine/katago/capability-injection';
import {
  type BoardId,
  type RootedPath,
  type RawKey,
  type EnrichedKey,
  type QueryId,
  type NodeId,
  type GameNode,
  type ReadyBoardAnalysisViewContext,
} from '../types';
import { asQueryId } from './query-id';
import {
  QueryAnalysisChannel,
  type QueryAnalysisListener,
} from './query-analysis-channel';
import { moveToKataCoord, getActiveVariationPath, getBoardSize, getKomi, getInitialStones, getInitialPlayer, getRulesetResolution, pathHasMidTreeSetup } from '../engine/util';
import { rulesetToWireName } from '../engine/rulesets';
import { rootToCurrentPrefix } from '../engine/navigator';
import { store, mutateBoard, setSelectedModel } from '../store';
import {
  registerBoardCloseHandler,
  registerWorkspaceResetHandler,
  TeardownOrder,
} from '../store/teardown-registry';
import { pushSystemMessage } from './system-message-sink';
import { tryUserTimingMeasure, tryUserTimingNow } from '../utils/user-timing';
// Owner module for the `store.engine` subtree (connect /
// disconnect-reset / info / selection / metrics) — this service holds
// the transport and the per-query bookkeeping; the store writes go
// through the named owner functions. See engine-connection.ts's
// header for the ownership rationale and the preserved-semantics
// records (resetWorkspace's deliberate non-reset; the
// restartActiveAnalyses "active" = in-flight decision the
// restart-thunk reap in `onAnalysisUpdate` implements).
import {
  markEngineConnected,
  applyEngineDisconnectReset,
  setEngineInfo,
  refreshEngineVersion,
  recordPacketRate,
  markWatchdogPingPending,
  recordWatchdogPong,
  recordLastResponseBoard,
} from './engine-connection';
import { ledger } from '../state/analysis-ledger';
import { stabilityTrajectoryStore } from '../state/stability-trajectory-store';
import { analysisPersistenceService } from './analysis-persistence-service';
import {
  deriveBoardAnalysisViewContext,
} from '../state/analysis-config';
import { KATAGO_WS_URL } from '../config/env';
import {
  KATAGO_FIRST_REPORT_FLOOR_S,
  ENGINE_METRICS_TICK_MS,
  ENGINE_HEARTBEAT_POLL_MS,
  monotonicNow,
  monotonicElapsedMilliseconds,
  type DiagnosticTimestamp,
} from '../lib/timing';
import { errorToMessage } from '../lib/error-message';
import { i18n } from '../i18n';
import { useQueryTelemetry } from '../composables/useQueryTelemetry';

const telemetry = useQueryTelemetry();

// Flip to true locally to trace every analysis packet to the console while
// debugging the WebSocket path (RB-3 / the adaptive-cancel investigation).
// Default false: the per-packet log is hundreds of lines per range query
// and skews dev profiles — a flip-to-debug tool, not always-on spam.
const DEBUG_PACKETS = false;

/**
 * Wire-protocol invariant this helper exists to make unconstructable:
 * a KataGo `analyzeTurns` entry is a **turn index** — "the position
 * after N real moves" — valid only for `0 <= N <= moves.length` against
 * the `moves` array sent on the same query. Tree-node position (a
 * path's index into `NodeId[]`, which is what `PlyIndex` / the
 * `startTurn`/`endTurn` callers of `analyzeRange` actually pass) is a
 * DIFFERENT axis whenever a node in the path carries no move — a
 * territory/scoring node (`TW`/`TB`), a comment-only node, or any other
 * moveless tree position. The two axes coincide only when every
 * non-root node up to that point is a move; a trailing OR mid-path
 * moveless node breaks the coincidence (SGF-pass-tail specimen:
 * `.claude/dispatch-reports/sgf-pass-diagnosis.md`, "WITH-ENGINE
 * REPRODUCTION" — a 250-tree-node path with one moveless leaf produced
 * `analyzeTurns` up to 249 against only 248 real moves, and the whole
 * query was rejected by the wire).
 *
 * **Second invariant, added after fresh-context review rejected the
 * first pass** (`.claude/dispatch-reports/sgf-analyzeturns-review.md`):
 * bounding the OUTBOUND `analyzeTurns` is not enough on its own — a
 * response packet's `turnNumber` comes back in this SAME turn-index
 * space, and `onAnalysisUpdate` must resolve it to a `nodeId` through
 * the SAME mapping this function used to build the query, never by
 * re-deriving a tree-index lookup (`path[turnNumber]`) independently.
 * Two independently-derived mappings between the same two spaces is
 * exactly the defect class the outbound-only fix reintroduced: an
 * un-reconciled `path[turnNumber]` after this function switched
 * `analyzeTurns` to real-move counts silently mis-keyed every response
 * at/after a mid-path moveless node to the WRONG node — worse than the
 * crash it replaced, because it fails silently. `turnToNodeId` is the
 * single authority for this direction too, minted HERE (the same site
 * that mints `analyzeTurns`) and threaded onto the query's bookkeeping
 * entry so ingestion has no arithmetic left to diverge: `turnToNodeId
 * .get(response.turnNumber)` is the only sanctioned way to resolve a
 * response to a nodeId.
 *
 * `turnIndexAtTreeIndex[i]` is the count of real moves among
 * `pathPrefix[0..i]` inclusive — i.e. the turn index a caller must use
 * to mean "the position reached by tree index i." A moveless node at
 * tree index i simply repeats the prior index's turn value (it
 * contributes no new turn), so deriving `analyzeTurns` from this array
 * — rather than from the caller's raw tree-index range — makes
 * `max(analyzeTurns) > moves.length` unconstructable by construction:
 * the values placed on the wire are never anything but real turn
 * counts, regardless of where in the path a moveless node falls.
 *
 * `turnToNodeId` is the inverse direction: turn 0 maps to the prefix's
 * root; turn k (1 <= k <= moves.length) maps to the id of the tree
 * node where the k-th real move was played. A moveless node never
 * becomes a map VALUE (only a real-move node can be "where turn k was
 * reached"), so a response for a turn whose tree position also had a
 * trailing/interposed moveless node is correctly attributed to the
 * real-move node the turn count actually reached, never to the
 * moveless node itself and never to an unrelated later node.
 */
function buildMovesAndTurnIndex(
  nodes: Record<NodeId, GameNode>,
  pathPrefix: readonly NodeId[],
): {
  moves: [Player, KataCoord][];
  turnIndexAtTreeIndex: number[];
  turnToNodeId: Map<number, NodeId>;
} {
  let turnCounter = 0;
  const turnIndexAtTreeIndex: number[] = [];
  const moves: [Player, KataCoord][] = [];
  const turnToNodeId = new Map<number, NodeId>();
  if (pathPrefix.length > 0) turnToNodeId.set(0, pathPrefix[0]); // turn 0 = root, before any move
  for (const id of pathPrefix) {
    const move = nodes[id]?.move ?? null;
    if (move) {
      turnCounter++;
      moves.push([move.color, moveToKataCoord(move)]);
      turnToNodeId.set(turnCounter, id); // turn `turnCounter` is reached AT this node
    }
    turnIndexAtTreeIndex.push(turnCounter);
  }
  return { moves, turnIndexAtTreeIndex, turnToNodeId };
}

export class AnalysisService {
  private client: KataGoClient;
  // Per-query bookkeeping. Keyed by queryId. `boardId` lets `stopQuery`
  // release the matching `boardToQueries` entry without a reverse scan.
  // `framing` is the `reportAnalysisWinratesAs` value the wire query was
  // sent with; every packet that arrives under this query is normalised
  // through `normalizePacketToWhiteFraming(_, framing)` before reaching
  // the ledger so consumers downstream see canonical 'WHITE' regardless
  // of what the user picked in the registry. See
  // `engine/katago/winrate-framing.ts` for the normalisation contract
  // and the deliberate scope (raw signed scalars yes; proxy-applied
  // `extra.*` enrichment no).
  private activeQueries = new Map<QueryId, {
    boardId: BoardId,
    // The kind of query. Read by `isPondering` to derive the
    // per-board "is a ponder running" predicate from the board's
    // live query set. Set at query mint time and never mutated.
    mode: 'analyze' | 'ponder',
    // Turn→nodeId authority for this query, minted by
    // `buildMovesAndTurnIndex` at the SAME call site that built the
    // outbound `analyzeTurns` (dispatch time), never re-derived at
    // ingestion. `onAnalysisUpdate` resolves every response's
    // `turnNumber` through THIS map exclusively — see
    // `buildMovesAndTurnIndex`'s docstring for why a second,
    // independently-computed turn→node mapping (e.g. a raw tree-path
    // index) is the defect class this field exists to foreclose
    // (fresh-context review, `.claude/dispatch-reports/
    // sgf-analyzeturns-review.md`: an un-reconciled `path[turnNumber]`
    // silently mis-keyed responses after a mid-path moveless node).
    turnToNodeId: ReadonlyMap<number, NodeId>,
    // The two provenance-stratified ledger keys for this query. `rawKey`
    // (model + overrides) keys the raw store; `enrichedKey` (+ palette) keys
    // the enrichment store and equals the legacy composite hash.
    rawKey: RawKey,
    enrichedKey: EnrichedKey,
    framing: WinrateFraming,
    // Optional diagnostic monotonic timestamp captured at query-submit
    // time for DEBUG_PACKETS only. It never participates in application
    // state, deadlines, or control flow. A missing/failed diagnostic read
    // remains absent and is rendered as n/a by the debug log.
    startedAt: DiagnosticTimestamp | undefined,
    // Present only for ponder-mode queries; absent for analyzeRange
    // and analyzeActiveNode(mode='analyze'). When the final packet
    // arrives for a ponder query (isDuringSearch=false), the
    // analysis service surfaces a "ponder ceiling reached" system
    // warning naming the ceiling — the user's hardware finished
    // ponder before they stopped it and might want to raise
    // engine.katago.ponderMaxVisits. ponderCeiling is the
    // configured value at query-start time (snapshot, so mid-query
    // registry edits don't change what we report).
    ponderCeiling?: number,
    // Natural-completion bookkeeping for restart-thunk reaping.
    // `analyzedTurnCount` is the number of turns this query reports
    // on — `analyzeTurns.length` (range queries: the count of DISTINCT
    // real turn indices covered by [startTurn, endTurn], which can be
    // fewer than `endTurn − startTurn + 1` when a moveless tree
    // position in that span collapses onto its predecessor's turn —
    // see `buildMovesAndTurnIndex`; ponder/analyze: always 1).
    // `finalizedTurns` accumulates the turn
    // numbers that have received their authoritative final packet
    // (`isDuringSearch === false`). When `finalizedTurns.size`
    // reaches `analyzedTurnCount` the query has completed naturally
    // — every analyzed turn settled, no more packets will arrive —
    // and `onAnalysisUpdate` reaps the query's restart thunk so a
    // later `restartActiveAnalyses` does not re-issue completed work
    // (the maintainer-decided "active" = in-flight semantics). The
    // set (not a counter) is robust against a duplicate final for
    // the same turn — the same defensive shape the ponder-ceiling
    // clear and the telemetry singleton's auto-cleanup take.
    // Ponder queries are structurally indefinite (single
    // analyzeTurns, no time limit), so their first final IS their
    // natural completion; reaping the ponder thunk there is correct
    // — a stopped-then-completed ponder should not resurrect on a
    // toolbar toggle either.
    analyzedTurnCount: number,
    finalizedTurns: Set<number>,
  }>();
  // Operation-scoped final packets, separate from the visit-arbitrated
  // ledger projection. A sibling query can win the shared cache without
  // suppressing this query's own completion result.
  private readonly queryAnalysisChannel = new QueryAnalysisChannel();
  // Per-query subscription unsubscribers. Keyed by queryId.
  // `stopQuery` reads and calls the entry; `stopBoardAnalysis`
  // iterates `boardToQueries[boardId]` and delegates to `stopQuery`.
  private activeSubscriptions = new Map<QueryId, () => void>();
  // Per-query restart thunks. Keyed by queryId. Each thunk re-issues
  // the same query with the same parameters; `restartActiveAnalyses`
  // iterates the map so a wire-flag-affecting state change re-fires
  // every IN-FLIGHT query independently. The thunks are added by
  // `analyzeRange` / `analyzeActiveNode` and removed by `stopQuery`
  // (explicit interruption) OR by `onAnalysisUpdate`'s reap when the
  // query completes naturally — the latter is what makes the map's
  // membership mean "in flight" rather than "not explicitly stopped"
  // (maintainer-decided semantics, 2026-06-10; see
  // engine-connection.ts's owner docstring).
  private restartCallbacks = new Map<QueryId, () => void>();
  // Per-board index of active queries. `boardToQueries.get(boardId)`
  // is the set of queryIds currently running on that board. The set
  // is grown by the analyze methods (one entry per minted query) and
  // shrunk by `stopQuery` (one entry per release). `stopBoardAnalysis`
  // iterates the set to release every query the board owns; this is
  // the path used by board-close, engine-disconnect, HMR-dispose, and
  // the purge button.
  private boardToQueries = new Map<BoardId, Set<QueryId>>();
  // One-time-per-board-per-session dedup for the mid-tree-setup-drop
  // notice (see `warnIfMidTreeSetupDropped` below). Deliberately
  // coarser than the ponder-ceiling warning's per-QUERY `undefined`-
  // clear dedup (that one re-arms on every fresh query so a genuinely
  // new ceiling-hit is reported again); this is a standing FACT about
  // the board's tree shape, true on every subsequent query the same
  // way, so re-warning on every query construction would be noise —
  // once per board is the honest "you should know this" cadence.
  // Released on board-close (this board's own entry) and workspace
  // reset (the whole set) via the teardown registry, same discipline
  // as every other per-board module-scope resource in this codebase
  // (frontend/CLAUDE.md "Resource ownership at mutation sites").
  private midTreeSetupWarnedBoards = new Set<BoardId>();
  private packetCount = 0;
  private metricsTimer: number | null = null;
  private watchdogTimer: number | null = null;
  // Best-effort hooks run before the user-initiated `disconnect()`
  // tears down the WebSocket (see that method below). Registered-port
  // shape (like `system-message-sink.ts`'s sink registration) rather
  // than a direct import of the registering module: this service is
  // imported BY `engine/katago/query-routing.ts`, and the NN-cache
  // session driver (`services/nncache-session.ts`, the sole registrant
  // today) itself imports THIS service to send its wire actions — a
  // direct import back here would form a cycle. Hooks are fired
  // fire-and-forget (best effort; `disconnect()` does not await them,
  // since the socket must still close promptly for the user-initiated
  // action).
  private disconnectHooks: Array<() => void> = [];

  constructor() {
    this.client = new KataGoClient('');
  }

  public connect(urlOverride?: string) {
    // Typed read — AppSettings declares engine.katago.url, so the historical
    // `as any` here was vestige. The `?.` chain below stays: it guards a
    // partially-hydrated legacy profile at runtime, which the static type
    // cannot promise away.
    const settings = store.profile.settings.engine;
    // URL resolution: an explicit transient override wins (the perf harness
    // connects to a capture-specific proxy WITHOUT persisting it to the
    // profile — see scenarioContext.connectEngine); then the user's profile
    // setting; then the env-var default for fresh installs. `||` (not `??`)
    // is intentional so an empty-string setting (user cleared the field)
    // also falls through.
    const url = urlOverride || settings?.katago?.url || KATAGO_WS_URL;
    
    this.client.connect(url, {
      onDisconnect: (code, reason) => {
        // Bookkeeping maps (activeQueries, activeSubscriptions,
        // restartCallbacks, boardToQueries) are intentionally NOT
        // cleared here. They hold closures over the now-dead WS,
        // but the analyze methods' `stopBoardAnalysis`-first pattern
        // (for the bulk-purge case) and `stopQuery` removals (per-
        // query) eventually overwrite stale entries — the closures
        // are no-op-functional and don't cause user-visible
        // misbehavior. KataGoClient.subscribers has the same
        // as-designed shape: stale entries persist through reconnect
        // but get overwritten on next subscribe. Resource-ownership
        // audit O15 (reconnect-bookkeeping — this IS the archived
        // plan's own O15 row, unlike the code-minted O15 tags
        // elsewhere; and the related O6 verification on the
        // subscribers side).
        //
        // Telemetry IS cleared here, separately from the closure
        // maps above: the user-visible queue tooltip needs to
        // reflect that the proxy has dropped every in-flight
        // query on this side of the WS. The closure maps don't
        // need clearing because they don't surface to the user;
        // the queue tooltip reads from `useQueryTelemetry` and
        // would otherwise show stale "in-flight" rows until the
        // user fires a new query that overwrites them. Match
        // queries (registered through `usePlayFromPosition`'s
        // separate `KataGoClient`) carry boardId=null and are
        // unaffected — they live on their own WS.
        for (const queryId of this.activeQueries.keys()) {
          telemetry.unregisterQuery(queryId);
        }
        // The `store.engine` projection of "disconnected" — status,
        // engine-identity clear, SELECTOR-selection clear,
        // ping-marker reset — is one owner function, shared
        // with the user-initiated disconnect() below (previously two
        // hand-duplicated blocks). Rationale per field in
        // engine-connection.ts::applyEngineDisconnectReset.
        applyEngineDisconnectReset();
        this.clearTimers();
        pushSystemMessage('warning', i18n.global.t('analysis.websocketDisconnected', { code, reason }));
      },
      onError: (errorMsg) => {
        pushSystemMessage('error', errorMsg);
      },
      onConnect: () => {
        // Fresh WebSocket open (initial connection or reconnect).
        // Probe the engine identity so the toolbar reflects the
        // live config — covers the case where the engine service
        // was restarted with a different version or model loadout
        // between sessions.
        void this.probeEngineInfo();
      },
    });

    markEngineConnected();
    this.startMetrics();
    this.startWatchdog();
  }

  /**
   * Send `query_version` and `query_models` and update
   * `store.engine.info` with the responses. Fires on each fresh
   * WebSocket open (initial connection + every reconnect) via the
   * onConnect callback above; the watchdog independently refreshes
   * `version` on each 5s tick so a mid-session engine restart with a
   * version bump surfaces without waiting for a full reconnect.
   *
   * The visible label is `models[0].internalName` — KataGo's short
   * model self-identifier. The `name` field is intentionally NOT
   * surfaced in the visible label because on most installs it's the
   * model file's full pathname (privacy concern in screenshare /
   * streaming contexts). The full response payloads are retained
   * verbatim so a tooltip can show them on demand. See KataGo's
   * Analysis_Engine.md for the protocol; the user surfaced this
   * privacy distinction during PR #145 review.
   *
   * Errors logged and swallowed — a probe failure is non-fatal; the
   * toolbar just shows the cleared state until the next probe
   * succeeds. Per ADR-0002 the failure is logged loud enough to be
   * findable in the console.
   */
  private async probeEngineInfo(): Promise<void> {
    try {
      const versionResp = await this.client.sendCommand({
        id: `probe-version-${Date.now()}`,
        action: 'query_version',
      });
      const modelsResp = await this.client.sendCommand({
        id: `probe-models-${Date.now()}`,
        action: 'query_models',
      });

      // The discriminated `KataGoResponse` union widens to `unknown`
      // for the parser's input — the parsers do their own structural
      // type-guards rather than relying on the union's tag, because
      // the version-response shape is the proxy's wire contract
      // rather than a strict subset of the union (the new
      // `capabilities` field doesn't appear on `KataActionResponse`'s
      // declaration in this build's pre-codegen world; the parser
      // honours what's actually on the wire).
      const versionResult = parseVersionResponse(versionResp);
      const modelsResult = parseModelsResponse(modelsResp);

      // Connection-refusal path per the dispatch's *Frontend will
      // not* exception. When the proxy advertises capabilities at
      // all but `delta_analysis` is missing, no per-query opt-in can
      // rescue the situation — the SPA universally needs the
      // analysis-enricher Transformer's `extra.<color>.deltas` for
      // review-session grading. Surface, disconnect, return.
      if (requiresDeltaAnalysisRefusal(versionResult.capabilities)) {
        pushSystemMessage(
          'error',
          i18n.global.t('analysis.proxyMissingDeltaAnalysis'),
        );
        this.disconnect();
        return;
      }

      // Typed-mirror degradations (ADR-0002 loudness levels 4/5).
      // Each entry names a KNOWN capability the proxy advertised
      // with metadata violating its declared mirror interface
      // (`engine/katago/types.ts`); `parseVersionResponse` dropped
      // it from the parsed advertisement, so the SPA behaves as
      // though the proxy never advertised that one capability — its
      // UI gate stays hidden and no per-query opt-in goes out.
      // Surfaced per-entry as a user-visible warning (level 4) plus
      // console detail with the raw payload (level 5). Deliberately
      // NOT the connection-refusal path above: refusal is reserved
      // for a missing `delta_analysis` per the dispatch's *Frontend
      // will not* clause, and a malformed optional capability must
      // not take the whole engine connection down with it.
      for (const degradation of versionResult.degraded) {
        console.warn(
          '[AnalysisService] Capability advertisement failed typed-mirror validation; capability degraded:',
          degradation,
          versionResult.raw,
        );
        pushSystemMessage(
          'warning',
          i18n.global.t('analysis.capabilityDegraded', {
            capability: degradation.capability,
            field: degradation.field,
            expected: degradation.expected,
          }),
        );
      }

      setEngineInfo({
        version: versionResult.version,
        internalName: modelsResult.internalName,
        versionPayload: versionResult.raw,
        modelsPayload: modelsResult.raw,
        availableModels: modelsResult.availableModels,
        capabilities: versionResult.capabilities,
      });

      // Auto-select the first available model when SELECTOR is in
      // play and the user hasn't explicitly chosen one. This keeps
      // the wire contract honest — without a selection the proxy's
      // SELECTOR rejects the query — while still letting the
      // Toolbar dropdown be the user-visible affordance for
      // changing the choice. The check on `availableModels` having
      // more than one entry distinguishes SELECTOR-mode (multiple
      // labelled models) from LEAF-mode (single model, no
      // dropdown, no `model` field needed on outgoing queries).
      const isSelectorMode =
        versionResult.capabilities !== null &&
        'selector' in versionResult.capabilities;
      if (isSelectorMode
          && store.engine.selectedModel === null
          && modelsResult.availableModels.length > 0) {
        // Through the named mutator (store/index.ts) like every other
        // selection write — the auto-select previously bypassed it.
        setSelectedModel(modelsResult.availableModels[0].label);
      }

      // Once-per-WS-open transposition-unmet warning. Fires when
      // the registry toggle is on but the proxy doesn't advertise
      // the capability — the asymmetric case the dispatch's
      // *Behavioural contract* §4 names. The per-query injection
      // helper silently omits the opt-in in this state; this
      // probe-time message is the surfacing path that tells the
      // user their toggle isn't being honoured. Per ADR-0002,
      // surfacing happens once per probe rather than per-query so
      // the system log isn't flooded.
      const useTransposition = !!(store.profile.settings.engine as { katago?: { useTransposition?: boolean } })
        .katago?.useTransposition;
      if (shouldWarnTranspositionUnmet(versionResult.capabilities, useTransposition)) {
        pushSystemMessage(
          'warning',
          i18n.global.t('analysis.proxyMissingTransposition'),
        );
      }

      // The transformer requires explicit per-query opt-in, so it cannot
      // fall back to legacy auto-engage when capabilities are unadvertised.
      const useStencilCover = store.profile.settings.engine.katago.useStencilCover;
      if (shouldWarnStencilCoverUnmet(versionResult.capabilities, useStencilCover)) {
        pushSystemMessage(
          'warning',
          i18n.global.t('analysis.proxyMissingStencilCover'),
        );
      }
    } catch (err) {
      console.error('[AnalysisService] Failed to probe engine info:', err);
    }
  }

  private startMetrics() {
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    // Metrics-update interval — once-per-second packet-rate refresh,
    // the conventional cadence for engine-status displays. The
    // engine-metrics tick from the timing catalog (`lib/timing`).
    this.metricsTimer = window.setInterval(() => {
      recordPacketRate(this.packetCount);
      this.packetCount = 0;
    }, ENGINE_METRICS_TICK_MS);
  }

  private startWatchdog() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = window.setInterval(async () => {
      if (store.engine.status !== 'connected') return;
      // Mark a ping in flight before issuing the command so the
      // optional ping-tandem watchdog-dot animation (gated by
      // `session.ui.watchdogColorTransition`) can fire on the
      // outbound edge and reset on the pong (recordWatchdogPong
      // clears the pending marker).
      markWatchdogPingPending();
      const start = monotonicNow();
      const resp = await this.client.sendCommand({ id: `wd-${Date.now()}`, action: 'query_version' });
      recordWatchdogPong(Math.round(monotonicElapsedMilliseconds(start, monotonicNow())));
      // Capture the version on each tick so a mid-session engine
      // restart with a version bump surfaces in the toolbar
      // without waiting for a full WebSocket reconnect. Also
      // refresh `versionPayload` so the hover tooltip stays
      // current. Models are refreshed only on connect
      // (probeEngineInfo) since a model change typically requires
      // a service restart anyway.
      if ('version' in resp && typeof resp.version === 'string'
          && resp.version !== store.engine.info.version) {
        // Same two-step cast through `unknown` as probeEngineInfo's
        // payload widening — see the comment block there for the
        // ADR-0002 Rule 2 justification.
        const versionPayload = (resp && typeof resp === 'object')
          ? (resp as unknown as Record<string, unknown>) // checked object; widen the typed response to an open record (see comment above)
          : null;
        refreshEngineVersion(resp.version, versionPayload);
      }
      // Version/heartbeat poll interval — slow cadence that keeps
      // `store.engine.info` current and the session alive. The
      // engine-heartbeat poll from the timing catalog (`lib/timing`).
    }, ENGINE_HEARTBEAT_POLL_MS);
  }

  private clearTimers() {
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
  }

  /**
   * Register a best-effort hook to run just before a user-initiated
   * `disconnect()` tears down the WebSocket. See `disconnectHooks`'
   * field comment for why this is a registered port rather than a
   * direct dependency. Not fired on an unexpected WS drop
   * (`onDisconnect` above) — by the time that callback runs the
   * socket is already gone, so there is nothing left to send.
   */
  public registerDisconnectHook(hook: () => void): void {
    this.disconnectHooks.push(hook);
  }

  public disconnect() {
    // Best-effort teardown hooks (NN-cache session dump+detach today)
    // fire BEFORE the telemetry sweep / socket close below, while the
    // WebSocket can still carry their wire messages.
    for (const hook of this.disconnectHooks) {
      try {
        hook();
      } catch (err) {
        console.error('[AnalysisService] disconnect hook failed:', err);
      }
    }
    // Telemetry sweep before `client.disconnect()` so the queue
    // tooltip clears immediately on user-initiated disconnect
    // (rather than waiting for the WS-level onDisconnect to fire,
    // which usually happens but isn't strictly guaranteed if the
    // client tears down synchronously). Match queries are
    // preserved by construction (boardId=null, not in this map).
    for (const queryId of this.activeQueries.keys()) {
      telemetry.unregisterQuery(queryId);
    }
    this.client.disconnect();
    // Same single owner-side reset as the WS onDisconnect path above
    // (idempotent if the WS-level callback also fires) — the
    // previously duplicated block is collapsed into
    // engine-connection.ts::applyEngineDisconnectReset.
    applyEngineDisconnectReset();
    this.clearTimers();
  }

  /**
   * Clear the upstream KataGo NN/search cache (`clear_cache` action). A
   * dev affordance for cold-cache benchmarking. Works on a direct engine
   * and through every proxy role — on a SELECTOR proxy it broadcasts to
   * each healthy upstream (verified against proxy v1.0.27).
   *
   * NB this clears the *upstream engine* cache, NOT the proxy's own
   * analysis replay cache. If `lookup_cache` is enabled the proxy can
   * replay a stored stream and never reach the now-cold engine — so the
   * success message warns when `lookup_cache` is on (a true cold-cache
   * capture needs it off, or a proxy restart).
   */
  public async clearCache(): Promise<void> {
    if (store.engine.status !== 'connected') {
      pushSystemMessage('warning', i18n.global.t('engine.clearCache.notConnected'));
      return;
    }
    try {
      await this.client.sendCommand({ id: `clear-${Date.now()}`, action: 'clear_cache' });
      const lookupCacheOn = store.profile.settings.engine.katago.lookup_cache === true;
      pushSystemMessage(
        lookupCacheOn ? 'warning' : 'info',
        i18n.global.t(lookupCacheOn ? 'engine.clearCache.okButLookupCache' : 'engine.clearCache.ok'),
      );
    } catch (err) {
      pushSystemMessage('error', i18n.global.t('engine.clearCache.failed', { error: errorToMessage(err) }));
    }
  }

  /**
   * Query-construction-time fail-loud notice (ADR-0002; maintainer
   * adjudication ledger row 622): when the path a query is about to
   * analyze carries a NON-ROOT setup edit (`pathHasMidTreeSetup`,
   * `engine/util.ts`), the wire query silently omits it — KataGo's
   * protocol has no primitive for a mid-sequence stone insertion, and
   * `buildMovesAndTurnIndex` above only ever forwards `node.move`, so
   * the setup-only node's AB/AW/AE never reaches `moves`, and
   * `getInitialStones` only ever reads root. Root-level setup
   * (handicap) is unaffected and fires no notice. Fires at most once
   * per board per session (`midTreeSetupWarnedBoards`); called from
   * both `analyzeRange` and `analyzeActiveNode` — the two query-
   * construction sites that build a `moves` array from a path.
   */
  private warnIfMidTreeSetupDropped(boardId: BoardId, nodes: Record<NodeId, GameNode>, path: readonly NodeId[]): void {
    if (this.midTreeSetupWarnedBoards.has(boardId)) return;
    if (!pathHasMidTreeSetup(nodes, path)) return;
    this.midTreeSetupWarnedBoards.add(boardId);
    pushSystemMessage('warning', i18n.global.t('analysis.midTreeSetupDropped'));
  }

  public analyzeFullGame(viewContext: ReadyBoardAnalysisViewContext, visits: number): QueryId | null {
    const boardId = viewContext.boardId;
    const board = store.boards.find(b => b.id === boardId);
    if (!board || store.engine.status !== 'connected') return null;
    // Root→leaf is the genuine shape here: "analyze the full game"
    // means the whole active line, not just up to the cursor.
    const fullPath = getActiveVariationPath(board);
    return this.analyzeRange(viewContext, fullPath, 0, fullPath.length - 1, visits);
  }

  public analyzeRange(
    viewContext: ReadyBoardAnalysisViewContext,
    // `RootedPath` (not bare NodeId[]): this method genuinely accepts
    // either root-anchored shape — full-game / timeline callers pass
    // root→leaf, the review session passes root→current — and the
    // explicit startTurn/endTurn parameters carry the position intent.
    // The named union keeps that dual acceptance an explicit contract
    // rather than a silent widening (history-lessons audit §3.4).
    fullPath: RootedPath,
    startTurn: number,
    endTurn: number,
    visits: number,
    forReview: boolean = false,
    isRealtime: boolean = true,
  ): QueryId | null {
    const boardId = viewContext.boardId;
    const board = store.boards.find(b => b.id === boardId);
    if (!board || store.engine.status !== 'connected') return null;
    if (fullPath.length === 0 || endTurn < startTurn) return null;

    // Ruleset resolution (live-testing adjudication superseding ruling
    // §RULESETS, `.claude/dispatch-reports/ruleset-default-wedge-fix.md`):
    // `getRulesetResolution` is now total — a missing/unrecognized `RU`
    // resolves to `{ name: 'Tromp-Taylor', source: 'defaulted' }` rather
    // than refusing query construction. `.name` is always defined, so
    // this call site no longer gates on it.
    const rulesetResolution = getRulesetResolution(board);

    // Record the board's visit target only once the query is actually
    // going out — behind the guards above, where the write used to
    // fire even when the query was refused — and through `mutateBoard`
    // so `boardsVersion` bumps and the debounced persistence sync sees
    // the change immediately instead of riding the next unrelated
    // mutation. History-lessons audit §3.7 leg (i); work-status item
    // multi-writer-slots-get-owners. (BoardTab's rugplot reads this as
    // its visit-depth denominator.)
    mutateBoard(boardId, draft => { draft.maxVisitsTarget = visits; });

    const size = getBoardSize(board);
    const komi = getKomi(board);
    // Named prefix conversion (slice would erase the brand): the wire
    // moves list runs root → the analyzed range's end position.
    const pathUpToEnd = rootToCurrentPrefix(fullPath, endTurn);

    // See `buildMovesAndTurnIndex`'s docstring above for the invariant
    // this derivation enforces: `analyzeTurns` is built from the same
    // real-move count that produced `moves`, never from the caller's
    // raw tree-index range, so `max(analyzeTurns) <= moves.length` by
    // construction — a moveless node anywhere in [startTurn, endTurn]
    // (mid-path or trailing) cannot push a turn index past the wire
    // ceiling.
    const { moves, turnIndexAtTreeIndex, turnToNodeId } = buildMovesAndTurnIndex(board.nodes, pathUpToEnd);

    const initialStones = getInitialStones(board);
    // A handicap board's root turn-0 position (before any move) is
    // described entirely by `initialStones` — `moves` carries no entry
    // to hang a colour off. KataGo's wire `initialPlayer` field is the
    // only way to tell it who moves first there; omitted (KataGo's own
    // 'B' default) unless the root explicitly says otherwise (`PL[W]`,
    // written by `engine/handicap.ts::applyHandicap`). See
    // `getInitialPlayer`'s doc comment (`engine/util.ts`) for the full
    // rationale.
    const initialPlayer = getInitialPlayer(board);
    this.warnIfMidTreeSetupDropped(boardId, board.nodes, pathUpToEnd);

    // Unique + sorted: a moveless tree index repeats its predecessor's
    // turn value (see docstring), so the naive per-tree-index mapping
    // can contain duplicates — collapse them rather than sending the
    // same turn twice.
    const analyzeTurns = Array.from(
      new Set(
        Array.from(
          { length: endTurn - startTurn + 1 },
          (_, i) => turnIndexAtTreeIndex[startTurn + i],
        ),
      ),
    ).sort((a, b) => a - b);
    const queryId = asQueryId(`range-${boardId}-${Date.now()}`);

    // The caller must pass the board's resolved identity. The same context
    // drives the board readers, raw/enriched ledger buckets, and wire config;
    // no ambient profile lookup or detached override path exists here.
    const {
      analysisConfig: analysis_config,
      engineOverrides: overrideSettings,
      rawKey,
      enrichedKey,
      model: resolvedModel,
    } = viewContext;
    const selectedModel = resolvedModel ?? null;
    // Resolve the framing the wire is about to ask KataGo for and
    // cache it on the active-query entry; `onAnalysisUpdate`
    // normalises every response packet through this value before
    // recording into the ledger. Read once at query construction so
    // a mid-query registry edit (the user toggles
    // `reportAnalysisWinratesAs` while ponder is still streaming)
    // doesn't desync the in-flight packets — they're still in the
    // framing of the ORIGINAL ask. The watcher in `useAppBootstrap`
    // / `restartActiveAnalyses` is the path that picks up registry
    // edits cleanly — each active query's restart thunk re-issues
    // with the new framing (the thunk's closure captures the
    // analyze-method call site, which re-reads the framing on
    // each invocation).
    const framing = resolveWinrateFraming(overrideSettings);

    // PERF-INSTRUMENTATION: query-start clock used by DEBUG_PACKETS receive-latency diagnostics.
    this.activeQueries.set(queryId, { boardId, mode: 'analyze', turnToNodeId, rawKey, enrichedKey, framing, startedAt: DEBUG_PACKETS ? tryUserTimingNow() : undefined, analyzedTurnCount: analyzeTurns.length, finalizedTurns: new Set() });

    // Queue telemetry — register at construction so the Toolbar's
    // queue tooltip can render this range query and its ETA.
    // `cancel` releases *this* query only via `stopQuery`; sibling
    // queries on the same board (a ponder, a forReview replay) are
    // untouched. Per-row cancel UX in the tooltip composes with
    // the mode-scoped invariant set up by the analyze methods.
    telemetry.registerQuery({
      queryId,
      kind:         'range',
      boardId,
      model:        store.engine.selectedModel,
      startTimeMs:  Date.now(),
      turnsTotal:   analyzeTurns.length,
      visitsPerTurn: visits,
      label:        forReview ? 'grading' : undefined,
      cancel:       () => this.stopQuery(queryId),
    });

    // The query is now type-honest end-to-end: KataGoAnalysisQuery declares
    // `cache`, `lookup_cache`, and `analysis_config` as accepted wire fields
    // (see engine/katago/types.ts), so no inline intersection type or cast
    // workaround is needed. This is what the type-honest version of this
    // call site looks like.
    const ownershipModes = store.session.ui.overlayLayers.ownership;
    const useStencilCover = store.profile.settings.engine.katago.useStencilCover;
    const stencilCoverAvailable = shouldRequestStencilCoverSources(
      store.engine.info.capabilities,
      useStencilCover,
    );
    // Computation is independent of overlay visibility: request source maps
    // whenever the profile setting is enabled and this proxy advertises it.
    const needsOwnership = ownershipModes.continuous || ownershipModes.dots || ownershipModes.liveness
      || stencilCoverAvailable || store.session.ui.ownershipScope !== 'none';
    // Replay-cache flags are user-controlled via the registry editor;
    // read fresh on each call so a registry-edit-then-restart picks up
    // the new value immediately. Schema-version 14 surfaced these.
    const cacheFlags = {
      cache: store.profile.settings.engine.katago.cache,
      lookup_cache: store.profile.settings.engine.katago.lookup_cache,
      replay_final_only: store.profile.settings.engine.katago.replay_final_only,
    };
    // `overrideSettings` resolved above already accounts for the
    // snapshot-vs-live distinction. Conditionally include so an
    // empty / undefined value falls back to KataGo's config-file
    // values rather than wire-overriding them with a no-op.
    const hasOverrides =
      overrideSettings !== undefined && Object.keys(overrideSettings).length > 0;
    // Per-query capability opt-in (proxy v1.0.14+). Range-based
    // queries engage `adaptive_reevaluate` in live mode; snapshot
    // replays omit it (the middleware's mid-stream follow-ups
    // would diverge from the card's recorded analysis). The helper
    // returns `undefined` against pre-v1.0.14 proxies (advertised
    // is null) so the wire field stays absent and the proxy's
    // legacy auto-engage path runs. SELECTOR routing key is read
    // from `store.engine.selectedModel`; null on LEAF / RELAY /
    // ECHO proxies and on SELECTOR proxies before the user picks
    // a model — in either case the wire field is omitted.
    const capabilities = buildPerQueryCapabilities({
      advertised: store.engine.info.capabilities,
      isRangeBased: true,
      forReview,
      useTransposition: store.profile.settings.engine.katago.useTransposition,
      useStencilCover,
      stencilTruncationThreshold: store.profile.settings.engine.katago.stencilTruncationThreshold,
      adaptiveReevaluate: store.profile.settings.engine.katago.adaptiveReevaluate,
    });
    // `reportDuringSearchEvery` is the wire signal for "stream me
    // during-search packets every N seconds." Caller-controlled via
    // `isRealtime`: callers that only read the final packet (review
    // session via `Promise.all([waitForAnalysis(s_0), waitForAnalysis(s_1)])`,
    // both settling on `isDuringSearch === false`) pass `false` so
    // the proxy doesn't churn intermediate packets through the
    // ledger. Realtime callers (analysis-tab range selection,
    // full-game analyze) keep the default and get the 0.5s cadence
    // so reactive views update during ponder.
    // Assembled WITHOUT the `model` leg — the routing decision is the
    // finalizeAnalysisRouting seam's alone (query-routing.ts), applied
    // at the subscribe call below.
    const query: UnroutedAnalysisQuery = {
      id: queryId,
      moves,
      ...(initialStones.length ? { initialStones } : {}),
      ...(initialPlayer === 'W' ? { initialPlayer } : {}),
      rules: rulesetToWireName(rulesetResolution.name),
      boardXSize: size,
      boardYSize: size,
      komi, // Added Komi mapping
      maxVisits: visits,
      ...cacheFlags,
      // Report cadences are user-tunable registry leaves
      // (knob-registry Phase 6, 2026-05-15 promotion). The
      // wire-side `Math.min` clamp enforces the semantic invariant
      // `firstReportDuringSearchAfter ≤ reportDuringSearchEvery`
      // even if the stored leaves drift (the KnobInputDecl's
      // `maxFromKnob` constrains the slider's effective max but
      // doesn't auto-clamp the persisted value when the cadence
      // is reduced; the wire clamp is the defence-in-depth so
      // KataGo always sees a coherent pair). Snapshot / review
      // paths pass `isRealtime=false` and omit both fields
      // entirely so during-search packets don't pollute the
      // recorded analysis.
      ...(isRealtime ? {
        reportDuringSearchEvery: store.profile.settings.engine.katago.reportDuringSearchEvery,
        // Wire-side resolution of `firstReportDuringSearchAfter`:
        //   1. `Math.max(KATAGO_FIRST_REPORT_FLOOR_S, slider)` enforces
        //      the KataGo protocol-documented minimum as
        //      defence-in-depth. The slider's `minFloor` already pins
        //      drags above this; the wire clamp catches direct-leaf
        //      writes (e.g. via the registry editor) that bypass the
        //      widget.
        //   2. `Math.min(cadence, …)` enforces the semantic invariant
        //      `firstReportDuringSearchAfter ≤ reportDuringSearchEvery`
        //      even when the stored leaves drift (the KnobInputDecl's
        //      `maxFromKnob` constrains the slider's effective max but
        //      doesn't auto-clamp the persisted value).
        firstReportDuringSearchAfter: Math.min(
          store.profile.settings.engine.katago.reportDuringSearchEvery,
          Math.max(
            KATAGO_FIRST_REPORT_FLOOR_S,
            store.profile.settings.engine.katago.firstReportDuringSearchAfter,
          ),
        ),
      } : {}),
      analyzeTurns,
      ...(needsOwnership ? { includeOwnership: true } : {}),
      ...(stencilCoverAvailable ? { includePolicy: true } : {}),
      ...(hasOverrides ? { overrideSettings } : {}),
      ...(analysis_config ? { analysis_config } : {}),
      ...(capabilities ? { capabilities } : {}),
    };

    const unsubscribe = this.client.subscribe(
      finalizeAnalysisRouting(query, selectedModel),
      (res) => {
        this.routeSubscriptionResponse(res, queryId);
      },
    );

    this.activeSubscriptions.set(queryId, unsubscribe);
    // Restart thunk: when `restartActiveAnalyses` iterates, each
    // thunk releases its OWN query (`stopQuery(queryId)`) before
    // re-issuing with the same parameters. Without the self-stop,
    // each restart would accumulate a stale entry alongside the
    // fresh one (the implicit `stopBoardAnalysis`-at-the-head
    // pattern previously did this cleanup for free; in the
    // multi-query model the cleanup is per-query and must be
    // wired explicitly). The new analyzeRange call mints a fresh
    // queryId and a fresh restart thunk; the chain is
    // self-renewing across repeated restart fires.
    this.restartCallbacks.set(
      queryId,
      () => {
        this.stopQuery(queryId);
        const restartContext = deriveBoardAnalysisViewContext(boardId);
        if (restartContext.kind !== 'ready') return;
        this.analyzeRange(restartContext, fullPath, startTurn, endTurn, visits, forReview, isRealtime);
      },
    );
    this.indexQueryOnBoard(boardId, queryId);
    return queryId;
  }

  public analyzeActiveNode(
    viewContext: ReadyBoardAnalysisViewContext,
    mode: 'ponder' | 'analyze',
    visits?: number,
  ): QueryId | null {
    const boardId = viewContext.boardId;
    const board = store.boards.find(b => b.id === boardId);
    if (!board || store.engine.status !== 'connected') return null;

    // Ruleset resolution — see analyzeRange above for the full
    // rationale (live-testing adjudication superseding ruling
    // §RULESETS). `getRulesetResolution` is total; no gate needed.
    const rulesetResolution = getRulesetResolution(board);

    // Root→leaf is needed here only to locate the cursor's tree
    // index below (`currentIdx`); the wire `analyzeTurns` value and
    // the response→nodeId map are both derived separately, from the
    // real-move count up to the cursor (see `buildMovesAndTurnIndex`
    // below) — the packet-to-node lookup goes through the returned
    // `turnToNodeId` map exclusively, never through this tree path.
    const fullPath = getActiveVariationPath(board);
    const currentIdx = fullPath.indexOf(board.currentNodeId);
    if (currentIdx === -1) return null;

    // Mode-scoped implicit cleanup. "Ponder" semantically means
    // "be pondering on whatever the current node is" — two
    // simultaneous ponders on the same board are incoherent, so
    // a fresh ponder fire releases the prior ponder before
    // issuing the new one. Range / analyze queries on the same
    // board are untouched. The "Follow Me" watcher in App.vue
    // depends on this: as the user navigates while pondering, the
    // watcher fires `analyzeActiveNode(boardId, 'ponder')` and
    // the prior ponder is replaced rather than accumulated.
    //
    // For mode === 'analyze' (the one-shot deep-analyze-this-node
    // path), no implicit cleanup — two such queries with different
    // params can legitimately coexist.
    if (mode === 'ponder') {
      this.stopPonderOnBoard(boardId);
    }

    const size = getBoardSize(board);
    const komi = getKomi(board);
    // Root→current, via the named prefix conversion: the wire moves
    // list is "the moves played to reach the cursor" — sending the
    // full root→leaf line here is exactly the wrong-position class
    // the match postmortem's Bug B records.
    const pathUpToCurrent = rootToCurrentPrefix(fullPath, currentIdx);
    this.warnIfMidTreeSetupDropped(boardId, board.nodes, pathUpToCurrent);

    const { moves, turnToNodeId } = buildMovesAndTurnIndex(board.nodes, pathUpToCurrent);
    // `analyzeActiveNode` is a single-explicit-target query — unlike
    // `analyzeRange`, the caller already names the exact nodeId the
    // one requested turn is for (`board.currentNodeId`, the cursor).
    // `buildMovesAndTurnIndex`'s generic rule maps a turn to the node
    // where the k-th real MOVE was played, which is the cursor itself
    // whenever the cursor carries a move — but when the cursor is
    // itself moveless (e.g. parked on a trailing TW/TB scoring node),
    // the generic map has no entry naming the cursor at all (a
    // moveless node is never a map value) and would otherwise leave
    // `turnToNodeId.get(moves.length)` pointing at the nearest earlier
    // real-move ancestor instead. Overriding the single requested
    // turn's target to the cursor explicitly keeps "analyze the active
    // node" attaching its result to the node the user is actually
    // looking at, regardless of move-type — still exactly one
    // authoritative entry for this query's one turn, just naming the
    // caller's own explicit target rather than the generic per-move
    // rule's implicit one.
    turnToNodeId.set(moves.length, board.currentNodeId);

    const initialStones = getInitialStones(board);
    // See analyzeRange above for the rationale — same wire gap, same fix.
    const initialPlayer = getInitialPlayer(board);

    const queryId = asQueryId(`${mode}-${boardId}-${Date.now()}`);
    // The supplied board context is the identity authority for this query
    // just as it is for range queries and board readers. The old optional
    // override path and ambient-key fallback were a second SSOT.
    const {
      analysisConfig: analysis_config,
      engineOverrides: overrideSettings,
      rawKey,
      enrichedKey,
      model: resolvedModel,
    } = viewContext;
    const selectedModel = resolvedModel ?? null;
    const framing = resolveWinrateFraming(overrideSettings);

    // Snapshot the ponder ceiling at query-start so a mid-query
    // registry edit doesn't change what we report when the warning
    // fires. Only attached for mode='ponder' — analyze mode never
    // surfaces the warning regardless of how many packets land.
    const ponderCeiling =
      mode === 'ponder'
        ? store.profile.settings.engine.katago.ponderMaxVisits
        : undefined;
    // Single-turn query (`analyzeTurns: [moves.length]`, see below),
    // so the natural-completion threshold is 1 — the first
    // authoritative final reaps the restart thunk.
    // PERF-INSTRUMENTATION: query-start clock used by DEBUG_PACKETS receive-latency diagnostics.
    this.activeQueries.set(queryId, { boardId, mode, turnToNodeId, rawKey, enrichedKey, framing, startedAt: DEBUG_PACKETS ? tryUserTimingNow() : undefined, ponderCeiling, analyzedTurnCount: 1, finalizedTurns: new Set() });

    // Queue telemetry — single-turn entry. For ponder, the per-turn
    // visit budget is the ponderMaxVisits ceiling; for analyze, the
    // user-supplied / default visits target. Either way the tooltip
    // computes ETA from the per-model rolling visits/sec. `cancel`
    // releases *this* query only via `stopQuery`; sibling queries
    // on the same board (a concurrent range, the qEUBO restart
    // thunks, etc.) are untouched. Per-row cancel UX in the
    // tooltip composes with the mode-scoped invariant set up by
    // the analyze methods.
    telemetry.registerQuery({
      queryId,
      kind:         mode,
      boardId,
      model:        store.engine.selectedModel,
      startTimeMs:  Date.now(),
      turnsTotal:   1,
      visitsPerTurn:
        mode === 'ponder'
          ? store.profile.settings.engine.katago.ponderMaxVisits
          : (visits ?? null),
      cancel:       () => this.stopQuery(queryId),
    });

    const ownershipModes = store.session.ui.overlayLayers.ownership;
    const useStencilCover = store.profile.settings.engine.katago.useStencilCover;
    const stencilCoverAvailable = shouldRequestStencilCoverSources(
      store.engine.info.capabilities,
      useStencilCover,
    );
    // Computation is independent of overlay visibility: request source maps
    // whenever the profile setting is enabled and this proxy advertises it.
    const needsOwnership = ownershipModes.continuous || ownershipModes.dots || ownershipModes.liveness
      || stencilCoverAvailable || store.session.ui.ownershipScope !== 'none';
    const cacheFlags = {
      cache: store.profile.settings.engine.katago.cache,
      lookup_cache: store.profile.settings.engine.katago.lookup_cache,
      replay_final_only: store.profile.settings.engine.katago.replay_final_only,
    };
    // `overrideSettings` resolved above — see analyzeRange for the
    // wire conditional-spread rationale.
    const hasOverrides =
      overrideSettings !== undefined && Object.keys(overrideSettings).length > 0;
    // Per-query capability opt-in. analyzeActiveNode is turn-locked
    // by construction (single-turn `analyzeTurns: [moves.length]`),
    // so `adaptive_reevaluate` is structurally inappropriate
    // regardless of forReview — the helper's `isRangeBased: false`
    // enforces this. forReview defaults to false here because no
    // current caller of analyzeActiveNode is a review-session
    // grading consumer (review session uses analyzeRange via
    // processUserMove); the parameter would be a no-op even if
    // added because adaptive can't engage on a turn-locked query
    // anyway. See analyzeRange above for the broader rationale and
    // the SELECTOR `model` injection contract.
    const capabilities = buildPerQueryCapabilities({
      advertised: store.engine.info.capabilities,
      isRangeBased: false,
      forReview: false,
      useTransposition: store.profile.settings.engine.katago.useTransposition,
      useStencilCover,
      stencilTruncationThreshold: store.profile.settings.engine.katago.stencilTruncationThreshold,
      adaptiveReevaluate: store.profile.settings.engine.katago.adaptiveReevaluate,
    });
    // Assembled WITHOUT the `model` leg — the routing decision is the
    // finalizeAnalysisRouting seam's alone (query-routing.ts), applied
    // at the subscribe call below.
    const query: UnroutedAnalysisQuery = {
      id: queryId,
      moves,
      ...(initialStones.length ? { initialStones } : {}),
      ...(initialPlayer === 'W' ? { initialPlayer } : {}),
      rules: rulesetToWireName(rulesetResolution.name),
      boardXSize: size,
      boardYSize: size,
      komi, // Added Komi mapping
      ...(visits !== undefined ? { maxVisits: visits } : {}),
      ...cacheFlags,
      // Report cadences are user-tunable registry leaves
      // (knob-registry Phase 6, 2026-05-15 promotion). Single
      // value applies to both ponder and analyze per the user's
      // simplification choice; the prior 0.15 (ponder) / 0.5
      // (analyze) tuning is replaced by `reportDuringSearchEvery`
      // alone with a registry default of 0.15. The wire-side
      // `Math.min` clamp enforces the invariant
      // `firstReportDuringSearchAfter ≤ reportDuringSearchEvery`
      // even if the stored leaves drift apart (see the
      // analyzeRange site for the matching pattern).
      reportDuringSearchEvery: store.profile.settings.engine.katago.reportDuringSearchEvery,
      // Same wire-side clamp as analyzeRange's site above: protocol-
      // minimum floor as defence-in-depth, then cadence-cap for the
      // first-report ≤ cadence invariant. See the analyzeRange comment
      // block for the full rationale.
      firstReportDuringSearchAfter: Math.min(
        store.profile.settings.engine.katago.reportDuringSearchEvery,
        Math.max(
          KATAGO_FIRST_REPORT_FLOOR_S,
          store.profile.settings.engine.katago.firstReportDuringSearchAfter,
        ),
      ),
      ...(mode === 'ponder' ? { maxVisits: store.profile.settings.engine.katago.ponderMaxVisits } : {}),
      // `moves.length`, not `currentIdx` (tree-node position): the two
      // diverge whenever a moveless node sits anywhere on the path up
      // to and including the cursor (see `buildMovesAndTurnIndex`'s
      // docstring above). `moves` was built from exactly this prefix,
      // so its length IS the turn index for "the position reached by
      // the cursor" by construction — no separate clamp needed.
      analyzeTurns: [moves.length],
      ...(needsOwnership ? { includeOwnership: true } : {}),
      ...(stencilCoverAvailable ? { includePolicy: true } : {}),
      ...(hasOverrides ? { overrideSettings } : {}),
      ...(analysis_config ? { analysis_config } : {}),
      ...(capabilities ? { capabilities } : {}),
    };

    const unsubscribe = this.client.subscribe(
      finalizeAnalysisRouting(query, selectedModel),
      (res) => {
        this.routeSubscriptionResponse(res, queryId);
      },
    );

    this.activeSubscriptions.set(queryId, unsubscribe);
    // Self-stopping restart thunk — see the analyzeRange site
    // above for the rationale. For mode === 'ponder' the
    // `analyzeActiveNode(..., 'ponder')` call's own mode-scoped
    // implicit cleanup (`stopPonderOnBoard`) would also release
    // the prior ponder, so the explicit `stopQuery` here is
    // belt-and-suspenders for ponder and load-bearing for the
    // analyze-mode one-shot case.
    this.restartCallbacks.set(
      queryId,
      () => {
        this.stopQuery(queryId);
        const restartContext = deriveBoardAnalysisViewContext(boardId);
        if (restartContext.kind !== 'ready') return;
        this.analyzeActiveNode(restartContext, mode, visits);
      },
    );
    this.indexQueryOnBoard(boardId, queryId);
    return queryId;
  }

  /**
   * Re-issue every IN-FLIGHT analysis query. Used when a piece of
   * state external to the query parameters (the qEUBO toolbar-view
   * toggle in `useAppBootstrap`'s `qeubo.toolbarView` watcher,
   * currently the only caller) must propagate into the engine's
   * wire request. Each restart fires the per-query thunk
   * independently — with multiple coexisting queries on a board (a
   * concurrent range + ponder), every one re-issues with the new
   * parameters, which is the intended behaviour when the toggle
   * affects the analysis posture uniformly.
   *
   * **"In-flight", not "not explicitly stopped"** (maintainer-decided
   * 2026-06-10; the hydration-rebind audit §6.1 question, resolved).
   * `onAnalysisUpdate` reaps a query's restart thunk on natural
   * completion (every analyzed turn finalized), so the map iterated
   * here holds only queries still running — a completed query, or one
   * that finished before a disconnect, is NOT re-issued. This stops a
   * toolbar-view toggle (especially after a reconnect, where the
   * bookkeeping maps deliberately survive per the O15 decision) from
   * resurrecting queries the user believes dead at engine-compute
   * cost. See engine-connection.ts's owner docstring for the full
   * record.
   *
   * The per-query thunk's call site (`analyzeRange` /
   * `analyzeActiveNode`) handles its own cleanup via the
   * mode-scoped implicit primitives — ponder-replaces-ponder
   * happens naturally, range queries re-fire as new entries
   * alongside the (now-being-replaced) previous ones until the
   * thunk's internal cleanup paths catch up.
   */
  public restartActiveAnalyses(): void {
    for (const cb of Array.from(this.restartCallbacks.values())) {
      cb();
    }
  }

  /**
   * Whether a ponder-mode query is currently active on `boardId`.
   * Walks the board's active-query set; O(n) in the (small) number
   * of concurrent queries on the board, evaluated imperatively at
   * call time. Used by the spacebar toggle in `useUserIORegistry`
   * and the "Follow Me" watcher in `App.vue` — both consume the
   * predicate in response to a discrete event (key press,
   * navigation tick), not as a reactive dependency.
   */
  public isPondering(boardId: BoardId): boolean {
    const queryIds = this.boardToQueries.get(boardId);
    if (queryIds === undefined) return false;
    for (const qid of queryIds) {
      const info = this.activeQueries.get(qid);
      if (info?.mode === 'ponder') return true;
    }
    return false;
  }

  /**
   * Release the ponder-mode query on `boardId`, if any. Per-kind
   * cancel — leaves range / analyze queries on the same board
   * untouched. Used by the spacebar toggle in `useUserIORegistry`.
   * No-op if no ponder is active on the board. The mode-scoped
   * invariant ("one ponder per board") makes this well-defined
   * without a queryId parameter.
   */
  public stopPonderOnBoard(boardId: BoardId): void {
    const queryIds = this.boardToQueries.get(boardId);
    if (queryIds === undefined) return;
    for (const qid of Array.from(queryIds)) {
      const info = this.activeQueries.get(qid);
      if (info?.mode === 'ponder') {
        this.stopQuery(qid);
      }
    }
  }

  /**
   * Trust boundary for an analysis subscription's callback. Since the
   * `subscribe` API was made generic over the query type
   * (`subscribe<Q>`, work-status item
   * `subscribe-dispatch-structural-narrowing`), an analysis query's
   * callback receives `ResponseFor<KataGoAnalysisQuery>` =
   * `KataAnalysisResponse | KataErrorResponse` — the action variant is
   * already gone at the type level. This boundary still discriminates the
   * error variant before any consumer treats the packet as the analysis
   * variant — ADR-0002 Rule 4 (boundaries validate, they do not coerce) —
   * but the post-probe narrow to `KataAnalysisResponse` is now the
   * compiler's, with no `as` cast (the `'error' in res` `else` branch
   * leaves exactly `KataAnalysisResponse`). The precedent is
   * `awaitFinalPacket`'s `'error' in res` probe
   * (`composables/board/usePlayFromPosition.ts`); the same
   * field-presence discriminator is used here so the three sites
   * (this, that, and `katago-client.ts`'s global handler) read the
   * union identically.
   *
   * An error packet routed onto an analysis query's id (a bad palette
   * compiled to a Python error, an unknown SELECTOR `model`, a proxy-
   * side abort) was previously cast straight to `KataAnalysisResponse`
   * and fed to `onAnalysisUpdate`, where its absent
   * `isDuringSearch`/`turnNumber` read as a finalized turn — corrupting
   * telemetry `turnsCompleted`, firing the false ponder-exhausted
   * warning, reaping the restart thunk prematurely, and leaking the
   * `activeQueries` / `activeSubscriptions` entry (the subscription was
   * never torn down because the query looked complete). Work-status
   * item `analysis-subscribe-union-narrowing`.
   *
   * On an error packet:
   *   - The **user-facing** surface is already loud and is NOT
   *     re-emitted here: `KataGoClient.handleIncomingMessage` fires
   *     `callbacks.onError(response.error)` for every error packet
   *     before dispatching to the per-id subscriber, and this
   *     service wires that to `pushSystemMessage('error', errorMsg)`
   *     in `connect`. Emitting a second `pushSystemMessage` here would
   *     double-toast the same failure. The **developer** surface is
   *     added: a `console.warn` naming the misrouted-error event at
   *     this boundary (ADR-0002 loudness level 5), so the cast-site
   *     failure is self-evident in the console without depending on
   *     the reader knowing the global path fired.
   *   - The query lifecycle is released through `stopQuery` — the one
   *     complete release verb (it detaches the subscription, sends a
   *     best-effort wire `terminate`, and clears `activeQueries`,
   *     `activeSubscriptions`, `restartCallbacks`, `boardToQueries`,
   *     and the telemetry entry). The proxy already errored this
   *     query, so the `terminate` is redundant-but-benign
   *     (fire-and-forget, void). `stopQuery` early-returns if the id
   *     is already gone, so it is idempotent; deleting this query's
   *     sole subscriber mid-`forEach` in the client is safe (Set
   *     iteration tolerates deletion of the current element).
   */
  private routeSubscriptionResponse(
    res: KataAnalysisResponse | KataErrorResponse,
    queryId: QueryId,
  ): void {
    // The callback is closed over the SPA-minted query id, while the
    // response id is wire data. Validate their equality before re-branding:
    // a TypeScript union cannot establish runtime correlation.
    if (res.id !== queryId) {
      console.warn(
        `[analysis-service] response id mismatch for analysis subscription; `
        + `expected ${queryId}, received ${String(res.id)}. Releasing the expected query.`,
      );
      this.stopQuery(queryId);
      return;
    }
    const correlatedQueryId = asQueryId(res.id);

    if ('error' in res) {
      console.warn(
        `[analysis-service] error packet routed onto analysis query ${correlatedQueryId}; `
        + `surfaced via the global onError channel, releasing query bookkeeping:`,
        res.error,
      );
      this.stopQuery(correlatedQueryId);
      return;
    }
    // The `'error' in res` discriminant removed `KataErrorResponse`, so
    // `res` is `KataAnalysisResponse` here with no cast — the type the
    // generic `subscribe<KataGoAnalysisQuery>` already guarantees. (An
    // action response would never reach an analyze query's id; that
    // invariant is encoded in `ResponseFor` and the runtime id check above.)
    this.onAnalysisUpdate(res, correlatedQueryId);
  }

  private onAnalysisUpdate(response: KataAnalysisResponse, queryId: QueryId) {
    this.packetCount++;
    if (DEBUG_PACKETS) {
      const q = this.activeQueries.get(queryId);
      const diagnosticNow = q?.startedAt === undefined ? undefined : tryUserTimingNow();
      const dt = q?.startedAt !== undefined && diagnosticNow !== undefined
        ? (diagnosticNow - q.startedAt).toFixed(1)
        : 'n/a';
      console.log(
        `[analysis-service] packet +${dt}ms queryId=${queryId} `
        + `isDuringSearch=${response.isDuringSearch} rootVisits=${response.rootInfo?.visits} `
        + `moveInfos=${response.moveInfos?.length ?? 0} hasExtra=${!!response.extra}`
      );
    }
    // Telemetry observation — records visit progress for ETA
    // computation, regardless of whether the queryId is still in
    // `activeQueries` (the telemetry singleton's own lookup is
    // independent, so a packet arriving after `stopBoardAnalysis`
    // has cleared the local entry still updates ETA cleanly until
    // the telemetry unregister fires).
    const rootVisits = response.rootInfo?.visits ?? 0;
    telemetry.recordPacket(queryId, response.turnNumber, rootVisits, response.isDuringSearch);

    const queryInfo = this.activeQueries.get(queryId);
    if (!queryInfo) return;

    // Sole sanctioned resolution of a response to a nodeId: through the
    // `turnToNodeId` map minted alongside `analyzeTurns` at dispatch
    // time (`buildMovesAndTurnIndex`), never through a re-derived
    // tree-path index — see that function's docstring for why a second
    // independently-computed mapping is exactly the defect class this
    // line exists to foreclose.
    const nodeId = queryInfo.turnToNodeId.get(response.turnNumber);
    if (nodeId) {
      // RB-3 (ADR-0009): per-packet receive-work timing — the before-anchor
      // for the packet-receive chunking arc. DEV-only (dead-code-eliminated
      // in prod). Measures normalize + merge + stability + board mutation;
      // it EXCLUDES the version-bump render Vue flushes after this returns
      // (that is counted via `rb3:firstBump` in analysis-ledger.ts).
      // PERF-INSTRUMENTATION: RB-3 per-packet handler duration; DEV-gated optional clock and measure.
      const rb3Start = import.meta.env.DEV ? tryUserTimingNow() : undefined;
      // Normalise to canonical 'WHITE' framing before recording so
      // every downstream raw consumer — the query-scoped wait channel,
      // chart composables, ownership renderer, and bundle export —
      // sees consistent sign conventions regardless of what the user
      // asked KataGo for. Pure function over the typed signed
      // scalars; identity-returns the input when no flip is needed
      // (WHITE framing, or SIDETOMOVE with currentPlayer === 'W').
      const normalized = normalizePacketToWhiteFraming(response, queryInfo.framing);
      // Split the normalized packet into its provenance halves and record
      // each under its own key: the raw half (palette-independent) under
      // `rawKey`, the palette enrichment under `enrichedKey`. winrate-framing
      // flips raw signed scalars only, never `extra`, so the split is clean.
      const { extra, ...raw } = normalized;
      ledger.recordRaw(queryInfo.rawKey, nodeId, raw);
      if (extra) ledger.recordEnrichment(queryInfo.enrichedKey, nodeId, extra);
      // Stability-trajectory ingestion: every packet — preview and final
      // alike — contributes a V-axis observation to the per-extractor
      // trajectories for this (rawKey, nodeId). Keyed by `rawKey` (not the
      // enriched composite): every stability extractor reads only raw packet
      // fields, so the trajectory is palette-independent and must survive a
      // palette swap — mirrors the ledger raw store. The store consumes the
      // whole normalised packet; its change-point compression keeps storage
      // bounded. See `docs/notes/stability-surface-design-space.md` §"Option α".
      stabilityTrajectoryStore.record(queryInfo.rawKey, nodeId, normalized);
      const board = store.boards.find(b => b.id === queryInfo.boardId);
      if (board) {
        recordLastResponseBoard(board.id);
      }
      // Auto-save dirty signal: only authoritative finals trigger
      // the per-board dirty bump. During-search previews merge into
      // the existing ledger entry that the final supersedes, so
      // letting them bump dirty would auto-save half-finished
      // packets repeatedly. `useAutoSaveAnalyses` watches this
      // counter for rising-edge save triggers; gated by the
      // `analysisAutoSave` + `analysisStorageEnabled` pair at the
      // composable layer, so this hook always fires regardless.
      if (!response.isDuringSearch) {
        analysisPersistenceService.markDirty(queryInfo.boardId);
        // Publish this query's own final independently of ledger merge
        // arbitration. A lower-visit final may be rejected by recordRaw,
        // but it remains authoritative for this dispatch.
        this.queryAnalysisChannel.publish({
          queryId,
          nodeId,
          raw: { ...raw, isDuringSearch: false },
        });
      }
      if (import.meta.env.DEV && rb3Start !== undefined) {
        tryUserTimingMeasure({
          kind: 'since-start-time',
          name: 'rb3:handler',
          startTime: rb3Start,
        });
      }
    }

    // Ponder-ceiling-reached warning. A ponder-mode query is
    // structurally indefinite (single-turn analyzeTurns, no time
    // limit on the proxy side); the only realistic completion is
    // KataGo exhausting maxVisits. If a final packet
    // (isDuringSearch=false) arrives here for a ponder query, the
    // user's hardware is fast enough that ponder finished before
    // they stopped it — surface the ceiling and the registry path
    // so they can raise it. ponderCeiling is cleared on first
    // fire so the warning doesn't repeat (defensive: KataGo emits
    // one final per turn, but if a cache replay or proxy enrichment
    // ever produced two, the user only sees the message once per
    // query).
    if (
      queryInfo.ponderCeiling !== undefined
      && !response.isDuringSearch
    ) {
      pushSystemMessage(
        'warning',
        i18n.global.t('analysis.ponderExhausted', {
          visits: queryInfo.ponderCeiling.toLocaleString(),
        }),
      );
      this.activeQueries.set(queryId, { ...queryInfo, ponderCeiling: undefined });
    }

    // Restart-thunk reaping on natural completion. "Active" means
    // in-flight (maintainer-decided 2026-06-10; see
    // engine-connection.ts's owner docstring): once every analyzed
    // turn has settled (`isDuringSearch === false`), the query is
    // done and must not re-issue on a later `restartActiveAnalyses`
    // — a qEUBO toolbar-view toggle or a post-reconnect restart
    // should re-fire only the queries still in flight, not resurrect
    // completed work at engine-compute cost. We record the finalized
    // turn on the live entry (the ponder-ceiling branch above may
    // have replaced it; re-read to mutate the current one — the
    // `finalizedTurns` Set carries through the spread by reference)
    // and reap the thunk once the count reaches `analyzedTurnCount`.
    // The Set keys on `turnNumber` so a duplicate final for one turn
    // (cache replay / proxy enrichment) cannot over-count, mirroring
    // the ponder-ceiling clear's once-per-turn defence and the
    // telemetry singleton's auto-cleanup. Deliberately scoped to the
    // restart thunk: `activeQueries` / `activeSubscriptions` /
    // `boardToQueries` are left to the O15 reconcile-on-next-
    // interaction path (the bounded per-board map growth the
    // hydration-rebind audit §3.3 wrinkle 1 records as deliberate is
    // unchanged by this reap).
    if (!response.isDuringSearch) {
      const live = this.activeQueries.get(queryId);
      if (live) {
        live.finalizedTurns.add(response.turnNumber);
        if (live.finalizedTurns.size >= live.analyzedTurnCount) {
          this.restartCallbacks.delete(queryId);
        }
      }
    }
  }

  /**
   * Index a freshly-minted queryId under its board so
   * `stopBoardAnalysis(boardId)` can iterate every query the board
   * owns. Paired with the per-query release in `stopQuery`, which
   * removes the entry. Per-board entries get the empty set lazily
   * on first insert.
   */
  private indexQueryOnBoard(boardId: BoardId, queryId: QueryId): void {
    let set = this.boardToQueries.get(boardId);
    if (set === undefined) {
      set = new Set();
      this.boardToQueries.set(boardId, set);
    }
    set.add(queryId);
  }

  /**
   * Per-query release primitive. Detaches the client-side
   * subscription, sends a `terminate` to the proxy carrying this
   * query's id, and releases the per-query bookkeeping
   * (`activeQueries`, `activeSubscriptions`, `restartCallbacks`,
   * `boardToQueries`, telemetry). Idempotent on a queryId not in
   * `activeQueries` — early-returns before doing any work, so the
   * wire `terminate` is not emitted for already-released queries.
   */
  public subscribeToQueryPackets(
    queryId: QueryId,
    nodeId: NodeId,
    listener: QueryAnalysisListener,
  ): () => void {
    return this.queryAnalysisChannel.subscribe(queryId, nodeId, listener);
  }

  public stopQuery(queryId: QueryId): void {
    // Stop waiters before releasing the corresponding transport bookkeeping.
    this.queryAnalysisChannel.clear(queryId);
    const queryInfo = this.activeQueries.get(queryId);
    if (queryInfo === undefined) {
      return;
    }

    const unsub = this.activeSubscriptions.get(queryId);
    if (unsub) unsub();
    this.activeSubscriptions.delete(queryId);

    this.restartCallbacks.delete(queryId);

    const boardSet = this.boardToQueries.get(queryInfo.boardId);
    if (boardSet !== undefined) {
      boardSet.delete(queryId);
      if (boardSet.size === 0) {
        this.boardToQueries.delete(queryInfo.boardId);
      }
    }

    // Best-effort terminate; sendCommand's promise only ever resolves
    // (never rejects), so void marks the intentional fire-and-forget.
    void this.client.sendCommand({ id: `term-${Date.now()}`, action: 'terminate', terminateId: queryId });
    this.activeQueries.delete(queryId);
    // Release the telemetry entry too — the query is genuinely
    // terminated. (Natural completion has its own auto-cleanup
    // path inside the telemetry singleton; this branch handles
    // explicit interruption.)
    telemetry.unregisterQuery(queryId);
  }

  public stopBoardAnalysis(boardId: BoardId) {
    const queryIds = this.boardToQueries.get(boardId);
    if (queryIds !== undefined) {
      // Snapshot before iteration — stopQuery mutates the set as
      // it releases each entry; iterating the live set would skip
      // some queries.
      for (const qid of Array.from(queryIds)) {
        this.stopQuery(qid);
      }
    }
    // Defensive — stopQuery removes each entry as it goes, so the
    // map entry should already be settled. Belt-and-suspenders
    // against any future leftover-state case where a query was
    // registered without a stopQuery-reachable path. Idempotent.
    this.boardToQueries.delete(boardId);
  }

  /**
   * Stop every board's active analysis. Snapshots the active set
   * before iterating because stopBoardAnalysis mutates the underlying
   * map. Used by the HMR dispose hook below; safe to call from any
   * context that wants to release every per-board analysis resource
   * the singleton holds.
   */
  public stopAllBoardAnalyses(): void {
    const boardIds = Array.from(this.boardToQueries.keys());
    for (const boardId of boardIds) {
      this.stopBoardAnalysis(boardId);
    }
  }

  /**
   * Whether this service currently tracks any in-flight query
   * (analyze, ponder, or range) on ANY board. `stopAllBoardAnalyses`
   * is the only path that empties `activeQueries` back to zero (via
   * `stopQuery`'s synchronous bookkeeping release — see that method's
   * doc comment); natural packet completion does not remove the entry.
   * NOT currently called by `services/nncache-session.ts` — that
   * driver's `quiesce()` step calls `stopAllBoardAnalyses()` directly,
   * which synchronously empties `activeQueries` as a side effect, so
   * the same "no queries in flight" postcondition holds without a
   * separate check here. (That postcondition only covers THIS
   * service's own tracked queries, not every open request the engine
   * counts — see `nncache-session.ts`'s module header for the
   * `connectFresh`-based paths it can't see.) Exposed as a
   * general-purpose observer of the in-flight count for any future
   * caller that needs to check it without stopping anything.
   */
  public hasActiveQueries(): boolean {
    return this.activeQueries.size > 0;
  }

  /**
   * Forwards an action query to the underlying `KataGoClient`, for a
   * caller outside this service that needs the one-shot
   * action-request/response shape without owning its own WebSocket
   * connection. First (and, by design, only sanctioned) consumer:
   * `services/nncache-session.ts`'s cache_attach/cache_detach/
   * cache_dump/cache_stats verbs — this service still owns the sole
   * `KataGoClient` instance and the connection lifecycle; this is a
   * thin, typed pass-through, not a second transport.
   */
  public sendActionCommand(query: KataGoActionQuery): Promise<KataGoResponse> {
    return this.client.sendCommand(query);
  }

  /** Board-close release for `midTreeSetupWarnedBoards` (resource-ownership discipline). */
  public clearMidTreeSetupWarning(boardId: BoardId): void {
    this.midTreeSetupWarnedBoards.delete(boardId);
  }

  /** Workspace-reset release for `midTreeSetupWarnedBoards` (identity flip). */
  public clearAllMidTreeSetupWarnings(): void {
    this.midTreeSetupWarnedBoards.clear();
  }
}

export const analysisService = new AnalysisService();

// ── Teardown registration (ADR-0012 dependency inversion) ────────────────────
// closeBoard / resetWorkspace no longer import this service to drive cleanup
// (that store → service out-edge was the import cycle Tranche D broke); the
// service registers its own teardown here and the store calls the registry.
//
// Order is load-bearing for the board-close handler: `stopBoardAnalysis` MUST
// run before the ledger purge so an in-flight packet can't land between the
// two and re-populate the ledger after it was cleared (see closeBoard's
// docstring). `TeardownOrder.ENGINE_STOP` (< `LEDGER_PURGE`) carries that
// constraint explicitly — it does not depend on this module's load timing,
// which the import graph reshapes (analysis-ledger evaluates as a dependency
// of this very module). The workspace-reset stop is order-independent of the
// other identity-flip clears (no surviving cell is written by it), so it sits
// at DEFAULT.
registerBoardCloseHandler({
  label: 'analysis-service:stop',
  order: TeardownOrder.ENGINE_STOP,
  // Severs every in-flight analysis subscription this board owns (the
  // bulk-stop path; iterates `boardToQueries` and routes each queryId through
  // stopQuery). No-op when the board has no active analysis. (Audit O1.)
  run: (boardId) => analysisService.stopBoardAnalysis(boardId),
});
registerWorkspaceResetHandler({
  label: 'analysis:active-board-analyses',
  order: TeardownOrder.ENGINE_STOP,
  // Fires a terminate frame for every still-active query across all boards;
  // the per-board maps drop their entries on the way through. Engine-stop
  // first (same discipline as closeBoard) so an in-flight response can't
  // re-populate the ledger after purgeAll. (Audit O7.)
  run: () => analysisService.stopAllBoardAnalyses(),
});

// `midTreeSetupWarnedBoards` release (setup-toolkit mid-tree-drop notice,
// ledger row 622) — order-independent (DEFAULT band): this Set carries no
// engine-stop-before-ledger-purge constraint, it's purely "has this board
// already been told."
registerBoardCloseHandler({
  label: 'analysis-service:mid-tree-setup-warning',
  run: (boardId) => analysisService.clearMidTreeSetupWarning(boardId),
});
registerWorkspaceResetHandler({
  label: 'analysis-service:mid-tree-setup-warnings-all',
  run: () => analysisService.clearAllMidTreeSetupWarnings(),
});

// HMR dispose — dev-only. Vite re-instantiates this module's singleton
// when the file (or one of its transitive dependencies) is hot-replaced;
// without this hook the outgoing singleton's WebSocket and per-board
// bookkeeping become orphaned (the new singleton starts fresh, but the
// old singleton's in-flight ponders never receive a client-side
// terminate). The proxy's keep-alive middleware is the production
// safety net; this is the cleaner dev-loop path.
//
// Order matters: emit per-board terminate packets first, while the
// outgoing WebSocket is still open, so the proxy sees explicit
// terminates rather than only the disconnect-side orphan cleanup
// from Phase 1 of the keep-alive dispatch. Then close the WebSocket.
//
// import.meta.hot is undefined in production builds, so this whole
// block is dead code outside dev. The conditional is statically
// removable by Vite's tree-shaker.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    analysisService.stopAllBoardAnalyses();
    analysisService.disconnect();
  });
}
