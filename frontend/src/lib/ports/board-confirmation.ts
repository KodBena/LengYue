/**
 * frontend/src/lib/ports/board-confirmation.ts
 *
 * Structural UI capabilities consumed by board-guard policy. The policy
 * depends on the decision contract, not on a particular Vue component or
 * its public-instance type; the caller owns mounting and ref lifetime.
 *
 * License: Public Domain (The Unlicense).
 */

/** A caller-mounted confirmation surface for destructive board closure. */
export interface CloseBoardConfirmationPort {
  open(boardName: string): Promise<boolean>;
}

/** The complete decision vocabulary returned by the dirty-board prompt. */
export type LoadBoardConfirmationAction = 'new' | 'overwrite' | 'cancel';

/** The result the policy needs in order to continue or cancel a board load. */
export interface LoadBoardConfirmationResult {
  readonly action: LoadBoardConfirmationAction;
  readonly remember: boolean;
}

/** A caller-mounted confirmation surface for loading over a dirty board. */
export interface LoadBoardConfirmationPort {
  open(): Promise<LoadBoardConfirmationResult>;
}
