// @vitest-environment node
/**
 * Regression witnesses for exhaustive and fail-fast campaign outcomes.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  shouldContinueCampaign,
  summarizeCampaignOutcomes,
} from '../../../tools/issue-734-attribution/campaign-policy.ts';

describe('Issue #734 campaign task outcomes', () => {
  it('continues independent tasks after a failed capture by default', () => {
    expect(shouldContinueCampaign(
      { kind: 'failed', taskId: '003-firefox-keyboard', reason: 'browser did not launch' },
      'continue',
    )).toBe(true);
  });

  it('preserves explicit fail-fast behavior for targeted diagnosis', () => {
    expect(shouldContinueCampaign(
      { kind: 'failed', taskId: '003-firefox-keyboard', reason: 'browser did not launch' },
      'fail-fast',
    )).toBe(false);
    expect(shouldContinueCampaign(
      { kind: 'succeeded', taskId: '002-chromium-keyboard' },
      'fail-fast',
    )).toBe(true);
  });

  it('stops when diagnostic evidence cannot be persisted, even in exhaustive mode', () => {
    expect(shouldContinueCampaign(
      {
        kind: 'infrastructure-failure',
        taskId: '003-firefox-keyboard',
        reason: 'events log write failed',
      },
      'continue',
    )).toBe(false);
  });

  it('retains every failed task and its diagnostic in campaign order', () => {
    expect(summarizeCampaignOutcomes([
      { kind: 'succeeded', taskId: '001-node-baseline' },
      { kind: 'failed', taskId: '003-firefox-keyboard', reason: 'launch failed' },
      { kind: 'succeeded', taskId: '004-firefox-tree' },
      { kind: 'failed', taskId: '005-chromium-tree', reason: 'trace export failed' },
    ])).toEqual({
      kind: 'failed',
      failureKind: 'child-task-failures',
      taskCount: 4,
      failedTaskIds: ['003-firefox-keyboard', '005-chromium-tree'],
      failures: [
        { kind: 'failed', taskId: '003-firefox-keyboard', reason: 'launch failed' },
        { kind: 'failed', taskId: '005-chromium-tree', reason: 'trace export failed' },
      ],
    });
  });

  it('classifies diagnostic-storage failure as campaign infrastructure failure', () => {
    expect(summarizeCampaignOutcomes([
      { kind: 'succeeded', taskId: '001-node-baseline' },
      {
        kind: 'infrastructure-failure',
        taskId: '002-chromium-keyboard',
        reason: 'events log write failed',
      },
    ])).toMatchObject({
      kind: 'failed',
      failureKind: 'campaign-infrastructure-failure',
      failedTaskIds: ['002-chromium-keyboard'],
    });
  });

  it('distinguishes a fully successful campaign from an incomplete one', () => {
    expect(summarizeCampaignOutcomes([
      { kind: 'succeeded', taskId: '001-node-baseline' },
      { kind: 'succeeded', taskId: '002-chromium-keyboard' },
    ])).toEqual({ kind: 'completed', taskCount: 2 });
  });

  it('rejects malformed task outcomes at the boundary', () => {
    expect(() => summarizeCampaignOutcomes([
      { kind: 'failed', taskId: '003-firefox-keyboard' } as never,
    ])).toThrow(/succeeded, failed, or infrastructure-failure/u);
  });
});
