<!-- 
  src/components/editors/PaletteEditor.vue 
  Master-Detail editor for Analysis Environments.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { errorToMessage } from '../../lib/error-message';
import { ref, computed, watch, onUnmounted, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQeubo } from '../../composables/useQeubo';
import { pushSystemMessage } from '../../store';
import { currentClaim, onClaimChange } from '../../lib/knobs';
import { useAppDialogs } from '../../composables/useAppDialogs';
import type { AnalysisEnvironment, AnalysisPalette, ConsumerClaim, KnobId, ParameterMeta } from '../../types';

const { t } = useI18n();
const dialogs = useAppDialogs();

import { Codemirror } from 'vue-codemirror';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView } from '@codemirror/view';

const props = defineProps<{
  env: AnalysisEnvironment;
}>();

const emit = defineEmits<{
  (e: 'update', payload: { path: string[], value: AnalysisEnvironment }): void;
}>();

const qeubo = useQeubo();

// Editor Extensions. `EditorView.lineWrapping` makes long single-line
// formulas wrap visually instead of pushing the editor outward and
// squeezing the sidebar's symbol list off-screen.
const extensions = [python(), oneDark, EditorView.lineWrapping];

// View State
type ViewType = 'symbol' | 'parameter' | 'palette' | null;
const selectedType = ref<ViewType>(null);
const selectedId = ref<string>('');

const symbolKeys = computed(() => Object.keys(props.env.symbols));
const paramKeys = computed(() => Object.keys(props.env.parameters));

// Deep clone helper to safely mutate and emit
function getClone(): AnalysisEnvironment {
  return JSON.parse(JSON.stringify(props.env));
}

function commit(newEnv: AnalysisEnvironment) {
  emit('update', { path: ['engine', 'katago', 'analysis_env'], value: newEnv });
}

// ── Selection ──────────────────────────────────────────

function select(type: ViewType, id: string) {
  selectedType.value = type;
  selectedId.value = id;
}

// M24 (audit finding, ledger row 1251): the detail pane opened onto
// "Select an item to edit" filling ~85% of the surface with nothing
// to act on. Genre precedent (macOS System Settings, Thunderbird
// accounts, Sabaki's engine manager) selects the first row on
// arrival. Symbols are the top-of-list, most-fundamental entity
// (parameters/palettes reference symbols, not the reverse — see
// addPalette's delta_fn/summary_fn defaults below), so the first
// symbol is the natural landing selection when any exist.
onMounted(() => {
  if (selectedType.value === null && symbolKeys.value.length > 0) {
    select('symbol', symbolKeys.value[0]);
  }
});

// ── Mutations ──────────────────────────────────────────

async function addSymbol() {
  const name = await dialogs.prompt({ message: t('palette.prompt.symbolName') });
  if (!name || props.env.symbols[name]) return;
  const next = getClone();
  next.symbols[name] = '0.0';
  commit(next);
  select('symbol', name);
}

function updateSymbolValue(val: string) {
  if (selectedType.value !== 'symbol') return;
  const next = getClone();
  next.symbols[selectedId.value] = val;
  commit(next);
}

async function addParameter() {
  const name = await dialogs.prompt({ message: t('palette.prompt.parameterName') });
  if (!name || props.env.parameters[name] !== undefined) return;
  const next = getClone();
  next.parameters[name] = 1.0;
  commit(next);
  select('parameter', name);
}

function updateParameterValue(val: number) {
  if (selectedType.value !== 'parameter') return;
  // Knob-registry Phase 6: respect the substrate's hard claim. When
  // a qEUBO experiment is running, the parameter's KnobDecl is
  // hard-claimed and manual writes must be refused per ADR-0002.
  // The input is also rendered `:disabled` via `parameterValueDisabled`,
  // so this guard is the belt-and-braces backstop for programmatic
  // edits and the rare race window between claim acquisition and
  // re-render. Skipping the commit (rather than throwing) matches the
  // KnobSlider's behaviour — the substrate-side WriteResult would be
  // `refused`/`hard-claim-held`, surfaced as a user-visible message
  // and a no-op on the underlying store.
  const knobId = `qeubo.${selectedId.value}` as KnobId;
  const claim = currentClaim(knobId);
  if (claim?.policy === 'hard') {
    pushSystemMessage(
      'warning',
      t('palette.systemMessage.parameterLocked', {
        name: selectedId.value,
        holder: claim.consumerId,
      }),
    );
    return;
  }
  const next = getClone();
  next.parameters[selectedId.value] = val;
  commit(next);
}

// ── Substrate-claim reactivity for the parameter-value input ───────
//
// Mirrors the same pattern KnobSlider.vue uses: derive the relevant
// KnobId from the current selection, subscribe to claim changes
// once, and update a local ref the template binds to. The
// substrate's claim machinery is in-memory and not part of the
// reactive store, so a watcher / subscriber is the bridge that
// makes the template re-render on transitions.

const selectedParameterKnobId = computed<KnobId | null>(() =>
  selectedType.value === 'parameter'
    ? (`qeubo.${selectedId.value}` as KnobId) // KnobId brand mint: the `qeubo.<param>` template-literal id shape
    : null,
);

const selectedParameterClaim = ref<ConsumerClaim | null>(null);

watch(
  selectedParameterKnobId,
  (knobId) => {
    selectedParameterClaim.value = knobId ? currentClaim(knobId) : null;
  },
  { immediate: true },
);

const unsubscribeClaim = onClaimChange((event) => {
  if (selectedParameterKnobId.value === event.knobId) {
    selectedParameterClaim.value = event.next;
  }
});
onUnmounted(unsubscribeClaim);

const parameterValueDisabled = computed<boolean>(
  () => selectedParameterClaim.value?.policy === 'hard',
);

const parameterValueDisabledTitle = computed<string>(() => {
  if (!parameterValueDisabled.value) return '';
  const c = selectedParameterClaim.value!;
  const reason = c.reason ? ` (${c.reason})` : '';
  return t('palette.tooltip.parameterLocked', {
    holder: c.consumerId,
    reason,
  });
});

// ── Parameter meta editing (qEUBO calibration) ─────────────────────
//
// Per dispatch v1.2 §3.7, the PaletteEditor is the curated home for
// parameter_meta editing. The toggle (qeubo_controlled) is the
// trigger that recreates the backend experiment over the new
// controlled set; range edits are local and do NOT recreate (the
// backend snapshots ranges at experiment-create time, so changing a
// range mid-experiment would silently misalign the GP). Users who
// edit a range while qeubo_controlled is checked can apply the new
// range by retoggling.

function getParamMeta(name: string): ParameterMeta {
  return props.env.parameter_meta?.[name] ?? {};
}

function isRangeValid(meta: ParameterMeta): boolean {
  const r = meta.range;
  return Array.isArray(r)
    && r.length === 2
    && Number.isFinite(r[0])
    && Number.isFinite(r[1])
    && r[0] < r[1];
}

const selectedParamMeta = computed<ParameterMeta>(() =>
  selectedType.value === 'parameter' ? getParamMeta(selectedId.value) : {}
);

const selectedRangeValid = computed<boolean>(() =>
  isRangeValid(selectedParamMeta.value)
);

function updateParamRange(name: string, side: 'min' | 'max', raw: string): void {
  const next = getClone();
  if (!next.parameter_meta) next.parameter_meta = {};
  const meta: ParameterMeta = { ...(next.parameter_meta[name] ?? {}) };
  const currentRange = meta.range ?? [NaN, NaN];
  const parsed = raw.trim() === '' ? NaN : Number(raw);
  const newRange: [number, number] = side === 'min'
    ? [parsed, currentRange[1]]
    : [currentRange[0], parsed];
  // Keep the range as-set even if invalid; validation happens at
  // qeubo_controlled gate. A partial range is preserved across input
  // events so the user doesn't lose half their typing.
  if (Number.isNaN(newRange[0]) && Number.isNaN(newRange[1])) {
    delete meta.range;
  } else {
    meta.range = newRange;
  }
  next.parameter_meta[name] = meta;
  commit(next);
}

async function setParamQeuboControlled(name: string, checked: boolean): Promise<void> {
  const next = getClone();
  if (!next.parameter_meta) next.parameter_meta = {};
  const meta: ParameterMeta = { ...(next.parameter_meta[name] ?? {}) };

  if (checked) {
    // Defensive: the checkbox is supposed to be disabled when range
    // is invalid. If it somehow fires anyway (programmatic change,
    // older UA), surface the error per ADR-0002 and bail.
    if (!isRangeValid(meta)) {
      pushSystemMessage(
        'error',
        `PBO: parameter "${name}" needs a valid [min, max] range before it can be marked qeubo_controlled.`,
      );
      return;
    }
    meta.qeubo_controlled = true;
  } else {
    delete meta.qeubo_controlled;
  }
  next.parameter_meta[name] = meta;
  commit(next);

  // Read the controlled set from the just-committed `next`, not from
  // props.env (Vue may not have re-rendered the prop yet). The
  // composable reads from store, but its read happens inside the
  // network request which fires after the commit's reactive update
  // has propagated.
  const controlled = Object.entries(next.parameter_meta)
    .filter(([_, m]) => m?.qeubo_controlled === true)
    .map(([k]) => k);

  try {
    if (controlled.length === 0) {
      await qeubo.abortExperiment();
      pushSystemMessage('info', 'PBO experiment dissolved (no controlled parameters).');
    } else {
      await qeubo.startNewExperiment(controlled);
      pushSystemMessage(
        'info',
        t('palette.systemMessage.qeuboRecreated', { params: controlled.join(', ') }),
      );
    }
  } catch (err) {
    const msg = errorToMessage(err);
    pushSystemMessage('error', t('palette.systemMessage.qeuboSyncFailed', { msg }));
  }
}

async function addPalette() {
  const name = await dialogs.prompt({ message: t('palette.prompt.paletteName') });
  if (!name) return;
  const id = name.toLowerCase().replace(/[^a-z0-9]/g, '-');
  const next = getClone();
  next.palettes.push({
    id,
    name,
    delta_fn: symbolKeys.value[0] || '',
    delta_ordering: 'lower_is_worse',
    summary_fn: symbolKeys.value[0] || '',
    state_fns: {}
  });
  commit(next);
  select('palette', id);
}

async function addStateFnToPalette(paletteId: string) {
  const name = await dialogs.prompt({ message: t('palette.prompt.chartName') });
  if (!name) return;
  const next = getClone();
  const p = next.palettes.find(p => p.id === paletteId);
  if (p) {
    p.state_fns[name] = symbolKeys.value[0] || '';
    commit(next);
  }
}

function removeStateFnFromPalette(paletteId: string, chartName: string) {
  const next = getClone();
  const p = next.palettes.find(p => p.id === paletteId);
  if (p && p.state_fns[chartName]) {
    delete p.state_fns[chartName];
    commit(next);
  }
}

// Generic key parameter ties the value's type to the named field, so the
// keyed write typechecks without the historical `as any` erasure.
function updatePaletteField<K extends keyof AnalysisPalette>(
  paletteId: string,
  field: K,
  val: AnalysisPalette[K],
) {
  const next = getClone();
  const p = next.palettes.find(p => p.id === paletteId);
  if (p) {
    p[field] = val;
    commit(next);
  }
}

function updatePaletteStateFn(paletteId: string, chartName: string, symRef: string) {
  const next = getClone();
  const p = next.palettes.find(p => p.id === paletteId);
  if (p) {
    p.state_fns[chartName] = symRef;
    commit(next);
  }
}

async function deleteItem() {
  if (!selectedType.value || !selectedId.value) return;
  const ok = await dialogs.confirm({
    message: t('palette.confirm.deleteItem', { type: selectedType.value, id: selectedId.value }),
    danger: true,
  });
  if (!ok) return;
  
  const next = getClone();
  if (selectedType.value === 'symbol') delete next.symbols[selectedId.value];
  if (selectedType.value === 'parameter') delete next.parameters[selectedId.value];
  if (selectedType.value === 'palette') {
    next.palettes = next.palettes.filter(p => p.id !== selectedId.value);
    if (next.activePaletteId === selectedId.value && next.palettes.length > 0) {
      next.activePaletteId = next.palettes[0].id;
    }
  }
  
  commit(next);
  selectedType.value = null;
  selectedId.value = '';
}
</script>

<template>
  <div class="palette-editor">
    
    <!-- LEFT PANE: Directory -->
    <div class="sidebar">
      <div class="section">
        <!-- M24 (audit finding, ledger row 1251): the "+" affordance
             sat at the far-right edge of the 200px sidebar column,
             ~180px from the "Symbols" heading it adds to — a
             space-between layout meant for a two-fact header row,
             not an action button that belongs to a single label.
             section-header-tight packs label+button adjacent
             instead. -->
        <div class="section-header section-header-tight">
          <span>{{ $t('palette.sidebar.symbols') }}</span>
          <button class="add-btn" @click="addSymbol">+</button>
        </div>
        <ul class="item-list">
          <li
            v-for="key in symbolKeys" :key="key"
            :class="{ active: selectedType === 'symbol' && selectedId === key }"
            @click="select('symbol', key)"
          >{{ key }}</li>
        </ul>
      </div>

      <div class="section">
        <div class="section-header">
          <span>{{ $t('palette.sidebar.parameters') }}</span>
          <button class="add-btn" @click="addParameter">+</button>
        </div>
        <ul class="item-list">
          <li
            v-for="key in paramKeys" :key="key"
            :class="{ active: selectedType === 'parameter' && selectedId === key }"
            @click="select('parameter', key)"
          >{{ key }}</li>
        </ul>
      </div>

      <div class="section">
        <div class="section-header">
          <span>{{ $t('palette.sidebar.palettes') }}</span>
          <button class="add-btn" @click="addPalette">+</button>
        </div>
        <ul class="item-list">
          <li
            v-for="p in env.palettes" :key="p.id"
            :class="{ active: selectedType === 'palette' && selectedId === p.id }"
            @click="select('palette', p.id)"
          >{{ p.name }} <span v-if="env.activePaletteId === p.id" class="active-badge">{{ $t('palette.sidebar.activeBadge') }}</span></li>
        </ul>
      </div>
    </div>

    <!-- RIGHT PANE: Details -->
    <div class="detail-pane">
      <div v-if="!selectedType" class="empty-state">
        {{ $t('palette.detail.empty') }}
      </div>

      <div v-else class="detail-content">
        <div class="detail-header">
          <h3>{{ selectedId }}</h3>
          <button class="del-btn" @click="deleteItem">{{ $t('palette.detail.delete') }}</button>
        </div>

        <!-- Symbol Editor (CodeMirror) -->
        <div v-if="selectedType === 'symbol'" class="symbol-editor-pane">
          <p class="symbol-intro">{{ $t('palette.symbol.intro') }}</p>
          <div class="editor-wrap">
            <!-- S7 (component-shoddiness audit, 2026-08-21): `height:
                 '100%'` forced the editor to fill `.editor-wrap`'s whole
                 flex:1 share of a 400px-tall panel regardless of content
                 — a 442×280 dark slab under a single-line formula, ~260px
                 of empty CodeMirror gutter below the actual text. `height:
                 'auto'` lets CodeMirror size to its content (formulas are
                 normally 1-3 lines); `minHeight` keeps short formulas from
                 collapsing to an uncomfortably thin strip, `maxHeight`
                 caps a pathologically long formula with CodeMirror's own
                 internal scroll rather than growing the editor (and the
                 panel) without bound. -->
            <Codemirror
              :model-value="env.symbols[selectedId]"
              :extensions="extensions"
              :style="{ height: 'auto', minHeight: '4.5em', maxHeight: '240px', fontSize: '12px' }"
              @update:model-value="updateSymbolValue"
            />
          </div>
        </div>

        <!-- Parameter Editor -->
        <div v-if="selectedType === 'parameter'" class="form-grid">
          <label>{{ $t('palette.param.value') }}</label>
          <input
            type="number"
            step="0.01"
            class="dark-input"
            :value="env.parameters[selectedId]"
            :disabled="parameterValueDisabled"
            :title="parameterValueDisabledTitle"
            @input="(e: any) => updateParameterValue(Number(e.target.value))"
          />

          <label>{{ $t('palette.param.range') }}</label>
          <div class="range-inputs">
            <input
              type="number"
              step="0.01"
              class="dark-input range-half"
              :class="{ invalid: !selectedRangeValid && !!selectedParamMeta.qeubo_controlled }"
              :placeholder="$t('palette.param.rangeMin')"
              :value="selectedParamMeta.range?.[0] ?? ''"
              @input="(e: any) => updateParamRange(selectedId, 'min', e.target.value)"
            />
            <span class="range-sep">–</span>
            <input
              type="number"
              step="0.01"
              class="dark-input range-half"
              :class="{ invalid: !selectedRangeValid && !!selectedParamMeta.qeubo_controlled }"
              :placeholder="$t('palette.param.rangeMax')"
              :value="selectedParamMeta.range?.[1] ?? ''"
              @input="(e: any) => updateParamRange(selectedId, 'max', e.target.value)"
            />
          </div>

          <label>{{ $t('palette.param.qeuboLabel') }}</label>
          <div class="qeubo-control">
            <label class="checkbox-label">
              <input
                type="checkbox"
                :checked="!!selectedParamMeta.qeubo_controlled"
                :disabled="!selectedRangeValid && !selectedParamMeta.qeubo_controlled"
                :title="selectedRangeValid ? $t('palette.param.qeuboTooltipReady') : $t('palette.param.qeuboTooltipNeedRange')"
                @change="(e: any) => setParamQeuboControlled(selectedId, e.target.checked)"
              />
              <span>{{ $t('palette.param.qeuboCheckboxLabel') }}</span>
            </label>
            <div v-if="!selectedRangeValid && !!selectedParamMeta.qeubo_controlled" class="validation-error">
              {{ $t('palette.param.qeuboRangeInvalidActive') }}
            </div>
            <div v-else-if="!selectedRangeValid" class="validation-hint">
              {{ $t('palette.param.qeuboRangeInvalidPassive') }}
            </div>
          </div>
        </div>

        <!-- Palette Editor -->
        <div v-if="selectedType === 'palette'" class="palette-form">
          <div class="form-grid">
            <label>{{ $t('palette.field.name') }}</label>
            <input
              type="text"
              class="dark-input"
              :value="env.palettes.find(p => p.id === selectedId)?.name"
              @input="(e: any) => updatePaletteField(selectedId, 'name', e.target.value)"
            />

            <label>{{ $t('palette.field.deltaFn') }}</label>
            <select class="dark-select" :value="env.palettes.find(p => p.id === selectedId)?.delta_fn" @change="(e: any) => updatePaletteField(selectedId, 'delta_fn', e.target.value)">
              <option v-for="sym in symbolKeys" :key="sym" :value="sym">{{ sym }}</option>
            </select>

            <label>{{ $t('palette.field.deltaOrdering') }}</label>
            <select class="dark-select" :value="env.palettes.find(p => p.id === selectedId)?.delta_ordering" @change="(e: any) => updatePaletteField(selectedId, 'delta_ordering', e.target.value)">
              <option value="lower_is_worse">{{ $t('palette.option.lowerIsWorse') }}</option>
              <option value="higher_is_worse">{{ $t('palette.option.higherIsWorse') }}</option>
            </select>

            <label>{{ $t('palette.field.summaryFn') }}</label>
            <select class="dark-select" :value="env.palettes.find(p => p.id === selectedId)?.summary_fn" @change="(e: any) => updatePaletteField(selectedId, 'summary_fn', e.target.value)">
              <option v-for="sym in symbolKeys" :key="sym" :value="sym">{{ sym }}</option>
            </select>
          </div>

          <div class="state-fns-section">
            <div class="section-header" style="margin-top: var(--space-tight);">
              <span>{{ $t('palette.field.charts') }}</span>
              <button class="add-btn" @click="addStateFnToPalette(selectedId)">{{ $t('palette.field.addChart') }}</button>
            </div>
            
            <div class="state-fn-row" v-for="(symRef, chartName) in env.palettes.find(p => p.id === selectedId)?.state_fns" :key="chartName">
              <span class="chart-name">{{ chartName }}</span>
              <span class="arrow">→</span>
              <select class="dark-select flex-1" :value="symRef" @change="(e: any) => updatePaletteStateFn(selectedId, chartName as string /* v-for key over state_fns is string|number; chart names are strings */, e.target.value)">
                <option v-for="sym in symbolKeys" :key="sym" :value="sym">{{ sym }}</option>
              </select>
              <button class="del-btn-sm" @click="removeStateFnFromPalette(selectedId, chartName as string /* v-for key over state_fns is string|number; chart names are strings */)">×</button>
            </div>
          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<style scoped>
.palette-editor {
  display: flex;
  height: 400px;
  background: var(--surface-0);
  border: 1px solid var(--surface-3);
  border-radius: var(--radius-default);
  overflow: hidden;
  font-family: var(--font-mono);
}

.sidebar {
  width: 200px;
  background: var(--surface-0);
  border-right: 1px solid var(--surface-3);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  /* Keep the 200px even when the detail pane's content (e.g. an
     unwrapped CodeMirror line) tries to grow the editor outward —
     without this, the flex algorithm shrinks the sidebar to fit. */
  flex-shrink: 0;
}

.section { border-bottom: 1px solid var(--surface-2); }
.section-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: var(--space-tight) var(--space-tight); background: var(--surface-2); color: var(--text-0); font-size: var(--text-body); text-transform: uppercase;
}
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.add-btn { background: none; border: none; color: var(--text-0); cursor: pointer; font-weight: bold; font-size: var(--text-heading); }
/* M24: label + "+" adjacent, not spread to the row's opposite ends. */
.section-header-tight { justify-content: flex-start; gap: var(--space-tight); }

.item-list { list-style: none; padding: 0; margin: 0; }
.item-list li {
  padding: var(--space-tight) var(--space-tight); font-size: var(--text-emphasis); color: var(--text-0); cursor: pointer; border-left: 2px solid transparent;
}
.item-list li:hover { background: var(--surface-2); }
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. Border-left stays accent (ornament). */
.item-list li.active { background: var(--surface-0); border-left-color: var(--accent-primary); color: var(--text-0); }

/* wC-contrast (F9 class, MOVE-95-chip pattern): --surface-0 text on an
   --accent-primary fill measures 2.08:1 in the default cluster theme.
   --text-on-accent is the token minted for text directly on an accent
   fill (theme.css, ledger rows 1018/1144). */
.active-badge { font-size: var(--text-tiny); background: var(--accent-primary); color: var(--text-on-accent); padding: 1px 4px; border-radius: var(--radius-default); margin-left: var(--space-tight); }

/* `min-width: 0` lets the flex item shrink below the intrinsic
   width of CodeMirror's content; without it, an unwrapped long line
   widens the pane past its allocated flex share. */
.detail-pane { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--surface-0); }
.empty-state { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--border-3); font-size: var(--text-emphasis); }

.detail-content { display: flex; flex-direction: column; height: 100%; }
.detail-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: var(--space-tight) var(--space-tight); border-bottom: 1px solid var(--surface-2);
}
.detail-header h3 { margin: 0; font-size: var(--text-heading); color: var(--text-0); font-weight: normal; }
/* theme-exception: .del-btn's border (#5a1a1a) and hover background
   (#5a1a1a) are designer-intentional muted-dark-red tints for the
   destructive-action affordance. The base background is substrate-
   anchored (var(--surface-0)) so the button sits on the active
   theme's deepest surface; the red tints survive only on the border
   and hover state. Substrate's --state-error anchor is the
   saturated wire-color (#f04a4a); a muted-tint anchor (e.g.
   --state-error-muted) would retire these last two literals.
   Preserved until the substrate gains tinted-surface vocabulary. */
.del-btn { background: var(--surface-0); color: var(--state-error); border: 1px solid #5a1a1a; padding: var(--space-tight) var(--space-tight); border-radius: var(--radius-default); cursor: pointer; font-size: var(--text-body); }

/* M24: wraps the intro sentence + CodeMirror editor so the pane
   takes the same flex:1/min-height:0 slot .editor-wrap owned alone
   before — see .detail-content's own flex-column layout. */
.symbol-editor-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.symbol-intro {
  margin: 0;
  padding: var(--space-tight);
  border-bottom: 1px solid var(--surface-3);
  color: var(--text-0);
  font-size: var(--text-body);
  line-height: 1.5;
  flex-shrink: 0;
}
.editor-wrap { flex: 1; overflow: auto; }

.palette-form, .form-grid { padding: var(--space-tight); }
.form-grid { display: grid; grid-template-columns: 120px 1fr; gap: var(--space-tight); align-items: center; }
.form-grid label { font-size: var(--text-emphasis); color: var(--text-0); }

/* Top-level editor forms scroll when their content exceeds the
   400px PaletteEditor container — the .palette-form for a palette
   with many state_fn rows, and the Parameter editor's .form-grid
   when validation messages stretch the layout. Scoped to direct
   children of .detail-content so the nested .form-grid inside
   .palette-form (the name/delta_fn/summary_fn sub-block) isn't
   captured. `min-height: 0` is the flex-shrink-below-content
   incantation: without it, a flex child grows to fit its content
   regardless of `flex: 1`, defeating the overflow. */
.detail-content > .palette-form,
.detail-content > .form-grid {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

.dark-input {
	background: var(--surface-0);
	border: 1px solid var(--border-2);
	color: var(--text-0);
	padding: var(--space-tight);
	border-radius: var(--radius-default);
	font-family: var(--font-mono);
	font-size: var(--text-emphasis);
	width: 100%;
	outline: none;
}
.dark-select {
	border: 1px solid var(--border-2);
	color: var(--text-0);
	padding: var(--space-tight);
	border-radius: var(--radius-default);
	font-family: var(--font-mono);
	font-size: var(--text-emphasis);
	width: 100%;
	outline: none;
}
.dark-input:focus, .dark-select:focus { border-color: var(--accent-primary); }

.state-fn-row { display: flex; align-items: center; gap: var(--space-tight); margin-top: var(--space-tight); padding: var(--space-tight); background: var(--surface-0); border-radius: var(--radius-default); border: 1px solid var(--surface-3); }
.chart-name { font-size: var(--text-emphasis); color: var(--text-0); font-weight: bold; width: 120px; }
.arrow { color: var(--border-3); }
.flex-1 { flex: 1; }
.del-btn-sm { background: none; border: none; color: var(--state-error); cursor: pointer; font-size: var(--text-heading); }

.range-inputs { display: flex; align-items: center; gap: var(--space-tight); }
.range-half { flex: 1; min-width: 0; }
.range-sep { color: var(--border-3); }
.dark-input.invalid { border-color: var(--state-error); }
.qeubo-control { display: flex; flex-direction: column; gap: var(--space-tight); }
.checkbox-label { display: flex; align-items: center; gap: var(--space-tight); font-size: var(--text-emphasis); color: var(--text-0); cursor: pointer; }
.checkbox-label input[type=checkbox] { cursor: pointer; }
.checkbox-label input[type=checkbox]:disabled { cursor: not-allowed; }
.checkbox-label input[type=checkbox]:disabled + span { color: var(--border-3); }
.validation-error { font-size: var(--text-body); color: var(--state-error); }
.validation-hint { font-size: var(--text-body); color: var(--text-0); font-style: italic; }
</style>
