/**
 * Contract tests for the #734 Chromium trace and Gecko raw-profile analyzers.
 *
 * These tests verify source-format decoding, workload witness admission, and
 * the deliberate separation of sample estimates from exact browser timings.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  analyzeChromiumTrace,
  analyzeGeckoProfile,
  summarizeDurationMs,
  compareWorkloadSummaries,
  isAdmittedSpaCapture,
  bindScenarioSummaryToCapture,
  describeIssue734Failure,
  decodeTimedAutorepeatEvidence,
  decodeTreePresentationMilestoneEvidence,
  decodeTreeExpansionEvidence,
} from '../../../../tools/issue-734-attribution/analysis';

describe('duration distribution summaries', () => {
  it('retains the sum of finite duration samples without changing distribution statistics', () => {
    const summary = summarizeDurationMs([0.3, 0.6, Number.NaN, Number.POSITIVE_INFINITY]);
    expect(summary).toMatchObject({
      sampleCount: 2,
      min: 0.3,
      median: 0.3,
      p90: 0.6,
      max: 0.6,
    });
    expect(summary.totalMs).toBeCloseTo(0.9, 10);
    expect(summarizeDurationMs([])).toEqual({
      sampleCount: 0,
      min: null,
      median: null,
      p90: null,
      max: null,
      totalMs: 0,
    });
  });
});

function browserEnvironment() {
  return {
    userAgent: 'test browser',
    platform: 'Linux x86_64',
    hardwareConcurrency: 8,
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  };
}

interface KeyboardSummaryFixture extends Record<string, unknown> {
  readonly repeatsPerSample: number;
  readonly presentationMilestone: unknown;
  readonly measured: Array<Record<string, unknown> & {
    navigationEventIndices: number[];
  }>;
}

interface KeyboardSummaryOverrides extends Record<string, unknown> {
  readonly repeatsPerSample?: number;
  readonly presentationMilestone?: unknown;
  readonly measured?: KeyboardSummaryFixture['measured'];
}

function keyboardSummary(
  overrides: KeyboardSummaryOverrides = {},
): KeyboardSummaryFixture {
  const base = {
    scenario: 'keyboard-autorepeat',
    browserMode: 'headless',
    environment: browserEnvironment(),
    graphWitness: { structuralChecksum: 'graph-734-checksum' },
    stimulus: {
      kind: 'synthetic-timed-autorepeat',
      source: 'window.KeyboardEvent',
      eventTrust: 'untrusted',
      schedule: 'absolute-deadline',
    },
    navigationWorkloadEquivalent: true,
    presentationMilestone: null,
    mainlineNodeCount: 20,
    initialDelayMs: 195,
    repeatHz: 62,
    repeatsPerSample: 4,
    requestedKeydownsPerSample: 5,
    warmupCount: 1,
    repetitionCount: 5,
    measured: Array.from({ length: 5 }, () => ({
      elapsedMs: 200,
      deliveredKeydownCount: 5,
      claimedKeydownCount: 5,
      registryClaimedEventIndices: [0, 1, 2, 3, 4],
      browserDefaultPreventedCount: 5,
      navigationHandlerInvocationCount: 3,
      cursorTransitionCount: 3,
      coalescedKeydownCount: 2,
      coalescingRatio: 0.4,
      navigationEventIndices: [0, 2, 4],
      availableMainlineSteps: 19,
      actualNavigationSteps: 3,
      finalCursorIndex: 3,
      resultingCursorPathIndices: [0, 1, 2, 3],
      processedCursorIndices: [1, 2, 3],
      dispatchDurationMs: { sampleCount: 5, median: 0.1, p90: 0.2 },
      interArrivalMs: { sampleCount: 4, median: 16.1, p90: 16.2 },
      scheduleLatenessMs: { sampleCount: 5, median: 0.1, p90: 0.4 },
      initialDelayObservedMs: 195,
    })),
    ...overrides,
  };
  return {
    ...base,
    ...overrides,
    repeatsPerSample: overrides.repeatsPerSample ?? base.repeatsPerSample,
    measured: overrides.measured ?? base.measured,
    presentationMilestone: overrides.presentationMilestone ?? base.presentationMilestone,
  };
}

function treePresentationSummary(overrides: Record<string, unknown> = {}) {
  const visibleMainlinePathIndices = [7, 8, 9, 10, 11];
  const fullyVisibleMainlinePathIndices = [7, 8, 9, 10, 11];
  const partiallyVisibleMainlinePathIndices = [12];
  const intersectingMainlinePathIndices = [
    ...fullyVisibleMainlinePathIndices,
    ...partiallyVisibleMainlinePathIndices,
  ];
  const scrollport = { left: 100, top: 50, right: 400, bottom: 230 };
  return keyboardSummary({
    presentationMilestone: {
      kind: 'fixed-mainline-cursor',
      command: 'nav.goTo',
      targetPathIndex: 9,
      pathNodeCount: 20,
      commandDispatchMs: 0.1,
      vueFlushMs: 2,
      twoFrameSettleMs: 20,
      elapsedMs: 22.1,
      viewportWitness: {
        orientation: 'vertical',
        cellSizePx: 24,
        pathNodeCount: 20,
        treeLayoutWitness: {
          visibleNodeCount: 20,
          visibleEdgeCount: 19,
          layoutChecksum: 'tree-layout-checksum',
        },
        cursorPathIndex: 9,
        targetPathIndex: 9,
        visibleMainlinePathIndices,
        visibleMainlineLineCount: visibleMainlinePathIndices.length,
        targetCursorCenterVisible: true,
        intersectingMainlinePathIndices,
        partiallyVisibleMainlinePathIndices,
        fullyVisibleMainlinePathIndices,
        viewport: {
          scrollport,
          visibleClip: scrollport,
          clientWidthPx: 300,
          clientHeightPx: 180,
          scrollWidthPx: 300,
          scrollHeightPx: 600,
          scrollLeftPx: 0,
          scrollTopPx: 200,
        },
      },
    },
    ...overrides,
  });
}

function treeSummary(overrides: Record<string, unknown> = {}) {
  return {
    scenario: 'tree-expand-collapse',
    browserMode: 'headless',
    environment: browserEnvironment(),
    graphWitness: { structuralChecksum: 'graph-734-checksum' },
    forkChildCount: 4,
    variationChildCount: 3,
    warmupCount: 1,
    repetitionCount: 5,
    cyclesPerRepetition: 10,
    collapsedWitness: {
      visibleNodeCount: 20,
      visibleEdgeCount: 19,
      layoutChecksum: 'collapsed-layout',
    },
    expandedWitness: {
      visibleNodeCount: 24,
      visibleEdgeCount: 23,
      layoutChecksum: 'expanded-layout',
    },
    screen: { orientation: 'vertical', cellSizePx: 20 },
    ...overrides,
  };
}

function geckoProfile<Version extends number = 5>(
  version: Version = 5 as Version,
) {
  return {
    meta: {
      version,
      product: 'Firefox',
      platform: 'Linux',
      oscpu: 'Linux x86_64',
      interval: 1,
    },
    threads: [{
      name: 'GeckoMain',
      processName: 'Content Process',
      processType: 'tab',
      pid: 101,
      tid: 202,
      stringTable: [
        '(root)',
        'doWork',
        'UserTiming',
        'GC',
        'scenario:keyboard-autorepeat:sample-1:start',
        'scenario:keyboard-autorepeat:sample-1:end',
        'scenario:keyboard-autorepeat:sample-1',
        'GarbageCollection',
      ],
      samples: {
        schema: { stack: 0, time: 1, eventDelay: 2 },
        data: [
          [1, 10, 0.5],
          [1, 11, 1.5],
        ],
      },
      frameTable: {
        schema: { location: 0 },
        data: [
          [0],
          [1],
        ],
      },
      stackTable: {
        schema: { frame: 0, prefix: 1 },
        data: [
          [0, null],
          [1, 0],
        ],
      },
      markers: {
        schema: { name: 0, time: 1, data: 2 },
        data: [
          [2, 10.1, {
            type: 'UserTiming',
            name: 'scenario:keyboard-autorepeat:sample-1:start',
            entryType: 'mark',
          }],
          [2, 12.2, {
            type: 'UserTiming',
            name: 'scenario:keyboard-autorepeat:sample-1:end',
            entryType: 'mark',
          }],
          [2, 12.3, {
            type: 'UserTiming',
            name: 'scenario:keyboard-autorepeat:sample-1',
            entryType: 'measure',
          }],
          [3, 12.4, { type: 'tracing', category: 'GC' }],
          [7, 13, { type: 'tracing', category: 'GC', interval: 'start' }],
          [7, 14.4, { type: 'tracing', category: 'GC', interval: 'end' }],
        ],
      },
    }],
  };
}


function geckoV32Profile() {
  const profile = geckoProfile(32);
  Object.assign(profile.meta, {
    categories: [
      { name: 'JavaScript', subcategories: ['Other'] },
      { name: 'Other', subcategories: ['Other'] },
      { name: 'Network', subcategories: ['Other'] },
      { name: 'DOM', subcategories: ['Other'] },
      { name: 'Profiler', subcategories: ['Other'] },
      { name: 'GC / CC', subcategories: ['Minor GC', 'Major GC'] },
    ],
  });
  const thread = profile.threads[0];
  if (!thread) throw new Error('test profile has no thread');
  // Marker names and row semantics are taken from the captured Firefox v32 profile.
  thread.stringTable.push('GCSlice', 'Awake', 'CC', 'ReadAheadLib');
  Object.assign(thread.markers, {
    schema: {
      name: 0,
      startTime: 1,
      endTime: 2,
      phase: 3,
      category: 4,
      data: 5,
    },
    data: [
      [2, 10.1, 0, 0, 3, {
        type: 'UserTiming',
        name: 'scenario:keyboard-autorepeat:sample-1:start',
        entryType: 'mark',
      }],
      [2, 10.1, 12.2, 1, 3, {
        type: 'UserTiming',
        name: 'scenario:keyboard-autorepeat:sample-1',
        entryType: 'measure',
      }],
      [2, 12.2, 0, 0, 3, {
        type: 'UserTiming',
        name: 'scenario:keyboard-autorepeat:sample-1:end',
        entryType: 'mark',
      }],
      [3, 12.4, 0, 0, 5, { type: 'tracing', category: 'GC' }],
      [10, 13, 0, 2, 5, { type: 'CC' }],
      // For phase 3, startTime is only a placeholder; endTime is authoritative.
      [10, 0, 14.4, 3, 5, { type: 'CC' }],
      [8, 15, 15.25, 1, 5, { type: 'GCSlice' }],
      // The captured profile has rows with the trailing optional payload cell absent.
      [11, 16, 16.01, 1, 1],
      // Awake markers also exercise phase-specific endpoint interpretation.
      [9, 17, 0, 2, 1],
      [9, 0, 17.1, 3, 1],
    ],
  });
  return profile;
}

describe('Issue #734 Gecko raw-profile analysis', () => {

  it('aligns Gecko child-process samples and GC marker phases to validated per-sample User Timing windows', () => {
    const profile = geckoProfile();
    Object.assign(profile.meta, { startTime: 100000, interval: 1 });
    const thread = profile.threads[0];
    if (!thread) throw new Error('test profile has no thread');
    Object.assign(thread.samples, {
      data: [[1, 10, 0.1], [1, 10.2, 0.5], [1, 10.8, 0.6], [1, 11, 0.1]],
    });
    Object.assign(thread.markers, {
      data: [
        [2, 10.1, { type: 'UserTiming', name: 'scenario:tree-expand-collapse:sample-1:start', entryType: 'mark' }],
        [2, 10.9, { type: 'UserTiming', name: 'scenario:tree-expand-collapse:sample-1:end', entryType: 'mark' }],
        [7, 10.5, { type: 'tracing', category: 'GC' }],
        [7, 10.95, { type: 'tracing', category: 'GC' }],
      ],
    });
    const childProfile = {
      meta: { ...profile.meta, startTime: 100250 },
      threads: profile.threads,
    };
    const rootProfile = {
      meta: profile.meta,
      threads: [],
      processes: [childProfile],
    };

    const analysis = analyzeGeckoProfile(
      rootProfile,
      20,
      '/captures/firefox/tree-expand-collapse.profile.json',
      'tree-expand-collapse',
    );
    expect(analysis.workloadScopeStatus).toBe('admitted');
    expect(analysis.workloadScopeProblems).toEqual([]);
    expect(analysis.workloadWindows).toMatchObject([{
      sampleName: 'sample-1',
      startMs: 260.1,
      endMs: 260.9,
      clockDomain: 'gecko-root-relative-ms',
      sourceProcessName: 'Content Process',
      sourceThreadName: 'GeckoMain',
      sourcePid: 101,
      sourceTid: 202,
    }]);
    expect(analysis.threads[0]?.profileOffsetMs).toBe(250);
    const scoped = analysis.threads[0]?.workloadWindows[0];
    expect(scoped).toMatchObject({
      sampleCount: 2,
      estimatedSampledMs: 2,
      topSelfFrames: [{ location: 'doWork', samples: 2, estimatedSampledMs: 2 }],
      topCallStacks: [{
        framesLeafToRoot: ['doWork', '(root)'],
        samples: 2,
        estimatedSampledMs: 2,
      }],
      // This legacy marker has no category table column; the payload itself
      // supplies "GC", which the decoder must preserve.
      gcMarkerCounts: [{ name: 'GarbageCollection', category: 'GC', phase: 'legacy-instant', count: 1 }],
    });
  });

  it('clips matched legacy GC marker intervals to the admitted workload window', () => {
    const profile = geckoProfile();
    Object.assign(profile.meta, { startTime: 100000 });
    const thread = profile.threads[0];
    if (!thread) throw new Error('test profile has no thread');
    Object.assign(thread.samples, {
      data: [[1, 10.1, 0.1], [1, 11, 0.1], [1, 12.2, 0.1], [1, 13, 0.1]],
    });

    const firstNewMarkerName = thread.stringTable.length;
    thread.stringTable.push('GCBefore', 'GCInside', 'GCAfter', 'GCOutside');
    const marker = (nameIndex: number, time: number, interval: 'start' | 'end') =>
      [nameIndex, time, { type: 'tracing', category: 'GC', interval }];
    Object.assign(thread.markers, {
      data: [
        ...thread.markers.data,
        marker(firstNewMarkerName, 9.9, 'start'),
        marker(firstNewMarkerName, 10.3, 'end'),
        marker(firstNewMarkerName + 1, 10.4, 'start'),
        marker(firstNewMarkerName + 1, 11, 'end'),
        marker(firstNewMarkerName + 1, 11.1, 'start'),
        marker(firstNewMarkerName + 1, 11.4, 'end'),
        marker(firstNewMarkerName + 2, 12, 'start'),
        marker(firstNewMarkerName + 2, 12.5, 'end'),
        marker(firstNewMarkerName + 3, 13, 'start'),
        marker(firstNewMarkerName + 3, 13.2, 'end'),
      ],
    });

    const analysis = analyzeGeckoProfile(
      profile,
      20,
      '/captures/firefox/keyboard-autorepeat.profile.json',
      'keyboard-autorepeat',
    );
    expect(analysis.workloadScopeStatus).toBe('admitted');
    const intervals = analysis.threads[0]?.workloadWindows[0]?.gcMarkerIntervals ?? [];
    const before = intervals.find(interval => interval.name === 'GCBefore');
    const inside = intervals.find(interval => interval.name === 'GCInside');
    const after = intervals.find(interval => interval.name === 'GCAfter');

    expect(before).toMatchObject({
      matchedIntervalCount: 1,
      containedIntervalCount: 0,
      boundaryClippedIntervalCount: 1,
      clippedDurationMs: { sampleCount: 1 },
    });
    expect(before?.clippedDurationMs.median).toBeCloseTo(0.2, 10);
    expect(inside).toMatchObject({
      matchedIntervalCount: 2,
      containedIntervalCount: 2,
      boundaryClippedIntervalCount: 0,
      clippedDurationMs: { sampleCount: 2 },
    });
    expect(inside?.clippedDurationMs.median).toBeCloseTo(0.3, 10);
    expect(inside?.clippedDurationMs.totalMs).toBeCloseTo(0.9, 10);
    expect(after).toMatchObject({
      matchedIntervalCount: 1,
      containedIntervalCount: 0,
      boundaryClippedIntervalCount: 1,
      clippedDurationMs: { sampleCount: 1 },
    });
    expect(after?.clippedDurationMs.median).toBeCloseTo(0.2, 10);
    expect(intervals.some(interval => interval.name === 'GCOutside')).toBe(false);
  });

  it('clips paired Firefox marker-phase intervals without treating the whole cycle as a pause', () => {
    const profile = geckoV32Profile();
    Object.assign(profile.meta, { startTime: 100000 });
    const thread = profile.threads[0];
    if (!thread) throw new Error('test profile has no thread');
    Object.assign(thread.samples, {
      data: [[1, 10.1, 0.1], [1, 11, 0.1], [1, 12.2, 0.1], [1, 13, 0.1]],
    });

    const firstNewMarkerName = thread.stringTable.length;
    thread.stringTable.push('GCSliceInside', 'GCMajorEnvelope');
    Object.assign(thread.markers, {
      data: [
        ...thread.markers.data,
        [firstNewMarkerName, 10.5, 10.9, 1, 5, { type: 'GCSliceInside' }],
        [firstNewMarkerName + 1, 9.9, 0, 2, 5, { type: 'GCMajorEnvelope' }],
        [firstNewMarkerName + 1, 0, 10.4, 3, 5, { type: 'GCMajorEnvelope' }],
      ],
    });

    const analysis = analyzeGeckoProfile(
      profile,
      20,
      '/captures/firefox/keyboard-autorepeat.profile.json',
      'keyboard-autorepeat',
    );
    const intervals = analysis.threads[0]?.workloadWindows[0]?.gcMarkerIntervals ?? [];
    const slice = intervals.find(interval => interval.name === 'GCSliceInside');
    const major = intervals.find(interval => interval.name === 'GCMajorEnvelope');

    expect(slice).toMatchObject({
      matchedIntervalCount: 1,
      containedIntervalCount: 1,
      boundaryClippedIntervalCount: 0,
      clippedDurationMs: { sampleCount: 1, totalMs: 0.4 },
    });
    expect(slice?.clippedDurationMs.median).toBeCloseTo(0.4, 10);
    expect(major).toMatchObject({
      matchedIntervalCount: 1,
      containedIntervalCount: 0,
      boundaryClippedIntervalCount: 1,
      clippedDurationMs: { sampleCount: 1, totalMs: 0.3 },
    });
    expect(major?.clippedDurationMs.median).toBeCloseTo(0.3, 10);
  });

  it('refuses Gecko workload attribution when the root profile clock origin is absent', () => {
    const profile = geckoProfile();
    const analysis = analyzeGeckoProfile(
      profile,
      20,
      '/captures/firefox/keyboard-autorepeat.profile.json',
      'keyboard-autorepeat',
    );
    expect(analysis.workloadScopeStatus).toBe('rejected');
    expect(analysis.workloadWindows).toEqual([]);
    expect(analysis.workloadScopeProblems).toContain(
      'Root Gecko profile meta.startTime is unavailable; process-local timestamps cannot be aligned.',
    );
  });

  it('renders structured capture failures without collapsing them to [object Object]', () => {
    expect(describeIssue734Failure({
      schemaVersion: 1,
      scenario: 'keyboard-autorepeat',
      kind: 'capture-setup',
      message: 'browserType.launch: Failed to launch the browser process.',
      errorName: 'Error',
      witness: null,
    })).toBe(
      'capture-setup: browserType.launch: Failed to launch the browser process.: Error',
    );
  });

  it('preserves unknown structured failure fields when no standard message exists', () => {
    expect(describeIssue734Failure({ code: 'ERR_LAUNCH', detail: 'process exited' })).toBe(
      '{"code":"ERR_LAUNCH","detail":"process exited"}',
    );
  });

  it('reconstructs sample stacks, event delay, User Timing, and GC-marker candidates', () => {
    const analysis = analyzeGeckoProfile(geckoProfile());
    const thread = analysis.threads[0];

    expect(analysis.profileVersion).toBe(5);
    expect(analysis.product).toBe('Firefox');
    expect(analysis.threadCount).toBe(1);
    expect(analysis.sampleCount).toBe(2);
    expect(thread?.threadName).toBe('GeckoMain');
    expect(thread?.sampledWindowMs).toBe(1);
    expect(thread?.eventDelayMs).toMatchObject({
      sampleCount: 2,
      median: 0.5,
      p90: 1.5,
    });
    expect(thread?.topSelfFrames[0]).toMatchObject({
      location: 'doWork',
      samples: 2,
      estimatedSampledMs: 2,
    });
    expect(thread?.topInclusiveFrames.map(frame => frame.location)).toContain('(root)');
    expect(analysis.userTimingCount).toBe(3);
    expect(thread?.userTimingEntries.find(entry => entry.entryType === 'measure')?.durationMs).toBeNull();
    const measuredPhase = analysis.measuredPhaseMs['scenario:keyboard-autorepeat:sample-1'];
    expect(measuredPhase?.sampleCount).toBe(1);
    expect(measuredPhase?.median).toBeCloseTo(2.1, 10);
    // Candidate count is matching raw marker records: one GC marker plus
    // both endpoints of the GarbageCollection interval.
    expect(analysis.gcMarkerCandidateCount).toBe(3);
    expect(thread?.gcMarkerCandidates).toEqual([
      { name: 'GarbageCollection', count: 2 },
      { name: 'GC', count: 1 },
    ]);
    const gcInterval = thread?.gcMarkerIntervals.find(
      interval => interval.name === 'GarbageCollection',
    );
    expect(gcInterval).toMatchObject({
      category: 'GC',
      matchedIntervals: 1,
      durationMs: { sampleCount: 1 },
      unmatchedStartCount: 0,
      unmatchedEndCount: 0,
    });
    expect(gcInterval?.durationMs.median).toBeCloseTo(1.4);
    expect(analysis.limitations.some(item => item.includes('not complete pause durations'))).toBe(true);
  });


  it('decodes v32 marker phases without treating unused endpoint placeholders as timestamps', () => {
    const analysis = analyzeGeckoProfile(geckoV32Profile());
    const thread = analysis.threads[0];
    expect(analysis.profileVersion).toBe(32);
    expect(analysis.userTimingCount).toBe(3);
    expect(thread?.markerNames).toContainEqual({ name: 'ReadAheadLib', count: 1 });
    const measure = thread?.userTimingEntries.find(entry => entry.entryType === 'measure');
    expect(measure).toMatchObject({
      name: 'scenario:keyboard-autorepeat:sample-1',
      startTimeMs: 10.1,
    });
    expect(measure?.durationMs).toBeCloseTo(2.1, 10);
    const measuredPhase = analysis.measuredPhaseMs['scenario:keyboard-autorepeat:sample-1'];
    expect(measuredPhase?.sampleCount).toBe(1);
    expect(measuredPhase?.median).toBeCloseTo(2.1, 10);

    const pairedInterval = thread?.gcMarkerIntervals.find(
      interval => interval.name === 'CC',
    );
    expect(pairedInterval).toMatchObject({
      category: 'GC / CC',
      matchedIntervals: 1,
      durationMs: { sampleCount: 1 },
      unmatchedStartCount: 0,
      unmatchedEndCount: 0,
    });
    expect(pairedInterval?.durationMs.median).toBeCloseTo(1.4);
    expect(thread?.gcMarkerIntervals.find(interval => interval.name === 'GCSlice')).toMatchObject({
      matchedIntervals: 1,
      durationMs: { sampleCount: 1, median: 0.25 },
    });
    expect(thread?.gcMarkerIntervals.find(interval => interval.name === 'Awake')).toBeUndefined();
  });

  it('pairs phased interval markers by name rather than category', () => {
    const profile = geckoV32Profile();
    const thread = profile.threads[0];
    const endMarker = thread?.markers.data[5];
    if (!thread || !endMarker) throw new Error('test profile has no interval-end marker');
    endMarker[4] = 1; // The end category differs; Gecko still pairs by marker name.

    const analysis = analyzeGeckoProfile(profile);
    const completed = analysis.threads[0]?.gcMarkerIntervals.find(
      interval => interval.name === 'CC' && interval.matchedIntervals === 1,
    );
    expect(completed).toMatchObject({
      category: 'Other',
      matchedIntervals: 1,
      durationMs: { sampleCount: 1 },
      unmatchedStartCount: 0,
      unmatchedEndCount: 0,
    });
    expect(completed?.durationMs.median).toBeCloseTo(1.4, 10);
  });

  it('fails closed on malformed v32 marker phases and their phase-required endpoints', () => {
    const badPhaseProfile = geckoV32Profile();
    const badPhaseThread = badPhaseProfile.threads[0];
    const badPhaseRow = badPhaseThread?.markers.data[0];
    if (!badPhaseThread || !badPhaseRow) throw new Error('test profile has no marker row');
    badPhaseRow[3] = 4;
    expect(() => analyzeGeckoProfile(
      badPhaseProfile,
      20,
      '/captures/firefox/keyboard-autorepeat.profile.json',
    )).toThrow(
      '/captures/firefox/keyboard-autorepeat.profile.json#root.threads[0] process "Content Process" thread "GeckoMain" (pid 101, tid 202) markers row 0 field "phase" (column 3) has unsupported phase value 4',
    );

    const missingEndProfile = geckoV32Profile();
    const missingEndThread = missingEndProfile.threads[0];
    const intervalRow = missingEndThread?.markers.data[1];
    if (!missingEndThread || !intervalRow) throw new Error('test profile has no interval row');
    // The profile is external JSON: use the wire-cell type for malformed-row tests.
    const untrustedIntervalRow: unknown[] = intervalRow;
    untrustedIntervalRow[2] = null;
    expect(() => analyzeGeckoProfile(missingEndProfile)).toThrow(
      'markers row 1 field "endTime" (column 2) must contain a finite non-negative timestamp',
    );
  });

  it('accepts timeDeltas when timestamps and eventDelay are omitted', () => {
    const profile = geckoProfile();
    const thread = profile.threads[0];
    if (!thread) throw new Error('test profile has no thread');
    profile.meta.interval = 10;
    Object.assign(thread.samples, {
      schema: { stack: 0, timeDeltas: 1, eventDelay: null },
      data: [[1, 0.5], [1, 1.5]],
    });

    const analysis = analyzeGeckoProfile(profile);
    expect(analysis.threads[0]).toMatchObject({
      sampleCount: 2,
      sampledWindowMs: 1.5,
      eventDelayAvailable: false,
      eventDelayMs: { sampleCount: 0, median: null, p90: null },
    });
    expect(analysis.threads[0]?.topSelfFrames[0]).toMatchObject({
      location: 'doWork',
      samples: 2,
      estimatedSampledMs: 20,
    });
  });

  it('counts recursive locations once per stack frame in inclusive samples', () => {
    const profile = geckoProfile();
    const thread = profile.threads[0];
    if (!thread) throw new Error('test profile has no thread');
    const rootFrameRow = thread.frameTable.data[0];
    if (!rootFrameRow) throw new Error('test profile has no root frame');
    rootFrameRow[0] = 1;

    const analysis = analyzeGeckoProfile(profile);
    expect(analysis.threads[0]?.topSelfFrames[0]).toMatchObject({
      location: 'doWork',
      samples: 2,
    });
    expect(analysis.threads[0]?.topInclusiveFrames[0]).toMatchObject({
      location: 'doWork',
      samples: 4,
    });
  });

  it('uses the sampled leaf frame category to expose GC/CC execution samples', () => {
    const profile = geckoProfile();
    const thread = profile.threads[0];
    if (!thread) throw new Error('test profile has no thread');
    Object.assign(profile.meta, {
      categories: [
        { name: 'JavaScript', subcategories: ['Other'] },
        { name: 'GC / CC', subcategories: ['Minor GC', 'Major GC (Mark)'] },
      ],
    });
    Object.assign(thread.frameTable, {
      schema: { location: 0, category: 1, subcategory: 2 },
      data: [
        [0, 0, 0],
        [1, 1, 1],
      ],
    });

    const analysis = analyzeGeckoProfile(profile);
    expect(analysis.threads[0]?.categorySamplesAvailable).toBe(true);
    expect(analysis.threads[0]?.categorySamples).toContainEqual({
      category: 'GC / CC',
      subcategory: 'Major GC (Mark)',
      samples: 2,
      estimatedSampledMs: 2,
    });
    expect(analysis.gcCategorySampleCount).toBe(2);
    expect(analysis.gcCategoryEstimatedSampledMs).toBe(2);
  });

  it('keeps elapsed-time estimates unavailable when the profile interval is absent', () => {
    const profile = geckoProfile();
    profile.meta.interval = Number.NaN;

    const analysis = analyzeGeckoProfile(profile);
    expect(analysis.threads[0]?.sampleWeightsAvailable).toBe(false);
    expect(analysis.threads[0]?.topSelfFrames[0]?.estimatedSampledMs).toBeNull();
  });

  it('rejects invalid marker string-table indices and timestamps', () => {
    const badNameProfile = geckoProfile();
    const badNameThread = badNameProfile.threads[0];
    const badNameRow = badNameThread?.markers.data[0];
    if (!badNameThread || !badNameRow) throw new Error('test profile has no marker row');
    badNameRow[0] = 999;
    expect(() => analyzeGeckoProfile(badNameProfile)).toThrow('absent string index 999');

    const badTimeProfile = geckoProfile();
    const badTimeThread = badTimeProfile.threads[0];
    const badTimeRow = badTimeThread?.markers.data[0];
    if (!badTimeThread || !badTimeRow) throw new Error('test profile has no marker row');
    // The decoder consumes untrusted profile rows, so this cell is not number-only.
    const untrustedBadTimeRow: unknown[] = badTimeRow;
    untrustedBadTimeRow[1] = 'not-a-timestamp';
    expect(() => analyzeGeckoProfile(badTimeProfile)).toThrow(
      'markers row 0 field "time" (column 1) must contain a finite non-negative timestamp',
    );
  });

  it('normalizes omitted trailing sample cells to null without inventing event delay', () => {
    const profile = geckoProfile();
    const firstThread = profile.threads[0];
    const firstSample = firstThread?.samples.data[0];
    if (!firstThread || !firstSample) throw new Error('test profile has no first sample');
    firstSample.pop();

    const analysis = analyzeGeckoProfile(profile);
    expect(analysis.sampleCount).toBe(2);
    expect(analysis.threads[0]).toMatchObject({
      eventDelayAvailable: true,
      eventDelayMs: {
        sampleCount: 1,
        min: 1.5,
        median: 1.5,
        p90: 1.5,
        max: 1.5,
      },
    });
  });

  it('still rejects a sample whose required timestamp cell is absent', () => {
    const profile = geckoProfile();
    const firstThread = profile.threads[0];
    const firstSample = firstThread?.samples.data[0];
    if (!firstThread || !firstSample) throw new Error('test profile has no first sample');
    firstSample.length = 1;

    expect(() => analyzeGeckoProfile(profile)).toThrow(
      'Gecko sample 0 has an invalid timestamp.',
    );
  });

  it('refuses a sample that references an absent stack entry', () => {
    const profile = geckoProfile();
    const thread = profile.threads[0];
    const sampleRow = thread?.samples.data[0];
    if (!thread || !sampleRow) throw new Error('test profile has no first sample');
    sampleRow[0] = 999;
    expect(() => analyzeGeckoProfile(profile)).toThrow('absent stack index 999');
  });

  it('refuses a cyclic stack-prefix relation rather than looping forever', () => {
    const profile = geckoProfile();
    const thread = profile.threads[0];
    const firstStackRow = thread?.stackTable.data[0];
    if (!thread || !firstStackRow) throw new Error('test profile has no first stack');
    firstStackRow[1] = 0;
    expect(() => analyzeGeckoProfile(profile)).toThrow('prefix cycle');
  });
});

describe('Issue #734 Chromium trace analysis', () => {
  it('extracts summary, sample spans, frame latency, LongTasks, Vue counts, and V8 profile samples', () => {
    const summary = keyboardSummary();
    const trace = [
      {
        name: 'scenario:keyboard-autorepeat:start',
        cat: 'blink.user_timing',
        ph: 'I',
        ts: 1,
      },
      {
        name: 'scenario:keyboard-autorepeat:keyboard-summary',
        cat: 'blink.user_timing',
        ph: 'I',
        args: { data: { detail: summary } },
      },
      {
        name: 'scenario:keyboard-autorepeat:sample-1',
        cat: 'blink.user_timing',
        ph: 'b',
        ts: 100,
        pid: 1,
        tid: 2,
      },
      {
        name: 'scenario:keyboard-autorepeat:sample-1',
        cat: 'blink.user_timing',
        ph: 'e',
        ts: 150100,
        pid: 1,
        tid: 2,
      },
      {
        name: 'PipelineReporter',
        cat: 'disabled-by-default-devtools.timeline.frame',
        ph: 'b',
        ts: 200,
        pid: 1,
        tid: 2,
        id: 'frame-1',
      },
      {
        name: 'PipelineReporter',
        cat: 'disabled-by-default-devtools.timeline.frame',
        ph: 'e',
        ts: 50200,
        pid: 1,
        tid: 2,
        id: 'frame-1',
      },
      {
        name: 'LongTask',
        cat: 'blink',
        ph: 'I',
        ts: 1000,
        args: { data: { duration: 0.06 } },
      },
      { name: 'vue-render-1', cat: 'blink.user_timing', ph: 'I', ts: 2000 },
      { name: 'vue-patch-1', cat: 'blink.user_timing', ph: 'I', ts: 3000 },
      {
        name: 'scenario:keyboard-autorepeat:end',
        cat: 'blink.user_timing',
        ph: 'I',
        ts: 200000,
      },
      {
        name: 'UpdateCounters',
        cat: 'devtools.timeline',
        ph: 'I',
        ts: 40000,
        pid: 1,
        args: { data: { jsHeapSizeUsed: 1024, nodes: 25, jsEventListeners: 8, documents: 1 } },
      },
      {
        name: 'UpdateCounters',
        cat: 'devtools.timeline',
        ph: 'I',
        ts: 41000,
        pid: 2,
        args: { data: { jsHeapSizeUsed: 512, nodes: 10, jsEventListeners: 3, documents: 1 } },
      },
      {
        name: 'MajorGC',
        cat: 'devtools.timeline,v8',
        ph: 'X',
        ts: 60000,
        dur: 2000,
        pid: 1,
        tid: 2,
        args: { usedHeapSizeBefore: 2048, usedHeapSizeAfter: 1024, type: 'test GC' },
      },
      {
        name: 'V8.GC_SCAVENGER',
        cat: 'disabled-by-default-v8.gc',
        ph: 'X',
        ts: 61000,
        dur: 500,
        pid: 1,
        tid: 2,
      },
      { name: 'scenario:keyboard-autorepeat:sample-1:start', cat: 'blink.user_timing', ph: 'I', ts: 100 },
      { name: 'scenario:keyboard-autorepeat:sample-1:end', cat: 'blink.user_timing', ph: 'I', ts: 150100 },
      {
        name: 'Profile',
        cat: 'disabled-by-default-v8.cpu_profiler',
        ph: 'P',
        pid: 1,
        tid: 2,
        ts: 0,
        id: 'cpu-1',
        args: { data: { startTime: 12345 } },
      },
      {
        name: 'ProfileChunk',
        cat: 'disabled-by-default-v8.cpu_profiler',
        ph: 'P',
        pid: 1,
        tid: 99,
        ts: 4000,
        id: 'cpu-1',
        args: {
          data: {
            cpuProfile: {
              nodes: [
                { id: 1, callFrame: { functionName: 'root', url: 'app.js' } },
                { id: 2, callFrame: { functionName: 'navigateNext', url: 'navigator.ts' }, parent: 1 },
              ],
              samples: [2, 2, 1],
            },
            timeDeltas: [1000, 1000, 1000],
          },
        },
      },
    ];

    const analysis = analyzeChromiumTrace(trace, 'keyboard-autorepeat');
    expect(analysis.summary).toEqual(summary);
    expect(analysis.scenarioWindowAvailable).toBe(true);
    expect(analysis.measuredPhaseMs['sample-1']).toMatchObject({
      sampleCount: 1,
      median: 150,
    });
    expect(analysis.frames).toMatchObject({ sampleCount: 1, median: 50 });
    expect(analysis.overBudgetFrames60Hz).toBe(1);
    expect(analysis.overBudgetFrames2x).toBe(1);
    expect(analysis.longTaskCount).toBe(1);
    expect(analysis.longTaskTotalMs).toBe(60);
    expect(analysis.vueRenderCount).toBe(1);
    expect(analysis.vuePatchCount).toBe(1);
    expect(analysis.memoryCountersAvailable).toBe(true);
    expect(analysis.memoryCounters.sampleCount).toBe(2);
    expect(analysis.memoryCounters.processes).toHaveLength(2);
    expect(analysis.memoryCounters.processes.find(process => process.pid === 1)?.jsHeapUsedBytes.median).toBe(1024);
    expect(analysis.memoryCounters.processes.find(process => process.pid === 2)?.jsHeapUsedBytes.median).toBe(512);
    expect(analysis.gcCollectorEventsObserved).toBe(true);
    expect(analysis.gcCollectorEvents).toContainEqual(expect.objectContaining({
      pid: 1,
      name: 'MajorGC',
      eventCount: 1,
      durationMs: expect.objectContaining({ sampleCount: 1, median: 2, totalMs: 2 }),
      usedHeapSizeBeforeBytes: expect.objectContaining({ median: 2048 }),
      usedHeapSizeAfterBytes: expect.objectContaining({ median: 1024 }),
    }));
    expect(analysis.gcWorkloadWindows).toHaveLength(1);
    expect(analysis.gcWorkloadWindows[0]?.collectorEvents).toContainEqual(expect.objectContaining({
      pid: 1,
      name: 'MajorGC',
      eventCount: 1,
      durationMs: expect.objectContaining({ sampleCount: 1, median: 2, totalMs: 2 }),
    }));
    expect(analysis.gcPhaseEventsObserved).toBe(true);
    expect(analysis.gcPhaseEvents).toContainEqual(expect.objectContaining({
      pid: 1,
      name: 'V8.GC_SCAVENGER',
      eventCount: 1,
      durationMs: expect.objectContaining({ median: 0.5 }),
    }));
    expect(analysis.workloadWindowStatus).toBe('admitted');
    expect(analysis.v8WorkloadScopeStatus).toBe('admitted');
    expect(analysis.v8CpuProfiles).toHaveLength(1);
    expect(analysis.v8CpuProfiles[0]).toMatchObject({
      pid: 1,
      tid: 2,
      profileId: 'cpu-1',
      profileStartTraceTimeUs: 0,
      sampleCount: 3,
      workloadScopeStatus: 'admitted',
    });
    expect(analysis.v8CpuProfiles[0]?.topFunctions[0]).toMatchObject({
      functionName: 'navigateNext',
      sampleCount: 2,
      estimatedSelfMs: null,
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]).toMatchObject({
      window: { sampleName: 'sample-1', startUs: 100, endUs: 150100 },
      sampleCount: 3,
      workloadWindowDurationMs: 150,
      sampleWeightMs: 50,
      samplingMethod: 'equal-sample-share',
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]?.topFunctions[0]).toMatchObject({
      functionName: 'navigateNext',
      sampleCount: 2,
      // Two of the three workload-window stack samples belong to navigateNext.
      // Its estimate is therefore 2/3 of the measured 150 ms workload interval.
      estimatedSelfMs: 100,
    });
  });
  it('attributes signed V8 sample-time sequences by stack-sample share within the measured window', () => {
    const trace = [
      { name: 'scenario:tree-expand-collapse:sample-1:start', cat: 'blink.user_timing', ph: 'I', ts: 100 },
      { name: 'scenario:tree-expand-collapse:sample-1:end', cat: 'blink.user_timing', ph: 'I', ts: 30100 },
      {
        name: 'Profile',
        ph: 'P',
        pid: 70,
        tid: 71,
        id: 'signed-tree-cpu',
        ts: 0,
        args: { data: { startTime: 500 } },
      },
      {
        name: 'ProfileChunk',
        ph: 'P',
        pid: 70,
        tid: 99,
        id: 'signed-tree-cpu',
        ts: 25000,
        args: {
          data: {
            cpuProfile: {
              nodes: [
                { id: 1, callFrame: { functionName: '(root)', url: 'app.js', scriptId: 'root-script', lineNumber: 0, columnNumber: 0 } },
                { id: 2, callFrame: { functionName: 'treeExpand', url: 'tree.ts', scriptId: 'tree-script', lineNumber: 12, columnNumber: 4 }, parent: 1 },
              ],
              samples: [2, 2, 1],
            },
            // The second sample time moves backwards by 1 ms. It remains a
            // valid signed timestamp difference and must not be clamped away.
            timeDeltas: [10000, -1000, 10000],
          },
        },
      },
    ];

    const analysis = analyzeChromiumTrace(trace, 'tree-expand-collapse');
    expect(analysis.v8WorkloadScopeStatus).toBe('admitted');
    expect(analysis.v8CpuProfiles[0]).toMatchObject({
      sampleCount: 3,
      negativeTimeDeltaCount: 1,
      sampleTimestampRegressionCount: 1,
      workloadScopeStatus: 'admitted',
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]).toMatchObject({
      window: { sampleName: 'sample-1', startUs: 100, endUs: 30100 },
      sampleCount: 3,
      workloadWindowDurationMs: 30,
      sampleWeightMs: 10,
      samplingMethod: 'equal-sample-share',
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]?.topFunctions[0]).toMatchObject({
      functionName: 'treeExpand',
      sampleCount: 2,
      estimatedSelfMs: 20,
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]?.topCallStacks[0]).toMatchObject({
      framesLeafToRoot: [
        {
          functionName: 'treeExpand',
          url: 'tree.ts',
          scriptId: 'tree-script',
          lineNumberZeroBased: 12,
          columnNumberZeroBased: 4,
        },
        {
          functionName: '(root)',
          url: 'app.js',
          scriptId: 'root-script',
          lineNumberZeroBased: 0,
          columnNumberZeroBased: 0,
        },
      ],
      sampleCount: 2,
      estimatedSampledMs: 20,
    });
  });

  it('accumulates V8 node updates separately from streamed sample-only chunks', () => {
    const trace = [
      { name: 'scenario:tree-expand-collapse:sample-1:start', cat: 'blink.user_timing', ph: 'I', ts: 100 },
      { name: 'scenario:tree-expand-collapse:sample-1:end', cat: 'blink.user_timing', ph: 'I', ts: 30100 },
      { name: 'Profile', ph: 'P', pid: 70, tid: 71, id: 'partial-tree-cpu', ts: 0 },
      {
        name: 'ProfileChunk',
        ph: 'P',
        pid: 70,
        tid: 99,
        id: 'partial-tree-cpu',
        ts: 1000,
        args: {
          data: {
            cpuProfile: {
              nodes: [
                { id: 1, callFrame: { functionName: '(root)', url: 'app.js' } },
                { id: 2, callFrame: { functionName: 'treeExpand', url: 'tree.ts' }, parent: 1 },
              ],
            },
          },
        },
      },
      {
        name: 'ProfileChunk',
        ph: 'P',
        pid: 70,
        tid: 99,
        id: 'partial-tree-cpu',
        ts: 25000,
        args: {
          data: {
            cpuProfile: { samples: [2, 2, 1] },
            timeDeltas: [10000, -1000, 10000],
          },
        },
      },
    ];

    const analysis = analyzeChromiumTrace(trace, 'tree-expand-collapse');
    expect(analysis.v8WorkloadScopeStatus).toBe('admitted');
    expect(analysis.v8CpuProfiles[0]).toMatchObject({
      sampleCount: 3,
      negativeTimeDeltaCount: 1,
      sampleTimestampRegressionCount: 1,
      workloadScopeStatus: 'admitted',
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]).toMatchObject({
      sampleCount: 3,
      sampleWeightMs: 10,
      samplingMethod: 'equal-sample-share',
    });
    expect(analysis.v8CpuProfiles[0]?.workloadWindows[0]?.topFunctions[0]).toMatchObject({
      functionName: 'treeExpand',
      sampleCount: 2,
      estimatedSelfMs: 20,
      estimatedInclusiveMs: 20,
    });
  });

  it('rejects empty V8 profile chunks instead of treating empty arrays as node updates', () => {
    const trace = [
      { name: 'scenario:tree-expand-collapse:sample-1:start', cat: 'blink.user_timing', ph: 'I', ts: 100 },
      { name: 'scenario:tree-expand-collapse:sample-1:end', cat: 'blink.user_timing', ph: 'I', ts: 2100 },
      { name: 'Profile', ph: 'P', pid: 7, tid: 8, id: 'empty-tree-cpu', ts: 0 },
      {
        name: 'ProfileChunk',
        ph: 'P',
        pid: 7,
        tid: 99,
        id: 'empty-tree-cpu',
        ts: 3000,
        args: { data: { cpuProfile: { nodes: [], samples: [] }, timeDeltas: [] } },
      },
    ];
    const analysis = analyzeChromiumTrace(trace, 'tree-expand-collapse');

    expect(analysis.v8WorkloadScopeStatus).toBe('rejected');
    expect(analysis.v8CpuProfiles[0]?.workloadScopeStatus).toBe('rejected');
    expect(analysis.v8CpuProfiles[0]?.workloadScopeProblems).toContain(
      'ProfileChunk has no args.data.cpuProfile payload.',
    );
  });

  it('rejects a V8 sample tree whose PartialNode parent is absent', () => {
    const trace = [
      { name: 'scenario:tree-expand-collapse:sample-1:start', cat: 'blink.user_timing', ph: 'I', ts: 100 },
      { name: 'scenario:tree-expand-collapse:sample-1:end', cat: 'blink.user_timing', ph: 'I', ts: 2100 },
      { name: 'Profile', ph: 'P', pid: 7, tid: 8, id: 'broken-parent-tree', ts: 0 },
      {
        name: 'ProfileChunk',
        ph: 'P',
        pid: 7,
        tid: 99,
        id: 'broken-parent-tree',
        ts: 3000,
        args: {
          data: {
            cpuProfile: {
              nodes: [
                { id: 1, callFrame: { functionName: '(root)', url: '' } },
                { id: 2, callFrame: { functionName: 'treeExpand', url: 'tree.ts' }, parent: 99 },
              ],
              samples: [2],
            },
            timeDeltas: [1000],
          },
        },
      },
    ];
    const analysis = analyzeChromiumTrace(trace, 'tree-expand-collapse');

    expect(analysis.v8WorkloadScopeStatus).toBe('rejected');
    expect(analysis.v8CpuProfiles[0]?.workloadScopeProblems).toContain(
      'V8 profile node 2 references absent parent node 99.',
    );
    expect(analysis.v8CpuProfiles[0]?.workloadWindows).toEqual([]);
  });

  it('refuses workload CPU attribution when a streamed chunk has no external timeDeltas', () => {
    const trace = [
      { name: 'scenario:tree-expand-collapse:sample-1:start', cat: 'blink.user_timing', ph: 'I', ts: 100 },
      { name: 'scenario:tree-expand-collapse:sample-1:end', cat: 'blink.user_timing', ph: 'I', ts: 2100 },
      { name: 'Profile', ph: 'P', pid: 7, tid: 8, id: 'tree-cpu', ts: 0 },
      {
        name: 'ProfileChunk',
        ph: 'P',
        pid: 7,
        tid: 99,
        id: 'tree-cpu',
        ts: 3000,
        args: { data: { cpuProfile: { nodes: [], samples: [1] } } },
      },
    ];
    const analysis = analyzeChromiumTrace(trace, 'tree-expand-collapse');
    expect(analysis.workloadWindowStatus).toBe('admitted');
    expect(analysis.v8WorkloadScopeStatus).toBe('rejected');
    expect(analysis.v8CpuProfiles[0]?.workloadScopeStatus).toBe('rejected');
    expect(analysis.v8CpuProfiles[0]?.workloadScopeProblems).toContain(
      'ProfileChunk is missing args.data.timeDeltas.',
    );
    expect(analysis.v8CpuProfiles[0]?.workloadWindows).toEqual([]);
  });
});

describe('Issue #734 workload comparability', () => {
  it('binds browser mode and X11 window context from the sidecar before decoding the scenario summary', () => {
    const rawSummary = treeSummary() as Record<string, unknown>;
    delete rawSummary.browserMode;
    const x11Display = {
      backend: 'x11',
      display: ':0',
      probe: 'xrandr --query',
      screenWidth: 3840,
      screenHeight: 1080,
      connectedOutputs: [{ name: 'eDP-1', geometry: '1920x1080+0+0' }],
    };
    const pagePresentation = {
      visibilityState: 'visible',
      outerWidth: 1296,
      outerHeight: 759,
      screenWidth: 1920,
      screenHeight: 1080,
    };
    const bound = bindScenarioSummaryToCapture(rawSummary, {
      browserMode: 'headed',
      x11Display,
      pagePresentation,
    });
    expect(bound).toMatchObject({
      browserMode: 'headed',
      x11Display,
      pagePresentation,
      scenario: 'tree-expand-collapse',
    });
    expect(decodeTreeExpansionEvidence(bound).kind).toBe('admitted');
  });

  it('requires both an admitted isolation sidecar and an admitted SPA summary', () => {
    const summary = treeSummary();
    expect(isAdmittedSpaCapture({
      sidecarStatus: 'admitted',
      scenarioEvidenceStatus: 'admitted',
      scenarioSummary: summary,
    })).toBe(true);
    expect(isAdmittedSpaCapture({
      sidecarStatus: 'rejected',
      scenarioEvidenceStatus: 'admitted',
      scenarioSummary: summary,
    })).toBe(false);
    expect(isAdmittedSpaCapture({
      sidecarStatus: 'admitted',
      scenarioEvidenceStatus: 'rejected',
      scenarioSummary: summary,
    })).toBe(false);
    expect(isAdmittedSpaCapture({
      sidecarStatus: 'admitted',
      scenarioEvidenceStatus: 'admitted',
      scenarioSummary: null,
    })).toBe(false);
  });

  it('requires both browser families and identical keyboard command/path witnesses', () => {
    const summary = keyboardSummary();
    const sameBrowserOnly = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary },
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary },
    ], 'keyboard-autorepeat');
    expect(sameBrowserOnly.comparable).toBe(false);
    expect(sameBrowserOnly.reasons.some(reason => reason.includes('Both Chromium and Firefox'))).toBe(true);

    const crossBrowser = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: structuredClone(summary) },
    ], 'keyboard-autorepeat');
    expect(crossBrowser.comparable).toBe(true);

    const referenceSample = keyboardSummary().measured[0];
    if (!referenceSample) throw new Error('test keyboard summary has no measured sample');
    const mismatched = keyboardSummary({
      measured: Array.from({ length: 5 }, () => ({
        ...referenceSample,
        resultingCursorPathIndices: [0, 1, 2],
      })),
    });
    const mismatch = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: mismatched },
    ], 'keyboard-autorepeat');
    expect(mismatch.comparable).toBe(false);
  });

  it('rejects unknown, attached, or mismatched browser presentation modes', () => {
    const keyboard = keyboardSummary();
    const unknownMode = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: keyboard },
      {
        browser: 'firefox',
        scenario: 'keyboard-autorepeat',
        summary: { ...structuredClone(keyboard), browserMode: 'attached-cdp' },
      },
    ], 'keyboard-autorepeat');
    expect(unknownMode.comparable).toBe(false);
    expect(unknownMode.reasons.some(reason => reason.includes('verified headed/headless'))).toBe(true);

    const mismatchedMode = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: keyboard },
      {
        browser: 'firefox',
        scenario: 'keyboard-autorepeat',
        summary: { ...structuredClone(keyboard), browserMode: 'headed' },
      },
    ], 'keyboard-autorepeat');
    expect(mismatchedMode.comparable).toBe(false);
    expect(mismatchedMode.reasons.some(reason => reason.includes('presentation modes differ'))).toBe(true);

    const missingMode = { ...structuredClone(keyboard) } as Record<string, unknown>;
    delete missingMode.browserMode;
    const missingModeComparison = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: missingMode },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: keyboard },
    ], 'keyboard-autorepeat');
    expect(missingModeComparison.comparable).toBe(false);
  });

  it('separates browser Screen API observations from headed tree workload identity', () => {
    const display = {
      backend: 'x11',
      display: ':0.0',
      probe: 'xrandr --query',
      screenWidth: 1280,
      screenHeight: 800,
      connectedOutputs: [{ name: 'Virtual-1', geometry: '1280x800+0+0' }],
    };
    const chromium = treeSummary({
      browserMode: 'headed',
      x11Display: structuredClone(display),
      pagePresentation: {
        visibilityState: 'visible',
        outerWidth: 1288,
        outerHeight: 805,
        screenWidth: 1280,
        screenHeight: 720,
      },
    });
    const firefox = treeSummary({
      browserMode: 'headed',
      x11Display: structuredClone(display),
      pagePresentation: {
        visibilityState: 'visible',
        outerWidth: 1282,
        outerHeight: 831,
        screenWidth: 1280,
        screenHeight: 800,
      },
    });

    const comparison = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'tree-expand-collapse', summary: chromium },
      { browser: 'firefox', scenario: 'tree-expand-collapse', summary: firefox },
    ], 'tree-expand-collapse');

    expect(comparison.comparable).toBe(true);
    expect(comparison.differences).toEqual([]);
    expect(comparison.referenceWorkload?.environment).toMatchObject({
      hostDisplay: {
        kind: 'x11-host-display',
        display: ':0.0',
        framebuffer: { width: 1280, height: 800 },
        connectedOutputs: [{ name: 'Virtual-1', geometry: '1280x800+0+0' }],
      },
      viewport: { width: 1280, height: 720 },
    });
    expect(comparison.referenceWorkload?.environment).not.toHaveProperty('browserScreen');

    const differentHostFramebuffer = treeSummary({
      browserMode: 'headed',
      x11Display: { ...structuredClone(display), screenHeight: 801 },
      pagePresentation: {
        visibilityState: 'visible',
        outerWidth: 1282,
        outerHeight: 831,
        screenWidth: 1280,
        screenHeight: 800,
      },
    });
    expect(compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'tree-expand-collapse', summary: chromium },
      { browser: 'firefox', scenario: 'tree-expand-collapse', summary: differentHostFramebuffer },
    ], 'tree-expand-collapse').comparable).toBe(false);

    const differentViewport = treeSummary({
      browserMode: 'headed',
      x11Display: structuredClone(display),
      pagePresentation: {
        visibilityState: 'visible',
        outerWidth: 1282,
        outerHeight: 831,
        screenWidth: 1280,
        screenHeight: 800,
      },
      environment: {
        ...browserEnvironment(),
        viewport: { width: 1280, height: 721 },
      },
    });
    expect(compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'tree-expand-collapse', summary: chromium },
      { browser: 'firefox', scenario: 'tree-expand-collapse', summary: differentViewport },
    ], 'tree-expand-collapse').comparable).toBe(false);
  });

  it('requires matching X11 display and visible-window evidence for headed workloads', () => {
    const display = {
      backend: 'x11',
      display: ':0',
      probe: 'xrandr --query',
      screenWidth: 3840,
      screenHeight: 1080,
      connectedOutputs: [{ name: 'eDP-1', geometry: '1920x1080+0+0' }],
    };
    const presentation = {
      visibilityState: 'visible',
      outerWidth: 1296,
      outerHeight: 759,
      screenWidth: 1920,
      screenHeight: 1080,
    };
    const chromium = keyboardSummary({
      browserMode: 'headed',
      x11Display: display,
      pagePresentation: presentation,
    });
    const firefox = keyboardSummary({
      browserMode: 'headed',
      x11Display: structuredClone(display),
      pagePresentation: structuredClone(presentation),
    });
    expect(compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: chromium },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: firefox },
    ], 'keyboard-autorepeat').comparable).toBe(true);

    const otherDisplay = keyboardSummary({
      browserMode: 'headed',
      x11Display: {
        ...structuredClone(display),
        connectedOutputs: [{ name: 'HDMI-1', geometry: '1920x1080+0+0' }],
      },
      pagePresentation: presentation,
    });
    expect(compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: chromium },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: otherDisplay },
    ], 'keyboard-autorepeat').comparable).toBe(false);

    const otherDisplayServer = keyboardSummary({
      browserMode: 'headed',
      x11Display: { ...structuredClone(display), display: ':1' },
      pagePresentation: presentation,
    });
    expect(compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: chromium },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: otherDisplayServer },
    ], 'keyboard-autorepeat').comparable).toBe(false);

    const withoutDisplay = keyboardSummary({ browserMode: 'headed' });
    expect(compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary: withoutDisplay },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: firefox },
    ], 'keyboard-autorepeat').comparable).toBe(false);
  });

  it('requires complete matching tree fork and collapsed/expanded witnesses', () => {
    const summary = treeSummary();
    const comparison = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'tree-expand-collapse', summary },
      { browser: 'firefox', scenario: 'tree-expand-collapse', summary: structuredClone(summary) },
    ], 'tree-expand-collapse');
    expect(comparison.comparable).toBe(true);

    const wrongLayout = treeSummary({
      expandedWitness: {
        visibleNodeCount: 25,
        visibleEdgeCount: 24,
        layoutChecksum: 'different-layout',
      },
    });
    const mismatch = compareWorkloadSummaries([
      {
        browser: 'chromium',
        scenario: 'tree-expand-collapse',
        capture: 'chromium-tree.json',
        summary,
      },
      {
        browser: 'firefox',
        scenario: 'tree-expand-collapse',
        capture: 'firefox-tree.profile.json',
        summary: wrongLayout,
      },
    ], 'tree-expand-collapse');
    expect(mismatch.comparable).toBe(false);
    expect(mismatch.differences).toContainEqual({
      browser: 'firefox',
      capture: 'firefox-tree.profile.json',
      referenceCapture: 'chromium-tree.json',
      path: 'expandedWitness.layoutChecksum',
      reference: { kind: 'present', value: 'expanded-layout' },
      observed: { kind: 'present', value: 'different-layout' },
    });
    expect(mismatch.reasons.join(' ')).toContain('expandedWitness.layoutChecksum');
    expect(mismatch.reasons.join(' ')).toContain('firefox-tree.profile.json');
  });

  it('admits a valid timed-autorepeat input path without requiring equal processed work', () => {
    const template = keyboardSummary().measured[0];
    if (!template) throw new Error('test keyboard summary has no sample');
    const stepsPerSample = [3, 2, 4, 1, 3];
    const summary = keyboardSummary({
      navigationWorkloadEquivalent: false,
      measured: stepsPerSample.map(steps => ({
        ...template,
        navigationHandlerInvocationCount: steps,
        cursorTransitionCount: steps,
        actualNavigationSteps: steps,
        finalCursorIndex: steps,
        coalescedKeydownCount: 5 - steps,
        coalescingRatio: (5 - steps) / 5,
        navigationEventIndices: Array.from({ length: steps }, (_unused, index) =>
          Math.floor(index * 4 / Math.max(1, steps - 1)),
        ),
        processedCursorIndices: Array.from({ length: steps }, (_unused, index) => index + 1),
        resultingCursorPathIndices: Array.from({ length: steps + 1 }, (_unused, index) => index),
      })),
    });

    const decoded = decodeTimedAutorepeatEvidence(summary);
    expect(decoded.kind).toBe('admitted');
    if (decoded.kind !== 'admitted') throw new Error(decoded.reasons.join('; '));
    expect(decoded.evidence.kind).toBe('synthetic-timed-autorepeat');
    expect(decoded.evidence.withinBrowserSamplesEquivalent).toBe(false);
    expect(decoded.evidence.actualNavigationSteps).toMatchObject({
      sampleCount: 5,
      median: 3,
      p90: 4,
    });

    const comparison = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary: structuredClone(summary) },
    ], 'keyboard-autorepeat');
    expect(comparison.comparable).toBe(false);
  });

  it('decodes legacy timed-autorepeat summaries from the recorded repeat count', () => {
    const summary = keyboardSummary();
    const legacySummary = { ...summary, requestedKeydownsPerSample: undefined };

    const decoded = decodeTimedAutorepeatEvidence(legacySummary);
    expect(decoded.kind).toBe('admitted');
    if (decoded.kind !== 'admitted') throw new Error(decoded.reasons.join('; '));
    expect(decoded.evidence.requestedKeydownsPerSample).toBe(summary.repeatsPerSample + 1);
  });

  it('rejects timed-autorepeat evidence when event indices contradict delivery counts', () => {
    const summary = keyboardSummary();
    summary.measured[0]!.navigationEventIndices = [5, 6, 7];
    const decoded = decodeTimedAutorepeatEvidence(summary);
    expect(decoded.kind).toBe('rejected');
  });

  it('decodes an individual tree summary independently of cross-browser comparison', () => {
    expect(decodeTreeExpansionEvidence(treeSummary()).kind).toBe('admitted');
    expect(decodeTreeExpansionEvidence(treeSummary({
      expandedWitness: { visibleNodeCount: 20, visibleEdgeCount: 19, layoutChecksum: '' },
    })).kind).toBe('rejected');
  });

  it('reports the exact missing tree evidence field instead of a generic rejection', () => {
    const decoded = decodeTreeExpansionEvidence(treeSummary({
      screen: { orientation: 'vertical' },
    }));
    expect(decoded.kind).toBe('rejected');
    if (decoded.kind !== 'rejected') throw new Error('incomplete tree evidence was unexpectedly admitted');
    expect(decoded.reasons).toContain('summary.screen.cellSizePx must be finite and positive');
  });

  it('reports malformed engine and DOM witness members by field path', () => {
    const decoded = decodeTreeExpansionEvidence(treeSummary({
      collapsedWitness: { visibleNodeCount: 20, layoutChecksum: 'collapsed-layout' },
      forkChildCount: 4,
      variationChildCount: 1,
    }));
    expect(decoded.kind).toBe('rejected');
    if (decoded.kind !== 'rejected') throw new Error('incomplete tree evidence was unexpectedly admitted');
    expect(decoded.reasons).toContain(
      'summary.collapsedWitness.visibleEdgeCount must be a non-negative safe integer',
    );
    expect(decoded.reasons).toContain(
      'summary.variationChildCount must equal summary.forkChildCount - 1',
    );
  });

  it('admits a fixed-cursor tree presentation witness independently of keyboard path equivalence', () => {
    const summary = treePresentationSummary({
      navigationWorkloadEquivalent: false,
    });
    const decoded = decodeTreePresentationMilestoneEvidence(summary);
    expect(decoded.kind).toBe('admitted');
    if (decoded.kind !== 'admitted') throw new Error(decoded.reasons.join('; '));
    expect(decoded.evidence.elapsedMs).toBe(22.1);
    expect(decoded.evidence.viewportWitness.visibleMainlineLineCount).toBe(5);
    expect(decoded.evidence.viewportWitness.targetCursorCenterVisible).toBe(true);
    expect(decoded.evidence.viewportWitness.partiallyVisibleMainlinePathIndices).toEqual([12]);
  });

  it('rejects a missing fixed-cursor presentation milestone without rejecting other keyboard evidence', () => {
    const summary = keyboardSummary();
    expect(decodeTimedAutorepeatEvidence(summary).kind).toBe('admitted');
    expect(decodeTreePresentationMilestoneEvidence(summary)).toEqual({
      kind: 'rejected',
      reasons: ['fixed-cursor tree presentation milestone is missing'],
    });
  });

  it('rejects inconsistent visible counts and target cursor witnesses', () => {
    const summary = treePresentationSummary();
    const milestone = summary.presentationMilestone as Record<string, unknown>;
    const witness = milestone.viewportWitness as Record<string, unknown>;
    const decoded = decodeTreePresentationMilestoneEvidence({
      ...summary,
      presentationMilestone: {
        ...milestone,
        viewportWitness: {
          ...witness,
          visibleMainlineLineCount: 4,
          cursorPathIndex: 8,
          targetCursorCenterVisible: false,
        },
      },
    });
    expect(decoded.kind).toBe('rejected');
    if (decoded.kind !== 'rejected') throw new Error('inconsistent presentation evidence was admitted');
    expect(decoded.reasons).toContain(
      'presentation milestone tree layout or cursor witness is incomplete',
    );
    expect(decoded.reasons).toContain(
      'visible mainline line count disagrees with visible path indices',
    );
    expect(decoded.reasons).toContain(
      'target cursor visibility disagrees with the visible mainline path indices',
    );
  });

  it('rejects partial/full intersection sets that do not partition visible geometry', () => {
    const summary = treePresentationSummary();
    const milestone = summary.presentationMilestone as Record<string, unknown>;
    const witness = milestone.viewportWitness as Record<string, unknown>;
    const decoded = decodeTreePresentationMilestoneEvidence({
      ...summary,
      presentationMilestone: {
        ...milestone,
        viewportWitness: {
          ...witness,
          partiallyVisibleMainlinePathIndices: [11, 12],
        },
      },
    });
    expect(decoded.kind).toBe('rejected');
    if (decoded.kind !== 'rejected') throw new Error('overlapping visibility sets were admitted');
    expect(decoded.reasons).toContain(
      'partial and fully-visible mainline nodes do not partition intersecting nodes',
    );
  });

  it('refuses a keyboard summary that says its repetitions are not equivalent', () => {
    const summary = keyboardSummary({ navigationWorkloadEquivalent: false });
    const comparison = compareWorkloadSummaries([
      { browser: 'chromium', scenario: 'keyboard-autorepeat', summary },
      { browser: 'firefox', scenario: 'keyboard-autorepeat', summary },
    ], 'keyboard-autorepeat');
    expect(comparison.comparable).toBe(false);
  });
});
