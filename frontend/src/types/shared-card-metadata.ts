/**
 * src/types/shared-card-metadata.ts
 *
 * Domain-neutral editable metadata supported by the shared card panel.
 * Domain-specific fields and mutations are supplied by the owning
 * consumer through its named slot.
 *
 * License: Public Domain (The Unlicense)
 */
export interface SharedCardMetadataPatch {
  readonly tags?: readonly string[];
  readonly suspended?: boolean;
}
