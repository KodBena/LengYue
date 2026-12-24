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

export type WorkspaceStructuralFields = typeof WORKSPACE_DOCUMENT_STRUCTURAL_FIELDS;

type WorkspaceIsAny<Value> = 0 extends (1 & Value) ? true : false;

type WorkspaceJsonMember<Value> =
  [Value] extends [string | number | boolean | null]
    ? true
    : Value extends readonly (infer Element)[]
      ? WorkspaceJsonValue<Element>
      : Value extends object
        ? [Extract<keyof Value, symbol>] extends [never]
          ? false extends {
              [Key in keyof Value]-?: WorkspaceJsonValue<
                Exclude<Value[Key], undefined>
              >
            }[keyof Value]
            ? false
            : true
          : false
        : false;

type WorkspaceJsonValue<Value> =
  WorkspaceIsAny<Value> extends true
    ? false
    : false extends (
        Value extends unknown ? WorkspaceJsonMember<Value> : never
      )
      ? false
      : true;

type WorkspaceJsonObject<Value> =
  false extends (
    Value extends unknown
      ? Value extends object
        ? Value extends readonly unknown[]
          ? false
          : WorkspaceJsonValue<Value>
        : false
      : never
  )
    ? false
    : true;

type WorkspaceFieldBaseMatches<Value, Field> =
  Field extends { readonly type: 'string' }
    ? [Value] extends [string]
      ? true
      : false
    : Field extends { readonly type: 'number' | 'integer' }
      ? [Value] extends [number]
        ? true
        : false
      : Field extends { readonly type: 'boolean' }
        ? [Value] extends [boolean]
          ? true
          : false
        : Field extends { readonly type: 'cardId' }
          ? [Value] extends [number]
            ? true
            : false
          : Field extends { readonly type: 'object' }
            ? WorkspaceJsonObject<Value>
            : Field extends { readonly type: 'array' }
              ? [Value] extends [readonly unknown[]]
                ? WorkspaceJsonValue<Value>
                : false
              : Field extends { readonly type: 'json' }
                ? WorkspaceJsonValue<Value>
                : false;

type WorkspaceFieldMatches<Value, Field> =
  WorkspaceIsAny<Value> extends true
    ? false
    : WorkspaceFieldBaseMatches<
        Exclude<Value, null | undefined>,
        Field
      > extends true
      ? null extends Value
        ? Field extends { readonly nullable: true }
          ? true
          : false
        : true
      : false;

/**
 * Checks the frontend's declared value type against the canonical field
 * descriptor. Optionality remains separately governed by the legacy
 * persisted-document contract; nullability and value/container kinds are
 * checked here.
 */
export type WorkspaceStructuralValuesMatch<
  Actual extends object,
  Model extends keyof WorkspaceStructuralFields,
> = false extends {
  [Key in keyof WorkspaceStructuralFields[Model]]:
    Key extends keyof Actual
      ? WorkspaceFieldMatches<
          Actual[Key],
          WorkspaceStructuralFields[Model][Key]
        >
      : false
}[keyof WorkspaceStructuralFields[Model]]
  ? false
  : true;
