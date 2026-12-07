/**
 * src/composables/cards/useMintCardModal.ts
 *
 * Composes the card-mint form lifecycle with the existing domain owners.
 * This module is the imperative shell for one validated batch transaction;
 * selection, payload construction, lineage, preparation, and mint I/O retain
 * their established typed collaborators.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { store } from '../../store';
import {
  useMinting,
  compileMintGradingParameter,
  resolveBoardLineageAsBatchFallback,
} from '../review/useMinting';
import { useMetadata } from '../auth-app/useMetadata';
import { getSelectedNodeIds, removeFromSelection } from './mint-selection';
import { buildBatchMintPayload, filterUncardedSelection } from './batch-mint-core';
import { getCachedNodeHash } from '../../state/node-position-hashes';
import { getKnownPositionHashes } from '../../state/known-positions';
import { serializeActivePath } from '../../engine/sgf-writer';
import type { BoardId } from '../../types';
import { filterMintTagSuggestions } from './mint-card-tags';
import {
  MINT_NUMERIC_FIELD_DESCRIPTORS,
  buildMintGradingParameter,
  createMintCardDraft,
  mintPaletteChoiceFromOption,
  type MintCardFormSession,
  type MintNumericField,
  type MintPaletteChoice,
} from './mint-card-form';
import {
  mintTargetSelectionCount,
  mintTargetSelectionToSet,
  resolveMintTargetSelection,
} from './mint-card-selection';
import type {
  MintBatchPreparationPort,
  RegisterMintBatchPreparation,
} from './mint-batch-preparation';
import { useMintCardModalForm } from './useMintCardModalForm';
import { errorToMessage } from '../../lib/error-message';
import { useAppDialogs } from '../useAppDialogs';

export function useMintCardModal() {
  const { t } = useI18n();
  const dialogs = useAppDialogs();
  const {
    commitMintBatch,
    checkDuplicate,
    resetDuplicateCheck,
    duplicateCheckStatus,
    duplicateCardId,
  } = useMinting();
  const formOwner = useMintCardModalForm();
  const {
    state,
    form,
    isOpen,
    isSubmitting,
    startEditing,
    dismiss,
    beginSubmission,
    completeSubmission,
    restoreAfterFailure,
  } = formOwner;

  const beforeMintBatchSubmit = shallowRef<MintBatchPreparationPort | null>(null);
  const isSingleCard = computed(() => form.value?.selection.kind === 'single');
  const mintCount = computed(() => (
    form.value === null ? 0 : mintTargetSelectionCount(form.value.selection)
  ));
  const activeBoard = computed(() => {
    const current = form.value;
    return current === null ? undefined : store.boards.find(board => board.id === current.boardId);
  });
  const singleCardParentId = computed(() => (
    isSingleCard.value ? activeBoard.value?.sourceCardId : undefined
  ));
  const palettes = computed(() => store.profile.settings.engine.katago.analysis_env.palettes);
  const tagSuggestions = computed(() => {
    const current = form.value;
    return current === null
      ? []
      : filterMintTagSuggestions(store.knownTags, current.draft.tags, current.tagInput);
  });

  const registerBeforeSubmit: RegisterMintBatchPreparation = prepare => {
    if (prepare === null) {
      beforeMintBatchSubmit.value = null;
      return;
    }
    if (beforeMintBatchSubmit.value !== null) {
      throw new Error('MintCardModal: a batch-preparation capability is already registered.');
    }
    beforeMintBatchSubmit.value = prepare;
  };

  async function open(boardId: BoardId): Promise<void> {
    if (state.value.kind === 'submitting') {
      throw new Error('MintCardModal cannot open a new draft while a batch is submitting.');
    }

    const board = store.boards.find(candidate => candidate.id === boardId);
    if (board === undefined) return;

    resetDuplicateCheck();
    const selection = resolveMintTargetSelection(
      getSelectedNodeIds(boardId),
      board.currentNodeId,
    );
    const session: MintCardFormSession = {
      boardId,
      selection,
      draft: createMintCardDraft(
        compileMintGradingParameter(),
        store.profile.settings.minting.defaultNumMoves,
      ),
      paletteChoice: mintPaletteChoiceFromOption(store.profile.settings.minting.defaultPaletteId),
      tagInput: '',
      suggestionsOpen: false,
      dynamicQueryMode: false,
    };
    startEditing(session);

    // Duplicate status is advisory and never delays rendering. Batches remain
    // outside this single-position warning's defined scope.
    if (selection.kind === 'single') {
      void checkDuplicate(serializeActivePath(board, selection.nodeId));
    }
  }

  function close(): void {
    // All shell dismissal channels converge here. The form owner refuses the
    // transition while submitting, including backdrop and Escape dismissal.
    if (dismiss()) resetDuplicateCheck();
  }

  function updateNumericField(field: MintNumericField, value: string): void {
    formOwner.updateNumericField(field, value);
  }

  function updatePaletteChoice(value: string): void {
    const choice: MintPaletteChoice = mintPaletteChoiceFromOption(value);
    formOwner.updatePaletteChoice(choice);
  }

  async function submit(): Promise<void> {
    const attempt = beginSubmission();
    if (attempt.kind !== 'ready') return;

    const current = attempt.form;
    try {
      const board = store.boards.find(candidate => candidate.id === current.boardId);
      if (board === undefined) {
        throw new Error('Mint card(s): the source board no longer exists.');
      }

      // Existing cards are excluded before the batch builder. Only the
      // branded result from filterUncardedSelection can enter this pipeline.
      const uncarded = filterUncardedSelection(
        mintTargetSelectionToSet(current.selection),
        getCachedNodeHash,
        getKnownPositionHashes(),
      );
      if (uncarded.excludedAsKnown.length > 0) {
        removeFromSelection(current.boardId, uncarded.excludedAsKnown);
      }

      if (uncarded.ids.size === 0) {
        void dialogs.alert({
          title: t('mint.alert.allKnown'),
          message: t('mint.alert.allKnownRemediation'),
        });
        return;
      }

      const gradingParameter = buildMintGradingParameter(
        current.draft.gradingParameterConfig,
        attempt.numbers,
        current.paletteChoice,
        store.profile.settings.engine.katago.analysis_env,
      );
      const metadata = useMetadata(computed(() => board)).value;
      const { fallbackParentRef, fallbackGameMetadata } =
        resolveBoardLineageAsBatchFallback(board, metadata);
      const built = buildBatchMintPayload({
        board,
        selectedNodeIds: uncarded.ids,
        fallbackParentRef,
        fallbackGameMetadata,
        numMoves: attempt.numbers.numMoves,
        gradingParameter,
        tags: current.draft.tags,
      });

      // The form owner creates the draft; the named-slot capability owns
      // domain-specific transformations of the completed batch.
      const prepareBatch = beforeMintBatchSubmit.value;
      if (prepareBatch !== null) {
        await prepareBatch({ boardId: current.boardId, batch: built });
      }

      await commitMintBatch(built);
      // Selections added after open() are not members of this immutable draft.
      removeFromSelection(current.boardId, built.nodeOrder);
      if (completeSubmission(current)) resetDuplicateCheck();
    } catch (error) {
      console.error('[Minting] Failed to create card(s):', error);
      void dialogs.alert({
        title: t('mint.alert.failed', { err: errorToMessage(error) }),
        message: t('mint.alert.failedRemediation'),
      });
    } finally {
      restoreAfterFailure(current);
    }
  }

  return {
    form,
    isOpen,
    isSubmitting,
    isSingleCard,
    mintCount,
    singleCardParentId,
    palettes,
    tagSuggestions,
    numericFieldDescriptors: MINT_NUMERIC_FIELD_DESCRIPTORS,
    duplicateCheckStatus,
    duplicateCardId,
    registerBeforeSubmit,
    open,
    close,
    submit,
    updateNumericField,
    updatePaletteChoice,
    setTagInput: formOwner.setTagInput,
    addTag: formOwner.addTag,
    removeTag: formOwner.removeTag,
    handleTagKeydown: formOwner.handleTagKeydown,
    showTagSuggestions: formOwner.showTagSuggestions,
    hideTagSuggestionsDelayed: formOwner.hideTagSuggestionsDelayed,
    toggleDynamicQueryMode: formOwner.toggleDynamicQueryMode,
  };
}
