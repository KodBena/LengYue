/**
 * tests/fakes/app-backend-service.ts
 *
 * Narrow backend-service port used by full-App layout tests. These suites
 * exercise App's component composition and layout, not the backend's
 * Forest Directory, tag dictionary, or known-position transport.
 *
 * The port is deliberately typed from the real domain return contracts;
 * adding a new backend-service call to this boot path requires extending
 * this fake rather than silently returning an untyped placeholder.
 *
 * License: Public Domain (The Unlicense)
 */
import { vi } from 'vitest';
import type { CardId, ContentHash, ForestStat, TagStat } from '../../src/types';

export interface AppBackendServicePort {
  fetchKnownPositionHashes: () => Promise<Array<{ contentHash: ContentHash; cardId: CardId }>>;
  getForestStats: () => Promise<ForestStat[]>;
  getTags: () => Promise<TagStat[]>;
}

export const appBackendService = {
  fetchKnownPositionHashes: vi.fn< AppBackendServicePort['fetchKnownPositionHashes'] >().mockResolvedValue([]),
  getForestStats: vi.fn< AppBackendServicePort['getForestStats'] >().mockResolvedValue([]),
  getTags: vi.fn< AppBackendServicePort['getTags'] >().mockResolvedValue([]),
} satisfies AppBackendServicePort;

export function resetAppBackendService(): void {
  appBackendService.fetchKnownPositionHashes.mockReset().mockResolvedValue([]);
  appBackendService.getForestStats.mockReset().mockResolvedValue([]);
  appBackendService.getTags.mockReset().mockResolvedValue([]);
}
