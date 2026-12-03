import { expect, test } from 'vitest';

import { type Played } from './cards';
import { newList } from './customLists';
import {
  cycleType,
  describe,
  FILTER_LIST_SIZE,
  type Filters,
  isFilterList,
  isSavedList,
  listIds,
  listRows,
  matchCount,
  matches,
  newFilters,
  toggle,
} from './filterLists';
import { type SearchRow } from './search';

/** A row of the search file, with what a test doesn't set left plain */
function row(
  name: string,
  {
    colors = '',
    manaValue = 1,
    typeLine = 'Instant',
    legalIn = ['pauper', 'modern'],
    edhrec = null,
    played = {},
  }: {
    colors?: string;
    manaValue?: number;
    typeLine?: string;
    legalIn?: string[];
    edhrec?: number | null;
    played?: Record<string, Played>;
  } = {},
): SearchRow {
  return [name, name, colors, manaValue, typeLine, legalIn, null, edhrec, played];
}

/** Every card, with the filters given and none of the others */
function only(filters: Partial<Filters>): Filters {
  return { ...newFilters(null), ...filters };
}

const names = (rows: SearchRow[]) => rows.map(([, name]) => name);

test("a meta source takes only the cards its format's count has", () => {
  const played = row('Counterspell', { played: { pauper: [3, 40] } });
  const unplayed = row('Opt');
  const filters = only({ source: 'meta', format: 'pauper' });
  expect(matches(played, filters)).toBe(true);
  expect(matches(unplayed, filters)).toBe(false);
  expect(matches(played, { ...filters, format: 'modern' })).toBe(false);
});

test('a legal source takes the cards legal in its format', () => {
  const card = row('Opt', { legalIn: ['modern'] });
  expect(matches(card, only({ source: 'legal', format: 'modern' }))).toBe(true);
  expect(matches(card, only({ source: 'legal', format: 'pauper' }))).toBe(false);
});

test('every card takes them all', () => {
  expect(matches(row('Opt', { legalIn: [] }), newFilters(null))).toBe(true);
});

test('a card shows when it has any chosen color', () => {
  const filters = only({ colors: ['U', 'R'] });
  expect(matches(row('Opt', { colors: 'U' }), filters)).toBe(true);
  expect(matches(row('Lightning Bolt', { colors: 'R' }), filters)).toBe(true);
  expect(matches(row('Fire // Ice', { colors: 'UR' }), filters)).toBe(true);
  expect(matches(row('Lightning Helix', { colors: 'RW' }), filters)).toBe(true);
  expect(matches(row('Swords to Plowshares', { colors: 'W' }), filters)).toBe(false);
  expect(matches(row('Ornithopter'), filters)).toBe(false);
});

test('colorless takes only cards with no color', () => {
  const filters = only({ colors: ['C'] });
  expect(matches(row('Ornithopter'), filters)).toBe(true);
  expect(matches(row('Opt', { colors: 'U' }), filters)).toBe(false);
  expect(matches(row('Opt', { colors: 'U' }), only({ colors: ['C', 'U'] }))).toBe(true);
});

test("a card shows when its front has any chosen type, before the type line's dash", () => {
  const filters = only({ types: ['creature'] });
  expect(matches(row('Myr Enforcer', { typeLine: 'Artifact Creature — Myr' }), filters)).toBe(true);
  expect(
    matches(
      row('Myr Enforcer', { typeLine: 'Artifact Creature — Myr' }),
      only({ types: ['artifact'] }),
    ),
  ).toBe(true);
  expect(matches(row('Opt'), filters)).toBe(false);
  // A creature type isn't a card type, though Land is the name of one
  expect(
    matches(row('Tarmogoyf', { typeLine: 'Creature — Lhurgoyf' }), only({ types: ['land'] })),
  ).toBe(false);
});

test('a card with a type left out never shows', () => {
  const noncreature = only({ types: ['artifact'], typesLeftOut: ['creature'] });
  const myr = row('Myr Enforcer', { typeLine: 'Artifact Creature — Myr' });
  expect(matches(myr, noncreature)).toBe(false);
  expect(matches(row('Prophetic Prism', { typeLine: 'Artifact' }), noncreature)).toBe(true);
  // With no type chosen, every other card shows
  expect(matches(row('Opt'), only({ typesLeftOut: ['creature'] }))).toBe(true);
  expect(matches(myr, only({ typesLeftOut: ['creature'] }))).toBe(false);
});

test('tapping a type chooses it, then leaves it out, then neither', () => {
  const none = { types: [], typesLeftOut: [] };
  const chosen = cycleType(none, 'land');
  expect(chosen).toEqual({ types: ['land'], typesLeftOut: [] });
  const leftOut = cycleType(chosen, 'land');
  expect(leftOut).toEqual({ types: [], typesLeftOut: ['land'] });
  expect(cycleType(leftOut, 'land')).toEqual(none);
  // In the order of the types, whatever order they were tapped in
  expect(cycleType({ types: ['land'], typesLeftOut: [] }, 'creature')).toEqual({
    types: ['creature', 'land'],
    typesLeftOut: [],
  });
  expect(cycleType({ types: ['creature'], typesLeftOut: ['land'] }, 'creature')).toEqual({
    types: [],
    typesLeftOut: ['creature', 'land'],
  });
});

test('a card shows when it has any chosen mana value, the last taking the larger ones', () => {
  const filters = only({ manaValues: [0, 7] });
  expect(matches(row('Ornithopter', { manaValue: 0 }), filters)).toBe(true);
  expect(matches(row('Emrakul', { manaValue: 15 }), filters)).toBe(true);
  expect(matches(row('Opt', { manaValue: 1 }), filters)).toBe(false);
});

test('a format list goes by its count, then the cards it never counted by EDHREC rank', () => {
  const rows = [
    row('A', { edhrec: 1 }),
    row('B', { edhrec: null }),
    row('C', { edhrec: 5, played: { pauper: [2, 10] } }),
    row('D', { edhrec: 9, played: { pauper: [1, 20] } }),
    row('E', { edhrec: 3 }),
  ];
  expect(names(listRows(rows, only({ source: 'legal', format: 'pauper' })))).toEqual([
    'D',
    'C',
    'A',
    'E',
    'B',
  ]);
  expect(names(listRows(rows, only({ source: 'meta', format: 'pauper' })))).toEqual(['D', 'C']);
});

test('every card goes by EDHREC rank, unranked last, in the order given among equals', () => {
  const rows = [
    row('A'),
    row('B', { edhrec: 7, played: { pauper: [1, 20] } }),
    row('C', { edhrec: 2 }),
    row('D'),
  ];
  expect(names(listRows(rows, newFilters(null)))).toEqual(['C', 'B', 'A', 'D']);
});

test('a list has its first FILTER_LIST_SIZE cards, and the count all of them', () => {
  const rows = Array.from({ length: FILTER_LIST_SIZE + 5 }, (_, i) =>
    row(`Card ${i}`, { edhrec: FILTER_LIST_SIZE + 5 - i }),
  );
  const ids = listIds(rows, newFilters(null));
  expect(ids).toHaveLength(FILTER_LIST_SIZE);
  expect(ids[0]).toBe(`Card ${FILTER_LIST_SIZE + 4}`);
  expect(matchCount(rows, newFilters(null))).toBe(FILTER_LIST_SIZE + 5);
  expect(matchCount(rows, only({ colors: ['U'] }))).toBe(0);
});

test('a list is named after its filters', () => {
  expect(describe({ ...newFilters('pauper'), colors: ['U'], types: ['instant'] })).toBe(
    'Pauper blue instants',
  );
  expect(
    describe({
      source: 'legal',
      format: 'pioneer',
      colors: ['W', 'U', 'B'],
      types: ['creature', 'sorcery'],
      typesLeftOut: [],
      manaValues: [],
    }),
  ).toBe('Pioneer-legal white, blue or black creatures or sorceries');
  expect(describe({ ...newFilters('modern'), manaValues: [0, 1, 7] })).toBe(
    'Modern cards, mana value 0, 1 or 7+',
  );
  expect(describe(newFilters(null))).toBe('Every card');
  expect(describe(only({ manaValues: [2] }))).toBe('Every card, mana value 2');
  expect(describe(only({ colors: ['C'], types: ['artifact'] }))).toBe('Colorless artifacts');
  expect(describe({ ...newFilters('pauper'), typesLeftOut: ['creature', 'land'] })).toBe(
    'Pauper noncreature, nonland cards',
  );
});

test('tapping a value takes it out or puts it in, in the order of all values', () => {
  expect(toggle(['W', 'U', 'B'], ['B'], 'W')).toEqual(['W', 'B']);
  expect(toggle(['W', 'U', 'B'], ['W', 'B'], 'W')).toEqual(['B']);
});

test('a filter list read back from storage is told from a list of cards', () => {
  const filterList = { id: 'a', name: 'Pauper blue', filters: newFilters('pauper') };
  const cardList = newList('Burn');
  expect(isFilterList(filterList)).toBe(true);
  expect(isFilterList(cardList)).toBe(false);
  expect(isSavedList(filterList)).toBe(true);
  expect(isSavedList(cardList)).toBe(true);
  expect(isSavedList({ id: 'b', name: 'Broken', filters: { source: 'nowhere' } })).toBe(false);
  // Saved before types could be left out
  const older: Record<string, unknown> = { ...newFilters('pauper') };
  delete older.typesLeftOut;
  expect(isFilterList({ ...filterList, filters: older })).toBe(false);
  expect(isSavedList(null)).toBe(false);
});
