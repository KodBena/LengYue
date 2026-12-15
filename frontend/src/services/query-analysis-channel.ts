/**
 * src/services/query-analysis-channel.ts
 *
 * Ephemeral fan-out for final packets belonging to one dispatched analysis
 * query. Unlike the shared analysis ledger, this channel does not merge by
 * visit count or retain packets: it preserves query provenance until each
 * waiter settles, then releases its listener.
 *
 * License: Public Domain (The Unlicense)
 */

import type { RawAnalysis } from '../engine/katago/types';
import type { NodeId, QueryId } from '../types';

/** A final raw packet correlated to its dispatch and target tree node. */
export type FinalRawAnalysis = Omit<RawAnalysis, 'isDuringSearch'> & {
  readonly isDuringSearch: false;
};

export interface QueryScopedAnalysisPacket {
  readonly queryId: QueryId;
  readonly nodeId: NodeId;
  readonly raw: FinalRawAnalysis;
}

export type QueryAnalysisEvent =
  | { readonly kind: 'final'; readonly packet: QueryScopedAnalysisPacket }
  | { readonly kind: 'stopped' };

export type QueryAnalysisListener = (event: QueryAnalysisEvent) => void;

export class QueryAnalysisChannel {
  private readonly listeners = new Map<QueryId, Map<NodeId, Set<QueryAnalysisListener>>>();

  public subscribe(queryId: QueryId, nodeId: NodeId, listener: QueryAnalysisListener): () => void {
    let byNode = this.listeners.get(queryId);
    if (byNode === undefined) {
      byNode = new Map<NodeId, Set<QueryAnalysisListener>>();
      this.listeners.set(queryId, byNode);
    }

    let nodeListeners = byNode.get(nodeId);
    if (nodeListeners === undefined) {
      nodeListeners = new Set<QueryAnalysisListener>();
      byNode.set(nodeId, nodeListeners);
    }
    nodeListeners.add(listener);

    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const liveByNode = this.listeners.get(queryId);
      const liveListeners = liveByNode?.get(nodeId);
      if (liveByNode === undefined || liveListeners === undefined) return;
      liveListeners.delete(listener);
      if (liveListeners.size === 0) liveByNode.delete(nodeId);
      if (liveByNode.size === 0) this.listeners.delete(queryId);
    };
  }

  public publish(packet: QueryScopedAnalysisPacket): void {
    const listeners = this.listeners.get(packet.queryId)?.get(packet.nodeId);
    if (listeners === undefined) return;
    const event: QueryAnalysisEvent = { kind: 'final', packet };
    for (const listener of Array.from(listeners)) listener(event);
  }

  /** Notify and release every pending listener owned by one stopped query. */
  public clear(queryId: QueryId): void {
    const byNode = this.listeners.get(queryId);
    if (byNode === undefined) return;
    this.listeners.delete(queryId);
    const event: QueryAnalysisEvent = { kind: 'stopped' };
    for (const listeners of byNode.values()) {
      for (const listener of Array.from(listeners)) listener(event);
    }
  }

  public clearAll(): void {
    for (const queryId of Array.from(this.listeners.keys())) this.clear(queryId);
  }
}
