// The orders the card list can show a list's cards in, chosen with the
// sort button in its bar. Only how the list is seen: lessons pick their
// cards by progress, whatever the order here. A card that joins the list
// later takes its place by the order, as the list is sorted each time
// it is shown.
// No React and no browser storage in here, so it can be tested alone.

import { type Card } from './cards';

export type CardSort = 'played' | 'commander' | 'newest' | 'name' | 'cost' | 'color';

/**
 * A format's most played cards: its file's order, the most played first,
 * unless the player chose another. One order for all of them, kept as
 * the format, size, colors or types change.
 */
export const META_SORTS: readonly CardSort[] = ['played', 'newest', 'name', 'cost', 'color'];
export const FIRST_META_SORT: CardSort = 'played';

/**
 * A list of the player's: its cards come from many formats, so how much
 * they are played is EDHREC's rank, Commander's. A to Z unless the player
 * chose another: each list keeps its own.
 */
export const OWN_SORTS: readonly CardSort[] = ['commander', 'newest', 'name', 'cost', 'color'];
export const FIRST_OWN_SORT: CardSort = 'name';

/** As the sort button's rows and the line under the list's name say them */
export const SORT_NAMES: Record<CardSort, string> = {
  played: 'Most played',
  commander: 'Most played in Commander',
  newest: 'Newest first',
  name: 'A to Z',
  cost: 'Cost',
  color: 'Color',
};

/**
 * What the orders read of a card: a whole card has it, and so has its
 * row in the search file (see sortFields in loadedCards.ts)
 */
export type SortFields = Pick<
  Card,
  'name' | 'colors' | 'mana_value' | 'first_printed' | 'edhrec_rank'
>;

/** The order saved for a list, if it is one of `sorts`; `first` otherwise */
export function readSort(saved: unknown, sorts: readonly CardSort[], first: CardSort): CardSort {
  return sorts.find((sort) => sort === saved) ?? first;
}

/**
 * The items in this order, by what fieldsOf gives for each. 'played'
 * keeps the order given: a format's file has its cards most played
 * first. Items with no fields go last, in the order given.
 */
export function sortBy<T>(
  items: readonly T[],
  sort: CardSort,
  fieldsOf: (item: T) => SortFields | null | undefined,
): T[] {
  if (sort === 'played') return [...items];
  const known: { item: T; fields: SortFields }[] = [];
  const unknown: T[] = [];
  for (const item of items) {
    const fields = fieldsOf(item);
    if (fields === null || fields === undefined) unknown.push(item);
    else known.push({ item, fields });
  }
  known.sort((a, b) => compare(sort, a.fields, b.fields));
  return [...known.map((each) => each.item), ...unknown];
}

/** Names in the order of a dictionary: "Æther Vial" with the A's, capitals beside the small letters */
const byName = new Intl.Collator('en').compare;

/** Before 0 when a goes first. Ties go by name. */
function compare(sort: CardSort, a: SortFields, b: SortFields): number {
  switch (sort) {
    case 'played':
      return 0;
    case 'commander':
      return byNumber(a.edhrec_rank, b.edhrec_rank) || byName(a.name, b.name);
    case 'newest':
      return byDate(b.first_printed, a.first_printed) || byName(a.name, b.name);
    case 'name':
      return byName(a.name, b.name);
    case 'cost':
      return a.mana_value - b.mana_value || byName(a.name, b.name);
    case 'color':
      return (
        colorGroup(a.colors) - colorGroup(b.colors) ||
        a.mana_value - b.mana_value ||
        byName(a.name, b.name)
      );
  }
}

/**
 * The earlier first: dates as "2003-07-28" sort as text, and a missing
 * one, as "", before every date: last when the newest go first
 */
function byDate(a: string | null, b: string | null): number {
  const [x, y] = [a ?? '', b ?? ''];
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The smaller first, a missing one last */
function byNumber(a: number | null, b: number | null): number {
  if (a === null || b === null) return (a === null ? 1 : 0) - (b === null ? 1 : 0);
  return a - b;
}

/**
 * Where a card's colors sort, as a binder of cards is often kept: white,
 * blue, black, red and green, then every card of two colors or more,
 * then the colorless ones, lands among them
 */
function colorGroup(colors: string): number {
  if (colors === '') return 6;
  if (colors.length > 1) return 5;
  return 'WUBRG'.indexOf(colors);
}
