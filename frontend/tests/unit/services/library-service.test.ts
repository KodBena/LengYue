/**
 * tests/unit/services/library-service.test.ts
 *
 * Tier-1 (pure-logic) and Tier-2 (effect-orchestration) tests for
 * the `LibraryService` ACL. The pure parts (snake_case ↔ camelCase
 * projection, sort-vocabulary map, exhaustiveness on the import-
 * outcome discriminator) and the orchestration parts (bounded source
 * batches, progress, and null on 404) are exercised through the service's
 * public surface with the HTTP request boundary mocked.
 *
 * Both request() and requestJson() are mocked at module load; the latter
 * reports the serialized body size to exercise the service's byte contract.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Hoisted mock — replaces the api singleton before the service
// module loads.
// Spread the real module (so the real `ApiError` class is preserved for
// the service's `instanceof ApiError` check — tests/CLAUDE.md "Partially
// mocking a module") and override only the `api` singleton's request.
vi.mock('../../../src/services/api-client', async () => {
  const actual = await vi.importActual<typeof import('../../../src/services/api-client')>(
    '../../../src/services/api-client',
  );
  return {
    ...actual,
    api: {
      request: vi.fn(),
      requestJson: vi.fn(),
    },
  };
});

import { api, ApiError } from '../../../src/services/api-client';
import {
  LibraryService,
  type ListGamesQuery,
} from '../../../src/services/library-service';
import { LIBRARY_IMPORT_BUDGET } from '../../../src/services/library-import-budget';
import type {
  LibraryFilter,
  LibraryImportSource,
} from '../../../src/types';

const mockRequest = vi.mocked(api.request);
const mockRequestJson = vi.mocked(api.requestJson);

const EMPTY_FILTER: LibraryFilter = {
  playerWhiteLike: null,
  playerBlackLike: null,
  dateFrom: null,
  dateTo: null,
  resultEq: null,
  rulesetEq: null,
  boardSizeEq: null,
};

const BASE_QUERY: ListGamesQuery = {
  sort: 'createdAt',
  direction: 'desc',
  filter: EMPTY_FILTER,
  offset: 0,
  limit: 100,
};

beforeEach(() => {
  mockRequest.mockReset();
  mockRequestJson.mockReset();
});

// ─── listGames: URL composition + projection ────────────────────────────────

describe('LibraryService.listGames', () => {
  it('maps camelCase sort to snake_case wire vocabulary', async () => {
    mockRequest.mockResolvedValueOnce({ rows: [], total_count: 0 });
    const svc = new LibraryService();
    await svc.listGames({ ...BASE_QUERY, sort: 'playerWhite' });

    const [method, url] = mockRequest.mock.calls[0];
    expect(method).toBe('GET');
    expect(url).toContain('sort=player_white');
  });

  it('emits filter params only when set', async () => {
    mockRequest.mockResolvedValueOnce({ rows: [], total_count: 0 });
    const svc = new LibraryService();
    await svc.listGames({
      ...BASE_QUERY,
      filter: {
        ...EMPTY_FILTER,
        playerWhiteLike: 'Cho',
        boardSizeEq: 19,
      },
    });

    const url = mockRequest.mock.calls[0][1];
    expect(url).toContain('player_white_like=Cho');
    expect(url).toContain('board_size_eq=19');
    expect(url).not.toContain('player_black_like');
    expect(url).not.toContain('date_from');
  });

  it('projects rows to camelCase domain types with branded ids', async () => {
    mockRequest.mockResolvedValueOnce({
      rows: [{
        id: 42,
        client_game_id: '11111111-2222-3333-4444-555555555555',
        player_white: 'Alice',
        player_black: 'Bob',
        date: '2024-01-01',
        result: 'B+R',
        ruleset: 'Japanese',
        board_size: 19,
        created_at: '2026-05-24T00:00:00Z',
      }],
      total_count: 1,
    });
    const svc = new LibraryService();
    const result = await svc.listGames(BASE_QUERY);

    expect(result.totalCount).toBe(1);
    expect(result.rows).toHaveLength(1);
    const row = result.rows[0];
    expect(row.id).toBe(42);
    expect(row.clientGameId).toBe('11111111-2222-3333-4444-555555555555');
    expect(row.playerWhite).toBe('Alice');
    expect(row.boardSize).toBe(19);
    expect(row.createdAt).toBe('2026-05-24T00:00:00Z');
  });

  it('preserves null clientGameId on legacy rows', async () => {
    mockRequest.mockResolvedValueOnce({
      rows: [{
        id: 1,
        client_game_id: null,
        player_white: null,
        player_black: null,
        date: null,
        result: null,
        ruleset: null,
        board_size: null,
        created_at: '2026-05-24T00:00:00Z',
      }],
      total_count: 1,
    });
    const svc = new LibraryService();
    const result = await svc.listGames(BASE_QUERY);
    expect(result.rows[0].clientGameId).toBeNull();
  });
});

// ─── getGame: 404-not-403 + projection ──────────────────────────────────────

describe('LibraryService.getGame', () => {
  it('returns null on 404', async () => {
    mockRequest.mockRejectedValueOnce(new ApiError(404, 'Library game not found'));
    const svc = new LibraryService();
    const result = await svc.getGame(999 as never);
    expect(result).toBeNull();
  });

  it('rethrows non-404 errors', async () => {
    mockRequest.mockRejectedValueOnce(new ApiError(500, 'oops'));
    const svc = new LibraryService();
    await expect(svc.getGame(1 as never)).rejects.toThrow(/500/);
  });

  it('projects detail row including rawContent and metadataExtra', async () => {
    mockRequest.mockResolvedValueOnce({
      id: 7,
      client_game_id: '11111111-2222-3333-4444-555555555555',
      player_white: 'Alice',
      player_black: 'Bob',
      date: null,
      result: null,
      ruleset: null,
      board_size: 19,
      metadata_extra: { KM: '6.5', source_path: 'sgf_db/1996/x.sgf' },
      created_at: '2026-05-24T00:00:00Z',
      raw_content: '(;FF[4]C[A])',
    });
    const svc = new LibraryService();
    const game = await svc.getGame(7 as never);
    expect(game).not.toBeNull();
    expect(game!.rawContent).toBe('(;FF[4]C[A])');
    expect(game!.metadataExtra.source_path).toBe('sgf_db/1996/x.sgf');
    expect(game!.metadataExtra.KM).toBe('6.5');
  });
});

// ─── deleteGame ─────────────────────────────────────────────────────────────

describe('LibraryService.deleteGame', () => {
  it('issues a DELETE to /library/games/{id}', async () => {
    mockRequest.mockResolvedValueOnce(undefined);
    const svc = new LibraryService();
    await svc.deleteGame(42 as never);
    const [method, url] = mockRequest.mock.calls[0];
    expect(method).toBe('DELETE');
    expect(url).toBe('/library/games/42');
  });
});

// ─── listPlayers ────────────────────────────────────────────────────────────

describe('LibraryService.listPlayers', () => {
  it('returns the players array (name + count) from the wire response', async () => {
    const wireRows = [
      { name: 'Bob', count: 3 },
      { name: 'Alice', count: 1 },
      { name: 'Carol', count: 1 },
    ];
    mockRequest.mockResolvedValueOnce({ players: wireRows });
    const svc = new LibraryService();
    const result = await svc.listPlayers();
    expect(result).toEqual(wireRows);
  });
});

// ─── importGames: bounded lazy source batches + outcome reduction ───────────

function makeImportSource(
  fileName: string,
  content: string,
  sourcePath: string | null = null,
): LibraryImportSource {
  const file = new File([], fileName);
  Object.defineProperty(file, 'size', {
    value: new TextEncoder().encode(content).byteLength,
    configurable: true,
  });
  Object.defineProperty(file, 'text', {
    value: async () => content,
    configurable: true,
  });
  if (sourcePath !== null) {
    Object.defineProperty(file, 'webkitRelativePath', {
      value: sourcePath,
      configurable: true,
    });
  }
  return { file };
}

function createdWire(index: number) {
  return {
    status: 'created',
    game_id: index,
    client_game_id: '11111111-2222-3333-4444-555555555555',
    display_ordinal: index,
  };
}

describe('LibraryService.importGames', () => {
  it('returns an empty summary without hitting the network on empty input', async () => {
    const svc = new LibraryService();
    const result = await svc.importGames([]);

    expect(result.totalFiles).toBe(0);
    expect(result.counts).toEqual({ created: 0, deduplicated: 0, errored: 0 });
    expect(result.errorSamples).toEqual([]);
    expect(mockRequestJson).not.toHaveBeenCalled();
  });

  it('sends one source batch through requestJson and projects the outcome', async () => {
    mockRequestJson.mockResolvedValueOnce({
      outcomes: [createdWire(7)],
    } as never);
    const svc = new LibraryService();
    const result = await svc.importGames([
      makeImportSource('one.sgf', '(;FF[4])'),
    ]);

    expect(mockRequestJson).toHaveBeenCalledTimes(1);
    const [method, url, body, maxBytes] = mockRequestJson.mock.calls[0];
    expect(method).toBe('POST');
    expect(url).toBe('/library/games/import');
    expect(maxBytes).toBeGreaterThan(0);
    expect(body).toEqual({
      games: [{ raw_content: '(;FF[4])', source_path: null }],
    });
    expect(result.counts).toEqual({ created: 1, deduplicated: 0, errored: 0 });
    expect(result.filesCompleted).toBe(1);
  });

  it('limits each request by the backend item-count ceiling without prebuilding chunk arrays', async () => {
    mockRequestJson.mockImplementation(async (_method, _url, body, _maximum, onBytes) => {
      const request = body as { games: Array<{ raw_content: string; source_path: string | null }> };
      const byteLength = new TextEncoder().encode(JSON.stringify(request)).byteLength;
      onBytes?.(byteLength);
      return {
        outcomes: request.games.map((_, index) => createdWire(index + 1)),
      } as never;
    });
    const sources = Array.from({ length: LIBRARY_IMPORT_BUDGET.maxFilesPerBatch + 1 }, (_, index) =>
      makeImportSource('f-' + index + '.sgf', 'x'),
    );

    const result = await new LibraryService().importGames(sources);

    expect(mockRequestJson).toHaveBeenCalledTimes(2);
    const firstBody = mockRequestJson.mock.calls[0][2] as { games: unknown[] };
    const secondBody = mockRequestJson.mock.calls[1][2] as { games: unknown[] };
    expect(firstBody.games).toHaveLength(LIBRARY_IMPORT_BUDGET.maxFilesPerBatch);
    expect(secondBody.games).toHaveLength(1);
    expect(result.totalFiles).toBe(LIBRARY_IMPORT_BUDGET.maxFilesPerBatch + 1);
    expect(result.counts.created).toBe(LIBRARY_IMPORT_BUDGET.maxFilesPerBatch + 1);
    expect(result.metrics.peakRequestBodyBytes).toBeGreaterThan(0);
  });

  it('publishes reading and uploading progress with bounded counts', async () => {
    mockRequestJson.mockImplementationOnce(async (_method, _url, body, _maximum, onBytes) => {
      onBytes?.(new TextEncoder().encode(JSON.stringify(body)).byteLength);
      return { outcomes: [createdWire(1)] } as never;
    });
    const events: Array<{ stage: string; filesRead: number; filesCompleted: number }> = [];

    const result = await new LibraryService().importGames(
      [makeImportSource('progress.sgf', 'x')],
      event => events.push({
        stage: event.stage,
        filesRead: event.filesRead,
        filesCompleted: event.filesCompleted,
      }),
    );

    expect(events.map(event => event.stage)).toEqual([
      'reading', 'reading', 'uploading', 'uploading',
    ]);
    expect(events[0].filesRead).toBe(1);
    expect(events[0].filesCompleted).toBe(0);
    expect(events[1].filesRead).toBe(1);
    expect(events[1].filesCompleted).toBe(0);
    expect(events[2].filesCompleted).toBe(0);
    expect(events[3].filesCompleted).toBe(1);
    expect(result.metrics.requestCount).toBe(1);
  });

  it('forwards source_path on the wire when provided', async () => {
    mockRequestJson.mockResolvedValueOnce({
      outcomes: [createdWire(1), createdWire(2)],
    } as never);
    await new LibraryService().importGames([
      makeImportSource('x.sgf', 'sgf-A', 'sgf_db/1996/x.sgf'),
      makeImportSource('y.sgf', 'sgf-B'),
    ]);
    const body = mockRequestJson.mock.calls[0][2] as {
      games: Array<{ raw_content: string; source_path: string | null }>;
    };
    expect(body.games[0].source_path).toBe('sgf_db/1996/x.sgf');
    expect(body.games[1].source_path).toBeNull();
  });

  it('reduces all three per-file outcome variants without retaining the outcome array', async () => {
    mockRequestJson.mockResolvedValueOnce({
      outcomes: [
        createdWire(1),
        {
          status: 'deduplicated',
          game_id: 2,
          client_game_id: '22222222-2222-3333-4444-555555555555',
          display_ordinal: 2,
        },
        { status: 'errored', error: 'malformed' },
      ],
    } as never);
    const result = await new LibraryService().importGames([
      makeImportSource('a.sgf', 'a'),
      makeImportSource('b.sgf', 'b'),
      makeImportSource('c.sgf', 'c'),
    ]);

    expect(result.counts).toEqual({ created: 1, deduplicated: 1, errored: 1 });
    expect(result.filesCompleted).toBe(3);
    expect(result.errorSamples).toEqual([{ fileName: 'c.sgf', message: 'malformed' }]);
    expect('outcomes' in result).toBe(false);
  });

  it('retains the source order across sequential request batches', async () => {
    const sources = Array.from({ length: LIBRARY_IMPORT_BUDGET.maxFilesPerBatch + 1 }, (_, index) =>
      makeImportSource('f-' + index + '.sgf', 'x-' + index),
    );
    mockRequestJson.mockImplementation(async (_method, _url, body) => {
      const request = body as { games: Array<{ raw_content: string }> };
      return {
        outcomes: request.games.map((_, index) => createdWire(index + 1)),
      } as never;
    });

    await new LibraryService().importGames(sources);

    const first = mockRequestJson.mock.calls[0][2] as { games: Array<{ raw_content: string }> };
    const second = mockRequestJson.mock.calls[1][2] as { games: Array<{ raw_content: string }> };
    expect(first.games[0].raw_content).toBe('x-0');
    expect(first.games[first.games.length - 1].raw_content).toBe('x-' + (LIBRARY_IMPORT_BUDGET.maxFilesPerBatch - 1));
    expect(second.games[0].raw_content).toBe('x-' + LIBRARY_IMPORT_BUDGET.maxFilesPerBatch);
  });
});
