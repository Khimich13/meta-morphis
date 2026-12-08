// The shape of web/public/data/search.json: a short row for every card in
// data/cards/, for the filters that add cards to the player's lists -
// what they pick and order cards by (see filters.ts) - and the names of a
// big list's cards on its edit screen.
// Mirrors SearchFile and SearchRow in meta_morphis/export_search.py:
// change them together. tests/test_web_shapes.py fails when their fields
// differ.

import { loadDataFile, type Played } from './cards';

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
