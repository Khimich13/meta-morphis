// The shape of web/public/data/search.json: a short row for every card in
// data/cards/, for adding cards to the player's lists: the names entered
// are found in it (see customLists.ts), and filters pick cards by what it
// holds (see filters.ts), with the sets it names for the filter by set. The card list also takes from it what it sorts
// a big list by (see loadedCards.ts).
// Mirrors SearchFile and SearchRow in meta_morphis/export_search.py:
// change them together. tests/test_web_shapes.py fails when their fields
// differ.

import { loadDataFile, type Played } from './cards';
import { type SortFields } from './sortCards';

/**
 * One card, as an array rather than an object, so the field names aren't
 * repeated on 32,000 cards: each field as Card's of the same name, in
 * cards.ts
 */
export type SearchRow = [
  oracle_id: string,
  name: string,
  colors: string,
  mana_value: number,
  type_line: string,
  legal_in: string[],
  first_printed: string | null,
  edhrec_rank: number | null,
  played: Record<string, Played>,
  /** The other full names a player may enter the card by: Scryfall's
   * "Esper Origins // Summon: Esper Maduin" for the app's Esper Origins //
   * Esper Maduin, "Bahamut" for Summon: Bahamut. Empty for almost every card. */
  also_named: string[],
  /** The code of each set it was printed in (see SearchSet), sorted: not
   * promo or token sets, and paper printings only */
  printed_in: string[],
  /** The card's rarities in each of those sets, in the same order: a
   * letter each, "c", "u", "r", "m" or "s" for special, nearly always
   * one ("rm" when one printing there is rare and another mythic) */
  rarities: string[],
];

/** A set the filter by set offers: one that some card was printed in */
export interface SearchSet {
  /** Scryfall's code for it, as a row's printed_in has it: "blb" */
  code: string;
  /** "Bloomburrow" */
  name: string;
  /** The code of the set it came out with, listed before it: "blb" for
   * Bloomburrow Commander. null for most. */
  belongs_to: string | null;
}

export interface SearchFile {
  /** The expansions and core sets first, then the others, each newest
   * first, but a set that belongs to another right after it */
  sets: SearchSet[];
  /** Sorted by name */
  cards: SearchRow[];
}

/**
 * Loads the search file, 1.8 MB as the server sends it compressed. Not
 * kept in memory once used: it changes every day, and a lesson has no
 * need of it. Fails offline if it was never loaded.
 */
export function loadSearchFile(): Promise<SearchFile> {
  return loadDataFile('search');
}

/** Every full name a card may be entered by, its name in the app first */
export function namesOf(row: SearchRow): string[] {
  return [row[1], ...row[9]];
}

/** What the card list sorts a card by, from its row */
export function sortFieldsOf(row: SearchRow): SortFields {
  const [, name, colors, mana_value, , , first_printed, edhrec_rank] = row;
  return { name, colors, mana_value, first_printed, edhrec_rank };
}
