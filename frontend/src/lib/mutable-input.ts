/**
 * src/lib/mutable-input.ts
 *
 * Shallow mapped type for locally-owned, short-lived input records.
 * It lets a producer assemble one scratch record from a readonly
 * public contract, update its fields during a synchronous pass, and
 * hand it to a boundary that consumes or snapshots the values.
 *
 * This does not change runtime mutability and must not be used to
 * create a writable alias to retained application state. In
 * particular, it is NOT a general `Mutable<T>` / `DeepMutable<T>`
 * escape for state containers or value objects: ADR-0001 rejects
 * that use in the application's state-mutation model. Keep this
 * helper confined to owned construction records; do not retain or
 * publish the mutable view.
 *
 * License: Public Domain (The Unlicense)
 */

export type MutableInput<T> = {
  -readonly [Key in keyof T]: T[Key];
};
