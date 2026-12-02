// The shape of web/public/data/search.json: a short row for every card in
// data/cards/, for lists made from filters - what they pick and order
// cards by (see filterLists.ts).
// Mirrors SearchFile, SearchRow and Played in meta_morphis/export_search.py:
// change them together. tests/test_web_shapes.py fails when their fields
// differ.

import { loadDataFile } from './cards';

/** How much one format plays one card, from the format's count of its decks */
export type Played = [
  /**
   * Its place in the count, 1 for the most played. A place may be
   * skipped, by a name in the count that is no card.
   */
  rank: number,
  /**
   * The share of decks that play it, in percent: 45.2. Null for a format
   * ranked by EDHREC (Commander), which counts no decks.
   */
  percent: number | null,
];

/**
 * One card, as an array rather than an object, so the field names aren't
 * repeated on 32,000 cards
 */
export type SearchRow = [
  oracle_id: string,
  /** As in the every-card files */
  name: string,
  /**
   * The card's own colors, not its color identity, as letters in WUBRG
   * order: "UR" on Fire // Ice, "" on a colorless card. A double-faced
   * card's are its front's: Westvale Abbey is colorless.
   */
  colors: string,
  /** Both halves added up on a split card, the front's on a double-faced card */
  mana_value: number,
  /** The front's whole type line: "Legendary Creature — Goblin Warrior" */
  type_line: string,
  /** The formats it is legal in, of those the app teaches */
  legal_in: string[],
  /**
   * The day it was first printed, e.g. "1993-08-05"; a day still to come
   * on a card being previewed. Null if Scryfall gives no day.
   */
  first_printed: string | null,
  /** EDHREC's rank: 1 for the most played in Commander. Null if unranked. */
  edhrec_rank: number | null,
  /** How much each format plays it, only the formats that do: {} for most cards */
  played: Record<string, Played>,
];

export interface SearchFile {
  /** Sorted by name */
  cards: SearchRow[];
}

/**
 * Loads the search file, 1.5 MB as the server sends it compressed. Not
 * kept in memory once used: it changes every day, and a lesson has no
 * need of it. Fails offline if it was never loaded.
 */
export function loadSearchFile(): Promise<SearchFile> {
  return loadDataFile('search');
}
