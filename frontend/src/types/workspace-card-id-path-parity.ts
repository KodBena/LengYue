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
 * License: Public Domain (The Unlicense).
 */
import type { WORKSPACE_CARD_ID_REFERENCE_PATHS } from '../generated/workspace-document-contract';
import type { buildPersistencePayload } from '../store';
import type { CardId } from './ids';

type IsAny<Value> = 0 extends (1 & Value) ? true : false;

type PathMarker<Value> =
  undefined extends Value ? '?' :
  null extends Value ? '~' :
  '!';

type PathKey<Key extends string> =
  Key extends { readonly __brand: string } ? '*' :
  string extends Key ? '*' :
  Key;

type CardIdPaths<Value, Prefix extends string = ''> =
  IsAny<Value> extends true
    ? never
    : [NonNullable<Value>] extends [never]
      ? never
      : CardIdPathsNonNull<NonNullable<Value>, Prefix>;

type CardIdPathsNonNull<Value, Prefix extends string> =
  [Value] extends [CardId]
    ? Prefix
    : Value extends readonly (infer Element)[]
      ? CardIdPaths<Element, `${Prefix}[]${PathMarker<Element>}`>
      : Value extends object
        ? {
            [Key in keyof Value & string]:
              Value[Key] extends (...arguments_: infer _Arguments) => unknown
                ? never
                : CardIdPaths<
                    Value[Key],
                    `${Prefix}${Prefix extends '' ? '' : '.'}${PathKey<Key>}${PathMarker<Value[Key]>}`
                  >;
          }[keyof Value & string]
        : never;

type PersistedWorkspacePayload = ReturnType<typeof buildPersistencePayload>;
type ActualCardIdPaths = CardIdPaths<PersistedWorkspacePayload>;
type DeclaredCardIdPaths = (typeof WORKSPACE_CARD_ID_REFERENCE_PATHS)[number];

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

type Assert<Condition extends true> = Condition;

/** Fails vue-tsc whenever the persisted CardId path set and table diverge. */
export type WorkspaceCardIdPathParity = Assert<
  Equal<ActualCardIdPaths, DeclaredCardIdPaths>
>;
