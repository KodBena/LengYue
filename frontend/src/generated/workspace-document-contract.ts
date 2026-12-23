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
  "session!.reviews!.*?.loadFailure~.cardId!"
] as const;

export const WORKSPACE_DOCUMENT_STRUCTURAL_FIELDS = {
  "BoardState": {
    "analysisRanges": {
      "type": "object"
    },
    "captures": {
      "type": "object"
    },
    "clientGameId": {
      "type": "string"
    },
    "currentNodeId": {
      "type": "string"
    },
    "games": {
      "type": "object"
    },
    "id": {
      "type": "string"
    },
    "koPoint": {
      "type": "object",
      "nullable": true
    },
    "maxVisitsTarget": {
      "type": "number"
    },
    "nodes": {
      "type": "object"
    },
    "rootNodeId": {
      "type": "string"
    },
    "sourceCardId": {
      "type": "cardId"
    },
    "sourceFileName": {
      "type": "string"
    },
    "stones": {
      "type": "object"
    },
    "turn": {
      "type": "string"
    }
  },
  "SessionState": {
    "id": {
      "type": "string"
    },
    "profileId": {
      "type": "string"
    },
    "reviews": {
      "type": "object"
    },
    "ui": {
      "type": "object"
    }
  },
  "ReviewSessionData": {
    "currentIndex": {
      "type": "number"
    },
    "feedback": {
      "type": "object",
      "nullable": true
    },
    "grindPendingCardIds": {
      "type": "array"
    },
    "grindReviewedCardIds": {
      "type": "array"
    },
    "grindRound": {
      "type": "number"
    },
    "loadFailure": {
      "type": "object",
      "nullable": true
    },
    "persistence": {
      "type": "json"
    },
    "queue": {
      "type": "array"
    },
    "reviewAttemptId": {
      "type": "number"
    },
    "reviewMode": {
      "type": "json"
    },
    "startingNodeId": {
      "type": "string",
      "nullable": true
    },
    "status": {
      "type": "string"
    },
    "userMoveScores": {
      "type": "array"
    },
    "userMovesCount": {
      "type": "number"
    },
    "visitedQueueIndices": {
      "type": "array"
    },
    "visitsOverride": {
      "type": "number",
      "nullable": true
    }
  },
  "ReviewCardLoadFailure": {
    "cardId": {
      "type": "cardId",
      "required": true
    },
    "detail": {
      "type": "string"
    },
    "index": {
      "type": "number"
    },
    "kind": {
      "type": "string"
    }
  }
} as const;
