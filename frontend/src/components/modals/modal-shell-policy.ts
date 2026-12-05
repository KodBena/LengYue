/**
 * src/components/modals/modal-shell-policy.ts
 *
 * Closed vocabulary for the shared modal shell. Domain data and decisions
 * remain in the owning SFC; this module names only presentation and
 * interaction choices that every shell construction must make explicitly.
 *
 * License: Public Domain (The Unlicense)
 */

export type ModalSize = 'compact' | 'standard' | 'wide';
export type ModalPlacement = 'local' | 'body';
export type ModalPresentation = 'dialog' | 'wizard';

export type ModalAccessibleName =
  | { readonly kind: 'title'; readonly id: string }
  | { readonly kind: 'label'; readonly text: string };

/**
 * A header button may coexist with a caller-owned footer action, or may be
 * the wizard's sole visible close affordance. Other dialogs explicitly
 * declare a footer-owned close action; native-alert replacement uses its
 * single positive action. Escape and backdrop dismissal remain shell-owned.
 */
export type ModalClosePolicy =
  | {
      readonly kind: 'header-button';
      readonly label: string;
      readonly disabled?: boolean;
      readonly footer: 'caller' | 'absent';
    }
  | { readonly kind: 'footer-button' }
  | { readonly kind: 'primary-action-only' };
