/**
 * src/utils/context-id-macros.ts
 *
 * Parse `${...}` macros in the Cards-tab context-id text input. Each
 * macro body is a comma-separated list of tokens, where a token is
 * one of:
 *
 *   - a plain integer      `5`      → that one `game_source.display_ordinal`
 *   - a half-open range     `1-5`   → ordinals in [1, 5), i.e. 1 through 4
 *   - an unbounded range     `613-`  → every known ordinal greater than or
 *                                     equal to 613
 *   - the wildcard           `*`     → every ordinal the caller currently
 *                                     knows about (`knownGameSourceOrdinals`)
 *
 * Finite range bounds may be supplied in either order; the lower value is
 * inclusive and the higher value is exclusive.
 *
 * Any number of these can appear in one macro, or across several
 * macros in the same input (`${1-3}, ${7}, ${*}`) — they all union
 * into one `gameSourceOrdinals` collection. Tokens outside `${...}` still
 * pass through unchanged as literal card ids; ranges/wildcard are
 * macro-only syntax since they're only meaningful for game_source
 * ordinals, not arbitrary card ids.
 *
 * macro-public-id-tokens (restoring the macro after browse-leak-fix
 * broke it, ledger row 456): this module no longer *resolves* a
 * macro token to a root card id. It used to — synchronously, against
 * the cached `ForestStat[]`'s raw `root_card_id` — but that raw PK
 * is gone by design (the whole point of browse-leak-fix). Resolution
 * now happens server-side, within the caller's tenancy, inside
 * `/forests/query` itself (ADOPTED DESIGN, ledger rows 498/500): the
 * SPA's job shrinks to recognizing which typed tokens are (a) plain
 * literal card ids versus (b) game_source ordinal tokens the macro
 * syntax names, and handing both lists to the backend unresolved.
 * The macro expander stays synchronous — it's still pure text
 * parsing, just no longer a lookup-and-substitute.
 *
 * Example:
 *   "1, ${5}, 99"        →  { cardIds: [1, 99], gameSourceOrdinals: [5] }
 *   "${1-4, 7}"          →  { cardIds: [], gameSourceOrdinals: [1, 2, 3, 7] }
 *   "${613-}"             →  every known ordinal >= 613
 *   "${*}"               →  gameSourceOrdinals === knownGameSourceOrdinals
 *   (assuming the relevant ordinals are present in the caller's
 *   `knownGameSourceOrdinals` — see below)
 *
 * Unknown exact game_source ordinal tokens (a number that doesn't
 * correspond to any of the caller's own game sources) are reported back in
 * `unknownGameSourceOrdinalTokens` rather than silently folded into
 * `gameSourceOrdinals` — this is still the ADR-0002 UI-input-
 * validation exception (case 1): the caller decides how loud to be
 * about them (`ForestDirectory.vue` warns once per distinct token),
 * rather than this pure function reaching into `console` itself. The
 * wildcard can never produce an unknown token, by construction — it
 * only ever expands to members of `knownGameSourceOrdinals`. A bare
 * typo'd id outside a macro behaves the same way the existing parser
 * already treats malformed input: filtered out via `isNaN`.
 *
 * Unclosed macros (`${` without a matching `}`) leave the unclosed
 * substring as-is — the regex requires a closing brace to match.
 * Mid-typing this looks like a no-op for the macro portion; the
 * surrounding text continues to parse normally.
 *
 * Pure function; no Vue / store coupling. `knownGameSourceOrdinals`
 * is the seam where the caller injects the `ForestStat`-derived
 * enumeration as trusted `GameDisplayOrdinal` values. This array is the
 * helper's source of validated members: macro text is parsed into plain
 * numbers, then matched by value so accepted output retains the original
 * branded member. `*` enumerates this same trusted list.
 *
 * License: Public Domain (The Unlicense)
 */

import type { GameDisplayOrdinal } from '../types/ids';

const MACRO_RE = /(~?)\$\{([^}]*)\}/g;

/** Matches a half-open range (`1-5`) or an unbounded range (`613-`). */
const RANGE_RE = /^(\d+)\s*-\s*(\d*)$/;

/**
 * An ordinal interval has an explicit upper-bound state. In particular,
 * unbounded is not encoded by a large numeric sentinel.
 */
type OrdinalInterval =
  | {
      readonly kind: 'bounded';
      readonly startInclusive: number;
      readonly endExclusive: number;
    }
  | {
      readonly kind: 'unbounded';
      readonly startInclusive: number;
    };

type ParsedMacroToken =
  | { readonly kind: 'wildcard' }
  | { readonly kind: 'ordinal'; readonly value: number }
  | { readonly kind: 'interval'; readonly interval: OrdinalInterval };

export interface ExpandedContextIds {
  /** Literal card ids typed outside any `${...}` macro. */
  readonly cardIds: readonly number[];
  /** Recognized display ordinals, retaining the brand of the matched trusted input member. */
  readonly gameSourceOrdinals: readonly GameDisplayOrdinal[];
  /**
   * Macro-derived ordinals that didn't match any of the caller's
   * known game_source ordinals — surfaced so the caller can warn,
   * rather than silently dropped and indistinguishable from "the
   * user never typed that". Only exact tokens can be unknown; interval
   * selectors match known members and do not diagnose numeric gaps.
   */
  readonly unknownGameSourceOrdinalTokens: readonly number[];
}

/**
 * Parse one comma-split macro-body token into its semantic shape.
 * The interval discriminant represents an absent upper bound directly;
 * no finite sentinel or range-sized integer expansion is required.
 */
function parseMacroToken(token: string): ParsedMacroToken | null {
  const trimmed = token.trim();
  if (trimmed === '') return null;
  if (trimmed === '*') return { kind: 'wildcard' };

  const range = RANGE_RE.exec(trimmed);
  if (range) {
    const first = Number(range[1]);
    if (!Number.isSafeInteger(first)) return null;

    if (range[2] === '') {
      return {
        kind: 'interval',
        interval: { kind: 'unbounded', startInclusive: first },
      };
    }

    const second = Number(range[2]);
    if (!Number.isSafeInteger(second)) return null;
    const [startInclusive, endExclusive] =
      first <= second ? [first, second] : [second, first];
    return {
      kind: 'interval',
      interval: { kind: 'bounded', startInclusive, endExclusive },
    };
  }

  // Keep the existing parseInt acceptance for exact tokens; reject values
  // outside JavaScript's exact integer domain before comparing identities.
  const value = parseInt(trimmed, 10);
  return Number.isSafeInteger(value) ? { kind: 'ordinal', value } : null;
}

/**
 * Select trusted ordinals satisfying an interval. Numeric gaps are not
 * errors: a range is a predicate over the caller's known ordinal set,
 * not a claim that every integer in the interval identifies a game.
 */
function selectIntervalOrdinals(
  interval: OrdinalInterval,
  knownByValue: ReadonlyMap<number, GameDisplayOrdinal>,
): GameDisplayOrdinal[] {
  return [...knownByValue.entries()]
    .filter(([value]) =>
      value >= interval.startInclusive &&
      (interval.kind === 'unbounded' || value < interval.endExclusive),
    )
    .sort(([left], [right]) => left - right)
    .map(([, ordinal]) => ordinal);
}

/**
 * Expand untrusted text tokens against the caller's trusted display ordinals.
 * Only a value retrieved from `knownByValue` can enter the accepted output,
 * so parsing a numeric token never manufactures a `GameDisplayOrdinal`.
 */
export function expandContextIdMacros(
  input: string,
  knownGameSourceOrdinals: readonly GameDisplayOrdinal[],
): ExpandedContextIds {
  const knownByValue = new Map<number, GameDisplayOrdinal>();
  for (const ordinal of knownGameSourceOrdinals) knownByValue.set(ordinal, ordinal);
  const gameSourceOrdinals = new Map<number, GameDisplayOrdinal>();
  const excludedGameSourceOrdinals = new Set<number>();
  const unknownGameSourceOrdinalTokens = new Set<number>();

  const withoutMacros = input.replace(MACRO_RE, (_match,tilde: string, body: string) => {
    const isExcluded = tilde === '~';
    const tokens = body.split(',').map(parseMacroToken);
    for (const token of tokens) {
      if (token === null) continue;

      let ordinals: readonly GameDisplayOrdinal[];
      if (token.kind === 'ordinal') {
        const knownOrdinal = knownByValue.get(token.value);
        if (knownOrdinal === undefined) {
          unknownGameSourceOrdinalTokens.add(token.value);
          continue;
        }
        ordinals = [knownOrdinal];
      } else if (token.kind === 'wildcard') {
        ordinals = [...knownByValue.values()];
      } else {
        ordinals = selectIntervalOrdinals(token.interval, knownByValue);
      }

      for (const ordinal of ordinals) {
        const value: number = ordinal;
        if (isExcluded) {
          excludedGameSourceOrdinals.add(value);
        } else {
          gameSourceOrdinals.set(value, ordinal);
        }
      }
    }
    // The macro body contributes nothing to the literal-id parse
    // below — it's consumed entirely as game_source ordinal tokens.
    return '';
  });

  const parsedCards = withoutMacros
    .split(',')
    .map(s => {
      const trimmed = s.trim();
      const isExcluded = trimmed.startsWith('~');
      const valStr = isExcluded ? trimmed.slice(1) : trimmed;
      return { val: parseInt(valStr, 10), isExcluded };
    })
    .filter(({ val }) => !isNaN(val));

  const excludedCards = new Set(parsedCards.filter(p => p.isExcluded).map(p => p.val));
  const cardIds = parsedCards
    .filter(p => !p.isExcluded && !excludedCards.has(p.val))
    .map(p => p.val);

  for (const excluded of excludedGameSourceOrdinals) {
    gameSourceOrdinals.delete(excluded);
  }
  return {
    cardIds,
    gameSourceOrdinals: [...gameSourceOrdinals.values()],
    unknownGameSourceOrdinalTokens: [...unknownGameSourceOrdinalTokens],
  };

/*
  const cardIds = withoutMacros
    .split(',')
    .map(s => parseInt(s.trim(), 10))
    .filter(n => !isNaN(n));

  return {
    cardIds,
    gameSourceOrdinals: [...gameSourceOrdinals],
    unknownGameSourceOrdinalTokens: [...unknownGameSourceOrdinalTokens],
  };
  */
}
