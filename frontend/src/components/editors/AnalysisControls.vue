<script setup lang="ts">
/**
 * src/components/editors/AnalysisControls.vue
 * Per-board analysis control surface — engine status, palette
 * picker, ledger purge, server-side bundle persistence
 * (Save / Discard with reactive summary subtitle), move-filter
 * threshold, and the AnalysisDashboard chart cluster.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { BoardId, NodeId, OwnershipScope } from '../../types';
import { boardsById, store, touchSession } from '../../store';
import { mutateProfile } from '../../store/profile-owner';
import { ledger } from '../../state/analysis-ledger';
import { useAnalysisPersistence } from '../../composables/analysis/useAnalysisPersistence';
import type { AnalysisBundleStorageError } from '../../services/analysis-bundle';
import { useAppDialogs } from '../../composables/useAppDialogs';
import { getPath } from '../../engine/navigator';
import { selectedReferenceNode, setReferenceNode } from '../../state/reference-analysis-buffer';
import AnalysisDashboard from '../charts/AnalysisDashboard.vue';

const { t } = useI18n();
const dialogs = useAppDialogs();
const props = defineProps<{ boardId: BoardId; }>();
const persist = useAnalysisPersistence(() => props.boardId);
const palettes = computed(() => store.profile.settings.engine.katago.analysis_env.palettes);
const ownershipScope = computed<OwnershipScope>({
  get: () => store.session.ui.ownershipScope,
  set: (scope) => {
    store.session.ui.ownershipScope = scope;
    touchSession();
  },
});

const referenceDescription = computed(() => {
  const reference = selectedReferenceNode.value;
  if (!reference) return t('analysis.ownership.referenceUnset');
  const board = boardsById.value[reference.boardId];
  if (!board || !board.nodes[reference.nodeId]) {
    return t('analysis.ownership.referenceUnavailable');
  }
  const path = getPath(board.nodes, reference.nodeId);
  const moveNumber = path.reduce((count, nodeId) => count + (board.nodes[nodeId].move !== null ? 1 : 0), 0);
  const boardNumber = store.boards.findIndex(candidate => candidate.id === reference.boardId) + 1;
  return t('analysis.ownership.referenceAt', {
    board: boardNumber,
    move: moveNumber,
    node: reference.nodeId.slice(0, 8),
  });
});

function setCurrentNodeAsReference(): void {
  const board = boardsById.value[props.boardId];
  if (!board) return;
  setReferenceNode({ boardId: board.id, nodeId: board.currentNodeId });
}

// ── Owner-routed v-model targets ──────────────────────────────────────────
//
// The five profile-settings leaves this editor binds were template
// v-models writing PROFILE state directly — outside ADR-0001's
// session.ui template-toggle sanction, carried as annotated
// store-write-needs-owner exemptions until the subtree got a real
// owner (work-status item settings-profile-mutator-owner). Each leaf
// is now a WritableComputed: the getter reads the store (this editor
// displays the value — ADR-0010 read-locality), the setter routes the
// identical leaf assignment through `mutateProfile`, so v-model
// semantics (including the .number modifier's coercion, applied
// before the setter runs) and SyncService's deep-watch observability
// are unchanged.
const activePaletteId = computed({
  get: () => store.profile.settings.engine.katago.analysis_env.activePaletteId,
  set: (v: string) => mutateProfile((p) => {
    p.settings.engine.katago.analysis_env.activePaletteId = v;
  }),
});
const adaptiveEnabled = computed({
  get: () => store.profile.settings.engine.katago.adaptiveReevaluate.enabled,
  set: (v: boolean) => mutateProfile((p) => {
    p.settings.engine.katago.adaptiveReevaluate.enabled = v;
  }),
});
const adaptiveWorstQuantile = computed({
  get: () => store.profile.settings.engine.katago.adaptiveReevaluate.worstQuantile,
  set: (v: number) => mutateProfile((p) => {
    p.settings.engine.katago.adaptiveReevaluate.worstQuantile = v;
  }),
});
const adaptiveExtraVisits = computed({
  get: () => store.profile.settings.engine.katago.adaptiveReevaluate.extraVisits,
  set: (v: number) => mutateProfile((p) => {
    p.settings.engine.katago.adaptiveReevaluate.extraVisits = v;
  }),
});
const adaptiveValueBinding = computed({
  get: () => store.profile.settings.engine.katago.adaptiveReevaluate.valueBinding,
  set: (v: string) => mutateProfile((p) => {
    p.settings.engine.katago.adaptiveReevaluate.valueBinding = v;
  }),
});

// Adaptive-reevaluate UI is gated on the proxy actually advertising
// the capability. When the proxy doesn't advertise (legacy proxies
// or PROXY_ADVERTISE_CAPABILITIES=false), no UI is shown — the
// SPA's wire opt-in falls back to the proxy's legacy auto-engage
// path which is the right semantic for non-advertising proxies.
// The registry values stay populated regardless (so a user who
// configures here, disconnects, and reconnects to an advertising
// proxy gets their config back).
const adaptiveAdvertised = computed(() => {
  const caps = store.engine.info.capabilities;
  return caps !== null && 'adaptive_reevaluate' in caps;
});

// v1.0.26 — list of `learned_*` value-binding versions advertised by
// the proxy. Empty array means the proxy doesn't host any learned
// predictor (either lightgbm not installed, no bundled models, or
// pre-v1.0.26 proxy); the dropdown only shows the "default"
// (built-in) option in that case. The read is cast-free:
// `available_value_bindings` is declared on the capability mirror
// (`AdaptiveReevaluateAdvertisedMetadata` in `engine/katago/types.ts`)
// and validated once at probe time in
// `version-probe.ts::parseVersionResponse` — a mismatched
// advertisement degrades the capability there instead of reaching
// this computed as a type-level lie.
const availableLearnedBindings = computed(() => {
  const list =
    store.engine.info.capabilities?.adaptive_reevaluate?.available_value_bindings ?? [];
  return list.filter((vb) => vb.startsWith('learned_'));
});

// ── Persistence UI state ──────────────────────────────────────────────────
//
// `summary` is reactive on the service's per-board summaries Map.
// A successful save() / discard() / refreshSummaries() flips this
// computed and the subtitle updates without manual invalidation.
// `saving` is purely local — disables the Save button during the
// PUT round-trip. `lastError` shows the most recent typed error
// inline; cleared on the next attempt. `autoSave` reflects the
// registry toggle; the Save button stays available even when
// auto-save is on (relabelled "Save now" to imply throttle
// bypass), while a small "AUTO" badge advertises the policy in
// the title row. `autoSaveError` surfaces the persistent-error
// pause state owned by useAutoSaveAnalyses via the service's
// reactive per-board slot.
const saving = ref(false);
const lastError = ref<string | null>(null);
const summary = persist.summary;
const autoSave = computed(() => store.profile.settings.engine.katago.analysisAutoSave);
const autoSaveError = persist.autoSaveError;
const autoSaveErrorText = computed(() => {
  const err = autoSaveError.value;
  if (!err) return null;
  return t('analysis.persist.autoSavePaused', { reason: describeError(err) });
});

const summarySubtitle = computed(() => {
  const s = summary.value;
  if (!s) return t('analysis.persist.notSaved');
  // For v2-stored bundles the backend reports the SPA-asserted
  // pre-compression byte size; surface the savings ratio so the
  // user sees the payoff of the projected/quantised scheme. For
  // v1 bundles (null uncompressedByteSize), the basic line still
  // shows just the stored size — the v1 codec has no honest
  // "before" value to compare against from the SPA's POV.
  if (
    typeof s.uncompressedByteSize === 'number' &&
    s.uncompressedByteSize > s.storedByteSize
  ) {
    const savings = Math.round(
      (1 - s.storedByteSize / s.uncompressedByteSize) * 100,
    );
    return t('analysis.persist.savedSummaryWithSavings', {
      count: s.recordCount,
      size: formatBytes(s.storedByteSize),
      uncompressed: formatBytes(s.uncompressedByteSize),
      savings,
    });
  }
  return t('analysis.persist.savedSummary', {
    count: s.recordCount,
    size: formatBytes(s.storedByteSize),
  });
});

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function isStorageError(err: unknown): err is AnalysisBundleStorageError {
  return typeof err === 'object' && err !== null && 'kind' in err && 'status' in err;
}

function describeError(err: unknown): string {
  if (isStorageError(err)) {
    if (err.kind === 'bundle_too_large') {
      return t('analysis.persist.errorTooLarge', {
        size: formatBytes(err.requestBytes),
        cap: formatBytes(err.capBytes),
      });
    }
    if (err.kind === 'user_quota_exceeded') {
      return t('analysis.persist.errorQuota', {
        current: formatBytes(err.currentBytes),
        quota: formatBytes(err.quotaBytes),
      });
    }
    if (err.kind === 'unknown_scheme') {
      return t('analysis.persist.errorUnknownScheme');
    }
  }
  return t('analysis.persist.errorGeneric');
}

async function onSave() {
  saving.value = true;
  lastError.value = null;
  try {
    await persist.save();
  } catch (err) {
    lastError.value = describeError(err);
  } finally {
    saving.value = false;
  }
}

async function onDiscard() {
  const ok = await dialogs.confirm({ message: t('analysis.persist.confirmDiscard'), danger: true });
  if (!ok) return;
  try {
    await persist.discard();
    lastError.value = null;
  } catch (err) {
    lastError.value = describeError(err);
  }
}

async function purgeLedger() {
  const ok = await dialogs.confirm({ message: t('analysis.confirmPurge'), danger: true });
  if (!ok) return;
  persist.stopAnalysis();
  // The ledger no longer reaches up into the store to derive the
  // board's node list (the up-edge `analysis-ledger → store` was an
  // import cycle); the caller hands it the nodes directly. A missing
  // board yields an empty array, a no-op purge.
  const board = store.boards.find(b => b.id === props.boardId);
  // `board.nodes` keys are NodeIds — re-brand the Object.keys string[]
  // widening (matches the cast the old purgeBoard carried internally).
  const nodeIds = (board ? Object.keys(board.nodes) : []) as NodeId[];
  ledger.purgeNodes(nodeIds);
}
</script>

<template>
  <div class="tab-padding">
    <div class="header-row">
      <!-- M11 (menus-ui audit row 1291): "Engine: Offline — the fact
           explaining the whole screen — is ~10px text in the corner
           with no colour, icon or as-of time." A status chip with
           state colour + icon, genre precedent Lizzie/KaTrain (both
           surface engine reachability as a coloured, iconed badge,
           not incidental prose). The icon shape itself (filled vs
           hollow dot) differs per state too, not only its colour —
           the same "never color alone" discipline the codebase
           already applies elsewhere (ADR-0019 appendix C18). -->
      <div
        class="engine-status-chip"
        :class="store.engine.status === 'connected' ? 'is-connected' : 'is-offline'"
        data-testid="engine-status-chip"
      >
        <span class="engine-status-icon" aria-hidden="true">{{ store.engine.status === 'connected' ? '●' : '○' }}</span>
        <span>
          {{ $t('analysis.engineLabel') }}
          {{ store.engine.status === 'connected' ? $t('analysis.engineConnected') : $t('analysis.engineOffline') }}
        </span>
      </div>

      <div style="display: flex; flex-wrap: wrap; gap: var(--space-tight); min-width: 0;">
        <div class="palette-selector">
          <!-- M27 (audit finding, ledger row 1251): the DOM probe
               found this <select> with no id, no aria-label, and no
               associated <label> — a visually-adjacent <label> with
               no `for` isn't a programmatic association, so AT
               announced an unnamed combobox for a control that
               governs move-quality display app-wide. `for`/`id`
               closes that gap. -->
          <label for="analysis-palette-select">{{ $t('analysis.paletteLabel') }}</label>
          <!-- Owner-routed writable computed (see script); the prior
               direct profile v-model was an annotated exemption. -->
          <select id="analysis-palette-select" v-model="activePaletteId" class="dark-select">
            <option v-for="p in palettes" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <button class="toolbar-btn-sm warning-btn" @click="purgeLedger" :title="$t('analysis.purgeTooltip')">{{ $t('analysis.purge') }}</button>
      </div>
    </div>

    <div class="ownership-comparison-row" data-testid="ownership-comparison-controls">
      <label for="ownership-scope-select">{{ $t('analysis.ownership.scopeLabel') }}</label>
      <select id="ownership-scope-select" v-model="ownershipScope" class="dark-select">
        <option value="none">{{ $t('analysis.ownership.scope.none') }}</option>
        <option value="last-move">{{ $t('analysis.ownership.scope.lastMove') }}</option>
        <option value="reference">{{ $t('analysis.ownership.scope.reference') }}</option>
      </select>
      <button class="toolbar-btn-sm" @click="setCurrentNodeAsReference">
        {{ $t('analysis.ownership.setReference') }}
      </button>
      <span class="ownership-reference" :title="referenceDescription">{{ referenceDescription }}</span>
    </div>

    <!-- Move-filter threshold lives in the cross-domain knob registry
         editor (knob-registry Phase 3b + 6 sweep); this badge mirrors
         the live value read-only (ADR-0019 S3/S16). -->
    <div class="analysis-config-box move-filter-box">
      <div class="settings-row">
        <label class="label-with-value">
          <span>{{ $t('analysis.moveFilter') }}</span>
          <span class="value-badge">{{ (store.session.ui.moveFilterThreshold * 100).toFixed(0) }}%</span>
        </label>
      </div>
    </div>

    <div v-if="adaptiveAdvertised" class="analysis-config-box adaptive-box">
      <div class="settings-row">
        <label class="checkbox-row">
          <input
            type="checkbox"
            v-model="adaptiveEnabled"
          />
          <span>{{ $t('analysis.adaptive.enabled') }}</span>
          <span class="info-icon" :title="$t('analysis.adaptive.tooltip')">?</span>
        </label>
        <div
          v-if="adaptiveEnabled"
          class="adaptive-fields"
        >
          <label class="label-with-value adaptive-field-row">
            <span>{{ $t('analysis.adaptive.worstQuantile') }}</span>
            <input
              type="number"
              min="0"
              max="1"
              step="0.01"
              v-model.number="adaptiveWorstQuantile"
              class="dark-input adaptive-input"
            />
          </label>
          <label class="label-with-value adaptive-field-row">
            <span>{{ $t('analysis.adaptive.extraVisits') }}</span>
            <input
              type="number"
              min="0"
              step="100"
              v-model.number="adaptiveExtraVisits"
              class="dark-input adaptive-input"
            />
          </label>
          <!--
            v1.0.26 — Phase 3.5 learned value-function selector.
            Dropdown shows "default" (built-in worst-quantile, the
            v1.0.24 behaviour) plus any `learned_*` versions the
            proxy advertises in
            `adaptive_reevaluate.available_value_bindings`. The
            [experimental] tag is shown alongside learned options
            until diverse-corpus retraining lands.
          -->
          <label
            v-if="availableLearnedBindings.length > 0"
            class="label-with-value adaptive-field-row"
          >
            <span>{{ $t('analysis.adaptive.valueBinding.label') }}</span>
            <select
              v-model="adaptiveValueBinding"
              class="dark-input adaptive-input"
            >
              <option value="">
                {{ $t('analysis.adaptive.valueBinding.default') }}
              </option>
              <option
                v-for="vb in availableLearnedBindings"
                :key="vb"
                :value="vb"
              >
                {{ $t('analysis.adaptive.valueBinding.learnedLabel', { version: vb }) }}
              </option>
            </select>
            <span
              v-if="adaptiveValueBinding.startsWith('learned_')"
              class="info-icon"
              :title="$t('analysis.adaptive.valueBinding.experimentalTooltip')"
            >?</span>
          </label>
          <p class="hint">{{ $t('analysis.adaptive.hint') }}</p>
        </div>
      </div>
    </div>

    <div v-if="store.profile.settings.engine.katago.analysisStorageEnabled" class="analysis-config-box persist-box">
      <div class="settings-row">
        <label class="label-with-value">
          <span class="persist-title-row">
            {{ $t('analysis.persist.title') }}
            <span class="experimental-tag">{{ $t('analysis.persist.experimentalTag') }}</span>
            <span v-if="autoSave" class="auto-badge">{{ $t('analysis.persist.autoSaveLabel') }}</span>
            <span class="info-icon" :title="$t('analysis.persist.tooltip')">?</span>
          </span>
          <span class="value-badge">{{ summarySubtitle }}</span>
        </label>
        <div class="persist-btn-row">
          <button class="toolbar-btn-sm" :disabled="saving" @click="onSave">
            {{ saving
              ? $t('analysis.persist.saving')
              : (autoSave ? $t('analysis.persist.saveNow') : $t('analysis.persist.save')) }}
          </button>
          <button v-if="summary" class="toolbar-btn-sm warning-btn" @click="onDiscard">
            {{ $t('analysis.persist.discard') }}
          </button>
        </div>
        <p v-if="autoSaveErrorText" class="hint error-hint">{{ autoSaveErrorText }}</p>
        <p v-if="lastError" class="hint error-hint">{{ lastError }}</p>
      </div>
    </div>

    <div class="chart-container-outer">
      <AnalysisDashboard 
        :key="boardId"
        :boardId="boardId"
      />
    </div>
  </div>
</template>

<style scoped>
/* Flex chain for the parent-relative dashboard height (iter-12).
   AnalysisControls renders settings rows above a chart-container
   that should consume remaining vertical space. The settings rows
   sit at content height; the chart-container is the flex: 1 child
   that absorbs whatever's left under the tab-body's allocation. */
.tab-padding { padding: 0; display: flex; flex-direction: column; flex: 1; min-height: 0; }
/* Iter-14: `flex-wrap: wrap` lets the right-side cluster
   (palette-selector + PURGE button) drop to a second row when the
   header overflows. At 1024×768 the control panel is pinned to
   220px by iter-1's #control-panel min-width; the right-side div
   alone is ~314px wide, so it was overflowing the row by ~143px
   and pushing PURGE entirely off-screen. `row-gap` keeps a
   little vertical breathing room when wrap engages. */
.header-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; margin-bottom: var(--space-tight); row-gap: var(--space-tight); }
.ownership-comparison-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-tight);
  min-width: 0;
  margin-bottom: var(--space-tight);
  color: var(--text-0);
  font-size: var(--text-body);
}
.ownership-reference {
  flex: 1 1 100%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-disabled);
}
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
h3 { margin-top: 0; font-size: var(--text-emphasis); color: var(--text-0); }
/* M11: bordered status chip — same shape as this file's own
   `.experimental-tag`/`.auto-badge` (colored border + colored text,
   no fill of its own) rather than a solid state-color fill: measured,
   `--state-error` is DARK in the cluster theme (`--cluster-12-5`,
   #630000) — a dark accent-role text on it (the `--text-on-accent`
   token StatusBar.vue's `.setup-mode-chip` and KeybindingRow.vue's
   `.row-capturing` use for the same "text on saturated fill" role)
   would land at ~1.5:1, illegible. Reusing this file's own
   already-audited "colored border + colored text against the panel's
   own opaque background" idiom sidesteps that per-theme lightness
   mismatch entirely — no new fill color, so no new contrast pairing
   to verify per theme. Not a translucent overlay: there is no fill at
   all, just the panel's own already-opaque background showing
   through, same as its badge siblings. */
.engine-status-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-tight);
  padding: 1px 8px;
  border-radius: var(--radius-default);
  border: 1px solid currentColor;
  font-weight: bold;
  font-size: var(--text-body);
}
.engine-status-chip.is-connected { color: var(--state-success); }
.engine-status-chip.is-offline   { color: var(--state-error); }
.engine-status-icon { font-size: var(--text-emphasis); line-height: 1; }

.palette-selector { display: flex; align-items: center; gap: var(--space-tight); font-size: var(--text-body); color: var(--text-0); /* text-transform: uppercase; */ min-width: 0; }
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.dark-select { border: 1px solid var(--border-2); color: var(--text-0); padding: 2px 6px; border-radius: var(--radius-default); font-size: var(--text-body); outline: none; cursor: pointer; /* text-transform: uppercase; */ max-width: 100%; min-width: 0; }

/* theme-exception: .warning-btn uses muted-state-error variants
   (#5a1a1a border, #3a1a1a hover bg) — same pattern as
   PaletteEditor's .del-btn. */
.warning-btn { color: var(--state-error) !important; border-color: #5a1a1a !important; }

.toolbar-btn-sm { border: 1px solid var(--border-3); color: var(--text-0); padding: 2px 6px; font-size: var(--text-body); cursor: pointer; border-radius: var(--radius-default); /* text-transform: uppercase; */ }

/* ... remaining styles ... */
.analysis-config-box { margin-top: 0; background: var(--surface-2); padding: 0 var(--space-tight); border-radius: var(--radius-default); border: 1px solid var(--surface-3); }
.move-filter-box { border-bottom: 2px solid var(--border-2); margin-bottom: var(--space-tight); }
.persist-box { padding: 1px 0px; margin-bottom: 1px; border-bottom: 1px solid var(--border-2); }
.adaptive-box { padding: 1px 0px;  margin-bottom: 1px; border-bottom: 1px solid var(--border-2); }
.checkbox-row { display: flex; align-items: center; gap: var(--space-tight); font-size: var(--text-body); color: var(--text-0); cursor: pointer; }
.checkbox-row input[type="checkbox"] { accent-color: var(--accent-primary); cursor: pointer; }
.adaptive-fields { margin-top: var(--space-tight); display: flex; flex-direction: column; gap: var(--space-tight); }
.adaptive-field-row { padding-left: var(--space-loose); }
/* magic-literal: 100px adaptive-input width — narrow numeric input
   for compact value entry (worst_quantile is sub-1, extra_visits is
   in hundreds). Same width chosen for both so the two rows align
   visually. */
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.adaptive-input { width: 100px; padding: 1px 4px; font-family: var(--font-mono); font-size: var(--text-body); background: var(--surface-0); border: 1px solid var(--border-2); color: var(--text-0); border-radius: var(--radius-default); outline: none; }
.adaptive-input:focus { border-color: var(--accent-primary); }
.persist-btn-row { display: flex; gap: var(--space-tight); margin-top: var(--space-tight); }
.error-hint { color: var(--state-error); }
.persist-title-row { display: inline-flex; align-items: center; gap: var(--space-tight); }
.experimental-tag { font-size: var(--text-tiny); padding: 0 var(--space-tight); border: 1px solid var(--state-warning); color: var(--state-warning); border-radius: var(--radius-default); text-transform: uppercase; line-height: 1.4; }
/* AUTO badge mirrors the experimental-tag shape but uses the
   accent-primary palette to signal "active policy" rather than
   "danger / caution". Sits inline with the experimental-tag in
   the title row when analysisAutoSave is on. */
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. Border stays accent (ornament). */
.auto-badge { font-size: var(--text-tiny); padding: 0 var(--space-tight); border: 1px solid var(--accent-primary); color: var(--text-0); border-radius: var(--radius-default); text-transform: uppercase; line-height: 1.4; }
/* rows 1478/1479/1481/1497: --text-1 retired with no direct
   successor (only --text-2's value was carried forward, as
   --text-disabled). This "?" glyph is an icon, not readable prose,
   but since its old tier no longer exists, it defaults up to
   --text-0 rather than down to the disabled tone — safe (more
   contrast, not less) and consistent with the ruling's spirit. */
.info-icon { display: inline-block; width: 13px; height: 13px; border-radius: 50%; border: 1px solid var(--text-0); text-align: center; font-size: 9px; line-height: 11px; color: var(--text-0); cursor: help; }
.settings-row { display: flex; flex-direction: column; /* gap: 3px; */ }
.label-with-value { display: flex; justify-content: space-between; align-items: center; font-size: var(--text-body); color: var(--text-0); }
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.value-badge { padding: 0 var(--space-tight); border-radius: var(--radius-default); color: var(--text-0); font-family: var(--font-mono); }
.range-slider { width: 100%; accent-color: var(--accent-primary); cursor: pointer; }
.hint { font-size: var(--text-body); color: var(--text-0); margin: 0; }
/* Iter-2 audit Finding C: the 200px floor that lived here
   disagreed silently with AnalysisDashboard's prior
   `calc(100vh - 165px)` height. Iter-12 rewires the dashboard's
   height to be parent-relative; this wrapper now claims the
   remaining vertical space inside `.tab-padding`'s flex column,
   passing it through to the dashboard via `height: 100%`. */
.chart-container-outer { margin-top: 0; flex: 1; min-height: 0; display: flex; flex-direction: column; }
</style>

