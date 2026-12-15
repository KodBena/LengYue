/**
 * src/composables/analysis/wait-for-analysis.ts
 *
 * Wait for a final packet belonging to one dispatched QueryId and NodeId.
 * The shared ledger is a merged display/cache projection, not a completion
 * authority: visit arbitration can retain a sibling query's packet.
 *
 * Resolution is terminal on a matching final, timeout, AbortSignal, or
 * explicit stopQuery. Every path releases the timer, query subscription,
 * and abort listener from one settle() point.
 *
 * License: Public Domain (The Unlicense)
 */

import type { RawAnalysis } from '../../engine/katago/types';
import { analysisService } from '../../services/analysis-service';
import type {
  QueryAnalysisEvent,
  QueryAnalysisListener,
} from '../../services/query-analysis-channel';
import type { NodeId, QueryId } from '../../types';

export type AnalysisWaitReason = 'timeout' | 'aborted' | 'stopped';

export class AnalysisWaitError extends Error {
  readonly reason: AnalysisWaitReason;

  constructor(reason: AnalysisWaitReason) {
    super(`Analysis wait ${reason}`);
    this.name = 'AnalysisWaitError';
    this.reason = reason;
  }
}

export interface WaitForAnalysisRequest {
  readonly queryId: QueryId;
  readonly nodeId: NodeId;
  readonly turnNumber: number;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

function matchesTarget(event: QueryAnalysisEvent, request: WaitForAnalysisRequest): RawAnalysis | null {
  if (event.kind === 'stopped') return null;
  const { packet } = event;
  return packet.queryId === request.queryId
    && packet.nodeId === request.nodeId
    && packet.raw.turnNumber === request.turnNumber
    ? packet.raw
    : null;
}

export function waitForAnalysis(request: WaitForAnalysisRequest): Promise<RawAnalysis> {
  return new Promise((resolve, reject) => {
    if (request.signal?.aborted) {
      reject(new AnalysisWaitError('aborted'));
      return;
    }

    let settled = false;
    let timerId: number | null = null;
    let unsubscribe = (): void => undefined;

    const settle = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      unsubscribe();
      request.signal?.removeEventListener('abort', onAbort);
      fn();
    };

    const onAbort = (): void => settle(() => reject(new AnalysisWaitError('aborted')));
    const onQueryEvent: QueryAnalysisListener = event => {
      if (event.kind === 'stopped') {
        settle(() => reject(new AnalysisWaitError('stopped')));
        return;
      }
      const matched = matchesTarget(event, request);
      if (matched) settle(() => resolve(matched));
    };

    unsubscribe = analysisService.subscribeToQueryPackets(request.queryId, request.nodeId, onQueryEvent);
    timerId = window.setTimeout(
      () => settle(() => reject(new AnalysisWaitError('timeout'))),
      request.timeoutMs,
    );
    request.signal?.addEventListener('abort', onAbort, { once: true });
    if (request.signal?.aborted) onAbort();
  });
}
