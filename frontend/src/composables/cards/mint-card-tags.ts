/**
 * src/composables/cards/mint-card-tags.ts
 *
 * Pure tag admission and suggestion projection for card minting.
 * No Vue state, DOM behavior, or card-creation policy lives here.
 *
 * License: Public Domain (The Unlicense)
 */

export function appendMintTag(
  tags: readonly string[],
  rawTag: string,
  dynamicQueryMode: boolean,
): readonly string[] {
  let cleanTag = rawTag.trim().toLowerCase();
  if (cleanTag.length === 0) return tags;

  if (dynamicQueryMode && !cleanTag.startsWith('$')) {
    cleanTag = '$' + cleanTag;
  }

  return tags.includes(cleanTag) ? tags : [...tags, cleanTag];
}

export function filterMintTagSuggestions(
  knownTags: readonly string[],
  currentTags: readonly string[],
  rawQuery: string,
): string[] {
  const query = rawQuery.toLowerCase().trim();
  if (query.length === 0) return [];

  return knownTags
    .filter(tag => tag.toLowerCase().includes(query) && !currentTags.includes(tag))
    .slice(0, 8);
}
