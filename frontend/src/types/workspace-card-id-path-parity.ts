/**
 * frontend/src/types/workspace-card-id-path-parity.ts
 *
 * Compile-time parity between every CardId-bearing leaf in the persisted
 * Workspace payload and the cross-language path table consumed by the
 * backend archive walker.
 *
 * The source type is ReturnType<typeof buildPersistencePayload>, not a
 * hand-selected BoardState/ReviewSessionData approximation. A new CardId
 * leaf anywhere in the persisted payload changes ActualCardIdPaths and
 * fails this equality until the canonical path table and backend walker
 * are updated together.
 *
 * Recursively referenced object types are tracked per traversal branch.
 * A recursive type that acquires a direct CardId leaf emits an impossible
 * sentinel path, forcing the recursive wire shape to be explicitly modeled
 * rather than silently cutting the traversal.
 *
 * License: Public Domain (The Unlicense).
 */
import type {
  WORKSPACE_CARD_ID_REFERENCE_PATHS,
  WORKSPACE_DOCUMENT_STRUCTURAL_FIELDS,
  WorkspaceStructuralValuesMatch,
} from '../generated/workspace-document-contract';
import type { buildPersistencePayload } from '../store';
import type { SessionState } from '../store/schema';
import type { CardId } from './ids';
import type { ReviewCardLoadFailure, ReviewSessionData } from './cards';
import type { BoardState } from './game';

type IsAny<Value> = 0 extends (1 & Value) ? true : false;

type PathMarker<Value> =
  undefined extends Value ? '?' :
  null extends Value ? '~' :
  '!';

type PathKey<Key extends string> =
  Key extends { readonly __brand: string } ? '*' :
  string extends Key ? '*' :
  Key;

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? (
        (<Value>() => Value extends Right ? 1 : 2) extends
        (<Value>() => Value extends Left ? 1 : 2)
          ? true
          : false
      )
    : false;

type IsSeen<Value, Seen extends readonly unknown[]> =
  Seen extends readonly [infer Head, ...infer Tail]
    ? Equal<Value, Head> extends true
      ? true
      : IsSeen<Value, Tail>
    : false;

type RecursiveCardIdPath<Prefix extends string> =
  `${Prefix}.__recursive_card_id_path_requires_explicit_contract__`;

type DirectCardIdMemberPaths<Value, Prefix extends string> = {
  [Key in keyof Value & string]:
    [NonNullable<Value[Key]>] extends [CardId]
      ? RecursiveCardIdPath<
          `${Prefix}${Prefix extends '' ? '' : '.'}${PathKey<Key>}${PathMarker<Value[Key]>}`
        >
      : never;
}[keyof Value & string];

type CardIdPaths<Value, Prefix extends string = '', Seen extends readonly unknown[] = []> =
  IsAny<Value> extends true
    ? never
    : [NonNullable<Value>] extends [never]
      ? never
      : CardIdPathsNonNull<NonNullable<Value>, Prefix, Seen>;

type CardIdPathsNonNull<
  Value,
  Prefix extends string,
  Seen extends readonly unknown[],
> =
  [Value] extends [CardId]
    ? Prefix
    : Value extends readonly (infer Element)[]
      ? CardIdPaths<
          Element,
          `${Prefix}[]${PathMarker<Element>}`,
          Seen
        >
      : Value extends object
        ? IsSeen<Value, Seen> extends true
          ? DirectCardIdMemberPaths<Value, Prefix>
          : {
              [Key in keyof Value & string]:
                Value[Key] extends (...arguments_: infer _Arguments) => unknown
                  ? never
                  : CardIdPaths<
                      Value[Key],
                      `${Prefix}${Prefix extends '' ? '' : '.'}${PathKey<Key>}${PathMarker<Value[Key]>}`,
                      readonly [...Seen, Value]
                    >;
            }[keyof Value & string]
        : never;

type PersistedWorkspacePayload = ReturnType<typeof buildPersistencePayload>;
type ActualCardIdPaths = CardIdPaths<PersistedWorkspacePayload>;
type DeclaredCardIdPaths = (typeof WORKSPACE_CARD_ID_REFERENCE_PATHS)[number];

type Assert<Condition extends true> = Condition;

type StructuralFields = typeof WORKSPACE_DOCUMENT_STRUCTURAL_FIELDS;
type BoardContractKeys = keyof StructuralFields['BoardState'];
type SessionContractKeys = keyof StructuralFields['SessionState'];
type ReviewContractKeys = keyof StructuralFields['ReviewSessionData'];
type FailureContractKeys = keyof StructuralFields['ReviewCardLoadFailure'];

/** Fails vue-tsc when a known persisted key is missing from the shared catalog. */
export type WorkspaceStructuralKeyParity = [
  Assert<Equal<keyof BoardState, BoardContractKeys>>,
  Assert<Equal<keyof SessionState, SessionContractKeys>>,
  Assert<Equal<keyof ReviewSessionData, ReviewContractKeys>>,
  Assert<Equal<keyof ReviewCardLoadFailure, FailureContractKeys>>,
];

/**
 * Fails vue-tsc when a frontend field's value type drifts from the canonical
 * structural catalog, including scalar-kind, object/array, and nullability
 * changes. Open object/array/JSON values must still be JSON-serializable.
 */
export type WorkspaceStructuralValueParity = [
  Assert<WorkspaceStructuralValuesMatch<BoardState, 'BoardState'>>,
  Assert<WorkspaceStructuralValuesMatch<SessionState, 'SessionState'>>,
  Assert<WorkspaceStructuralValuesMatch<ReviewSessionData, 'ReviewSessionData'>>,
  Assert<WorkspaceStructuralValuesMatch<ReviewCardLoadFailure, 'ReviewCardLoadFailure'>>,
];

// Negative compile-time witnesses prove that this check rejects the exact
// scalar drift identified in review, and rejects non-JSON object values.
type DriftedBoardState = Omit<BoardState, 'turn'> & { turn: number };
type NonJsonBoardState = Omit<BoardState, 'nodes'> & { nodes: Date };
export type WorkspaceStructuralValueGuardRejectsScalarDrift = Assert<
  Equal<WorkspaceStructuralValuesMatch<DriftedBoardState, 'BoardState'>, false>
>;
export type WorkspaceStructuralValueGuardRejectsNonJsonObject = Assert<
  Equal<WorkspaceStructuralValuesMatch<NonJsonBoardState, 'BoardState'>, false>
>;

/** Fails vue-tsc whenever the persisted CardId path set and table diverge. */
export type WorkspaceCardIdPathParity = Assert<
  Equal<ActualCardIdPaths, DeclaredCardIdPaths>
>;
