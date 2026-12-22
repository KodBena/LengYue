/**
 * GENERATED FILE — do not edit by hand.
 * Source: backend/resources_data/workspace-document-contract.json
 * Regenerate with: npm run contract:workspace-document:generate
 */
export const ACTIVE_WORKSPACE_DOCUMENT_KEY = "user_workspace_01" as const;

export const WORKSPACE_CARD_ID_REFERENCE_PATHS = [
  "boards![]!.sourceCardId?",
  "session!.reviews!.*?.queue![]!",
  "session!.reviews!.*?.grindReviewedCardIds![]!",
  "session!.reviews!.*?.grindPendingCardIds![]!",
  "session!.reviews!.*?.loadFailure~.cardId!",
] as const;
