/**
 * src/composables/chrome/useLytLayoutExecution.ts
 *
 * Owns the effect boundary between a validated App LYT intent and the
 * existing DOM measurement subsystem. Calculated layout remains in readonly
 * computed projections; the applied screen-class witness advances only
 * after Vue has patched the replacement tree and measurement reattachment
 * has completed successfully.
 *
 * The executor does not create observers or write drag preferences.
 * useResizablePanel retains those resources and writes.
 *
 * Domain band (ADR-0003): App chrome / LYT execution (B2).
 * License: Public Domain (The Unlicense)
 */

import type { AppLytProgramIntent } from './lyt-app-program-intent';
import type { SovereignOverrideDiagnostic } from '../../state/feasible-layout';

export type LytLayoutScreenClassId = AppLytProgramIntent['rootSplit']['kind'];

export type LytLayoutWarningDetails = Pick<
  SovereignOverrideDiagnostic,
  'remediation' | 'nextAction'
>;

export interface LytLayoutScheduledWork {
  /** Prevents a not-yet-run continuation from crossing its owner's lifetime. */
  cancel(): void;
}

export interface LytLayoutExecutionCollaborators {
  /** The only store mutation owned here: publish a user-facing layout warning. */
  readonly storeMutation: {
    publishWarning(message: string, details: LytLayoutWarningDetails): void;
  };
  /** Reuses useResizablePanel's observer owner and synchronous live measurements. */
  readonly measurement: {
    reattachObservers(): void;
  };
  /** Must run the callback after the current Vue DOM patch, never inline. */
  readonly scheduling: {
    afterDomPatch(callback: () => void): LytLayoutScheduledWork;
  };
  /** Registers disposal with the component or composable that owns this executor. */
  readonly cleanup: {
    register(dispose: () => void): void;
  };
}

export interface LytLayoutExecutionOwner {
  /** Receives only a validated App intent; calculated and applied class remain distinct. */
  onCalculatedIntentChanged(intent: AppLytProgramIntent): void;
  /** Caller supplies the landscape-gated calculated diagnostic projection. */
  onOuterRowDiagnosticsChanged(diagnostics: readonly SovereignOverrideDiagnostic[]): void;
  onRootSplitClampChanged(clampedFromPx: number | null, outerDiagnosticActive: boolean): void;
  dispose(): void;
}

const ROOT_SPLIT_CLAMP_MESSAGE =
  'Your geometry modification no longer fits within the available space.';

const ROOT_SPLIT_CLAMP_DETAILS: LytLayoutWarningDetails = {
  remediation: "reduce this region's width, or use Default Layout to reset",
  nextAction: 'open-default-layout-control',
};

/**
 * Creates the owner for the LYT effectful shell.
 *
 * initialIntent is the currently rendered, validated program. A new
 * screen-class intent is not considered applied merely because it was
 * calculated: the private applied-class witness advances only after the
 * post-patch measurement reattachment succeeds. Superseded and disposed
 * continuations are cancelled and generation-checked.
 */
export function createLytLayoutExecutionOwner(
  initialIntent: AppLytProgramIntent,
  collaborators: LytLayoutExecutionCollaborators,
): LytLayoutExecutionOwner {
  let appliedScreenClassId: LytLayoutScreenClassId =
    initialIntent.rootSplit.kind;
  let revision = 0;
  let pending: {
    readonly revision: number;
    readonly screenClassId: LytLayoutScreenClassId;
    readonly scheduled: LytLayoutScheduledWork;
  } | null = null;
  let disposed = false;
  let lastPushedOuterRowDiagnosticKey = '';
  let lastPushedRootSplitClampFromPx: number | null = null;

  function cancelPending(): void {
    if (pending === null) return;
    pending.scheduled.cancel();
    pending = null;
    revision += 1;
  }

  function onCalculatedIntentChanged(intent: AppLytProgramIntent): void {
    if (disposed) return;
    const requestedScreenClassId = intent.rootSplit.kind;

    if (pending?.screenClassId === requestedScreenClassId) return;
    cancelPending();
    if (requestedScreenClassId === appliedScreenClassId) return;

    const scheduledRevision = ++revision;
    try {
      const scheduled = collaborators.scheduling.afterDomPatch(() => {
        if (disposed || scheduledRevision !== revision || pending?.revision !== scheduledRevision) return;
        pending = null;
        // Advance the applied witness only after the existing owner has
        // remeasured and reattached to the currently rendered DOM nodes.
        collaborators.measurement.reattachObservers();
        appliedScreenClassId = requestedScreenClassId;
      });
      pending = { revision: scheduledRevision, screenClassId: requestedScreenClassId, scheduled };
    } catch (error) {
      // Do not turn a scheduling failure into a falsely-applied layout.
      if (revision === scheduledRevision) revision += 1;
      throw error;
    }
  }

  function onOuterRowDiagnosticsChanged(
    diagnostics: readonly SovereignOverrideDiagnostic[],
  ): void {
    if (disposed) return;
    if (diagnostics.length === 0) {
      lastPushedOuterRowDiagnosticKey = '';
      return;
    }

    const key = diagnostics
      .map((diagnostic) =>
        diagnostic.location + ':' + diagnostic.starved.map((item) => item.region).join(','),
      )
      .join('|');
    if (key === lastPushedOuterRowDiagnosticKey) return;
    lastPushedOuterRowDiagnosticKey = key;

    for (const diagnostic of diagnostics) {
      collaborators.storeMutation.publishWarning(diagnostic.message, {
        remediation: diagnostic.remediation,
        nextAction: diagnostic.nextAction,
      });
    }
  }

  function onRootSplitClampChanged(
    clampedFromPx: number | null,
    outerDiagnosticActive: boolean,
  ): void {
    if (disposed) return;
    if (clampedFromPx === null) {
      lastPushedRootSplitClampFromPx = null;
      return;
    }
    if (clampedFromPx === lastPushedRootSplitClampFromPx) return;
    // A suppressed attempt must not latch the key. If the more-specific
    // outer diagnostic later clears, the root warning remains eligible.
    if (outerDiagnosticActive) return;
    lastPushedRootSplitClampFromPx = clampedFromPx;
    collaborators.storeMutation.publishWarning(
      ROOT_SPLIT_CLAMP_MESSAGE,
      ROOT_SPLIT_CLAMP_DETAILS,
    );
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    revision += 1;
    pending?.scheduled.cancel();
    pending = null;
  }

  const owner: LytLayoutExecutionOwner = {
    onCalculatedIntentChanged,
    onOuterRowDiagnosticsChanged,
    onRootSplitClampChanged,
    dispose,
  };
  collaborators.cleanup.register(owner.dispose);
  return owner;
}
