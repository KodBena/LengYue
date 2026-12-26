/**
 * src/services/library-service.ts
 *
 * HTTP boundary for the SGF library — five verbs over the
 * /library endpoints. Single ACL: snake_case wire shapes from the
 * generated OpenAPI bindings (`src/types/backend.ts`) become
 * camelCase, branded domain types from `src/types.ts`. Raw
 * numbers become `GameSourceId`; raw UUID strings become
 * `BoardId`. The library row's `client_game_id` IS the same
 * `BoardId` a board lifetime keys on, so the brand carries
 * through to the card-mint integration path via the existing
 * `get_or_create_game_source_by_client_id` dedup.
 *
 * `importGames` is the only verb with non-trivial orchestration:
 * the shared import pipeline admits one batch at a time under count,
 * source-byte, concurrent-read and serialized-request-byte budgets.
 * The service is its transport adapter; it never materializes the
 * corpus-wide raw-content collection or flattened outcome list.
 *
 * No reactive state owned here. The library list buffer, the
 * player-suggest cache, and the import-progress observable
 * all live in F3 composables that compose this service; the
 * ACL stays stateless.
 *
 * License: Public Domain (The Unlicense)
 */

import { api, ApiError } from './api-client';
import { importLibrarySources, LIBRARY_IMPORT_BUDGET } from './library-import-pipeline';
import { asBoardId } from '../store/board-factory';
import type {
  GameSourceId,
  GameDisplayOrdinal,
  LibraryFilter,
  LibraryGame,
  LibraryGameListItem,
  LibraryImportInput,
  LibraryImportSource,
  LibraryImportOutcome,
  LibraryImportProgress,
  LibraryImportSummary,
  LibrarySortColumn,
  LibrarySortDirection,
  PlayerCount,
} from '../types';
import type { components } from '../types/backend';

// ── Wire-type aliases ────────────────────────────────────────────────────────

type LibraryGameWire = components['schemas']['LibraryGame'];
type LibraryGameListItemWire = components['schemas']['LibraryGameListItem'];
type ImportGameItemWire = components['schemas']['ImportGameItem'];
type ImportGamesRequestWire = components['schemas']['ImportGamesRequest'];
type ImportGamesResponseWire = components['schemas']['ImportGamesResponse'];
type ListGamesResponseWire = components['schemas']['ListGamesResponse'];
type ListPlayersResponseWire = components['schemas']['ListPlayersResponse'];
type ImportOutcomeWire = ImportGamesResponseWire['outcomes'][number];

// Wire-side sort enum (snake_case). Closed Literal vocabulary
// matching the backend's GameListSort.
type LibrarySortWire =
  | 'created_at'
  | 'date'
  | 'player_white'
  | 'player_black'
  | 'result'
  | 'ruleset'
  | 'board_size';

// ── Constants ────────────────────────────────────────────────────────────────

/** Count ceiling mirrored from backend SGF_LIBRARY_IMPORT_BATCH_MAX. */
export const IMPORT_MAX_FILES_PER_BATCH = LIBRARY_IMPORT_BUDGET.maxFilesPerBatch;

// ── Wire ↔ domain projections ────────────────────────────────────────────────

const SORT_TO_WIRE: Record<LibrarySortColumn, LibrarySortWire> = {
  createdAt: 'created_at',
  date: 'date',
  playerWhite: 'player_white',
  playerBlack: 'player_black',
  result: 'result',
  ruleset: 'ruleset',
  boardSize: 'board_size',
};

function fromWireGameListItem(wire: LibraryGameListItemWire): LibraryGameListItem {
  return {
    id: wire.id as GameSourceId, // ACL Band-2 brand mint (wire id → GameSourceId)
    // Per-user-id-enumeration design: client_game_id is no longer
    // Optional on the wire — closed exception, see types/library.ts.
    clientGameId: asBoardId(wire.client_game_id),
    playerWhite: wire.player_white,
    playerBlack: wire.player_black,
    date: wire.date,
    result: wire.result,
    ruleset: wire.ruleset,
    boardSize: wire.board_size,
    createdAt: wire.created_at,
    displayOrdinal: wire.display_ordinal as GameDisplayOrdinal, // ACL Band-2 brand mint
  };
}

function fromWireGame(wire: LibraryGameWire): LibraryGame {
  return {
    id: wire.id as GameSourceId, // ACL Band-2 brand mint (wire id → GameSourceId)
    clientGameId: asBoardId(wire.client_game_id),
    playerWhite: wire.player_white,
    playerBlack: wire.player_black,
    date: wire.date,
    result: wire.result,
    ruleset: wire.ruleset,
    boardSize: wire.board_size,
    metadataExtra: wire.metadata_extra,
    createdAt: wire.created_at,
    rawContent: wire.raw_content,
    displayOrdinal: wire.display_ordinal as GameDisplayOrdinal, // ACL Band-2 brand mint
  };
}

function toWireImportItem(input: LibraryImportInput): ImportGameItemWire {
  return {
    raw_content: input.rawContent,
    source_path: input.sourcePath,
  };
}

function fromWireImportOutcome(wire: ImportOutcomeWire): LibraryImportOutcome {
  switch (wire.status) {
    case 'created':
      return {
        status: 'created',
        gameId: wire.game_id as GameSourceId, // ACL Band-2 brand mint
        clientGameId: asBoardId(wire.client_game_id),
        displayOrdinal: wire.display_ordinal as GameDisplayOrdinal, // ACL Band-2 brand mint
      };
    case 'deduplicated':
      return {
        status: 'deduplicated',
        gameId: wire.game_id as GameSourceId, // ACL Band-2 brand mint
        // Per-user-id-enumeration design: closed exception, see
        // types/library.ts.
        clientGameId: asBoardId(wire.client_game_id),
        displayOrdinal: wire.display_ordinal as GameDisplayOrdinal, // ACL Band-2 brand mint
      };
    case 'errored':
      return {
        status: 'errored',
        error: wire.error,
      };
    default: {
      // Exhaustiveness check: a future wire variant added without a
      // corresponding `case` here fails to typecheck at this line and
      // throws at runtime per ADR-0002.
      const _exhaustive: never = wire;
      throw new Error(
        `Unknown ImportOutcome variant: ${JSON.stringify(_exhaustive)}`,
      );
    }
  }
}

// ── Public surface ───────────────────────────────────────────────────────────

export interface ListGamesQuery {
  readonly sort: LibrarySortColumn;
  readonly direction: LibrarySortDirection;
  readonly filter: LibraryFilter;
  readonly offset: number;
  readonly limit: number;
}

export interface ListGamesResult {
  readonly rows: readonly LibraryGameListItem[];
  readonly totalCount: number;
}

// 404 on GET /library/games/{id} is the routine "no such row OR
// cross-tenant" case — the 404-not-403 invariant. Silenced from
// the system-log push (the api-client still throws so `getGame`
// can return `null`).
const GET_GAME_SILENT = [404] as const;

export class LibraryService {
  /**
   * Paginated list of the caller's library, with sort + filter
   * + total_count. List rows exclude `rawContent` per the
   * column-projection discipline; the SPA fetches per-row body
   * on demand via `getGame` for the preview pane.
   */
  public async listGames(query: ListGamesQuery): Promise<ListGamesResult> {
    const params = new URLSearchParams();
    params.set('sort', SORT_TO_WIRE[query.sort]);
    params.set('direction', query.direction);
    const f = query.filter;
    if (f.playerLike !== null) params.set('player_like', f.playerLike);
    if (f.playerWhiteLike !== null) params.set('player_white_like', f.playerWhiteLike);
    if (f.playerBlackLike !== null) params.set('player_black_like', f.playerBlackLike);
    if (f.dateFrom !== null) params.set('date_from', f.dateFrom);
    if (f.dateTo !== null) params.set('date_to', f.dateTo);
    if (f.resultEq !== null) params.set('result_eq', f.resultEq);
    if (f.rulesetEq !== null) params.set('ruleset_eq', f.rulesetEq);
    if (f.boardSizeEq !== null) params.set('board_size_eq', String(f.boardSizeEq));
    params.set('offset', String(query.offset));
    params.set('limit', String(query.limit));

    const wire = await api.request<ListGamesResponseWire>(
      'GET',
      `/library/games?${params.toString()}`,
    );
    return {
      rows: wire.rows.map(fromWireGameListItem),
      totalCount: wire.total_count,
    };
  }

  /**
   * Fetch one library game's full row, including `rawContent`.
   * Returns `null` on 404 (row absent OR cross-tenant — the
   * caller cannot distinguish, per the 404-not-403 invariant);
   * other failures rethrow as the api-client's generic Error.
   */
  public async getGame(gameId: GameSourceId): Promise<LibraryGame | null> {
    try {
      const wire = await api.request<LibraryGameWire>(
        'GET',
        `/library/games/${gameId}`,
        undefined,
        { silentStatuses: GET_GAME_SILENT },
      );
      return fromWireGame(wire);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Delete one library game. The backend returns 204 on success
   * and 404 on miss/cross-tenant. Cascade behaviour on dependent
   * card_source rows is ON DELETE SET NULL (backend schema) —
   * cards minted from this game survive the delete with their
   * `game_source_id` nulled out.
   */
  public async deleteGame(gameId: GameSourceId): Promise<void> {
    await api.request<void>(
      'DELETE',
      `/library/games/${gameId}`,
    );
  }

  /**
   * Distinct player-name set across the caller's library,
   * frequency-ordered (most-common first; alphabetical ties).
   * Drives the SPA's filter-input autocomplete — fetched once
   * on Library tab mount, held in-memory by the F3 composable
   * (deliberately not in the persisted workspace document;
   * workspace is user-authored state, library players are
   * imported data). The F3 composable re-fetches after an
   * import completes.
   */
  public async listPlayers(): Promise<readonly PlayerCount[]> {
    const wire = await api.request<ListPlayersResponseWire>(
      'GET',
      '/library/players',
    );
    // Wire shape is structurally identical to PlayerCount — same
    // field names, same types — so no projection is needed beyond
    // typing the result. Both surfaces consume the same array.
    return wire.players;
  }

  /**
   * Import deferred file sources through the shared bounded pipeline.
   * Each transport call receives only one admitted batch; the pipeline
   * retains aggregate counts and a capped error sample, not all outcomes.
   * A request-level failure throws and stops later batches without retry.
   */
  public async importGames(
    sources: readonly LibraryImportSource[],
    onProgress?: (progress: LibraryImportProgress) => void,
  ): Promise<LibraryImportSummary> {
    return importLibrarySources(sources, {
      sendBatch: async (
        inputs: readonly LibraryImportInput[],
        onRequestBodyBytes: (byteLength: number) => void,
      ): Promise<readonly LibraryImportOutcome[]> => {
        const body: ImportGamesRequestWire = {
          games: inputs.map(toWireImportItem),
        };
        const wire = await api.requestJson<ImportGamesResponseWire>(
          'POST',
          '/library/games/import',
          body,
          LIBRARY_IMPORT_BUDGET.maxRequestBodyBytes,
          onRequestBodyBytes,
        );
        const outcomes = wire.outcomes.map(fromWireImportOutcome);
        if (outcomes.length !== inputs.length) {
          throw new Error(
            'Library import response cardinality mismatch: sent ' +
              inputs.length + ' files but received ' + outcomes.length + ' outcomes.',
          );
        }
        return outcomes;
      },
    }, onProgress);
  }
}

/**
 * Singleton instance. Matches the existing service-singleton
 * pattern (`AnalysisPersistenceService`, `BackendService`).
 * Tests construct their own instance with a fake `api` (or
 * mock `api.request`) to exercise the ACL in isolation.
 */
export const libraryService = new LibraryService();
