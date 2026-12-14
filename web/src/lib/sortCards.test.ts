import { expect, test } from 'vitest';

import { FIRST_OWN_SORT, OWN_SORTS, readSort, sortBy, type SortFields } from './sortCards';

/** A card with what the orders read; the rest as a cheap common card */
function card(name: string, fields: Partial<SortFields> = {}): SortFields {
  return {
    name,
    colors: 'R',
    mana_value: 1,
    first_printed: '2000-01-01',
    edhrec_rank: 1000,
    ...fields,
  };
}

const names = (cards: readonly SortFields[]) => cards.map((each) => each.name);
const self = (each: SortFields) => each;

test('most played keeps the order given: the format file has them so', () => {
  const cards = [card('Opt'), card('Brainstorm'), card('Counterspell')];
  expect(names(sortBy(cards, 'played', self))).toEqual(['Opt', 'Brainstorm', 'Counterspell']);
});

test('A to Z goes by the letters, accents and capitals as a dictionary has them', () => {
  const cards = [
    card('Opt'),
    card('Æther Vial'),
    card('ancestral recall'),
    card('Lórien Revealed'),
  ];
  expect(names(sortBy(cards, 'name', self))).toEqual([
    'Æther Vial',
    'ancestral recall',
    'Lórien Revealed',
    'Opt',
  ]);
});

test("Commander's most played go by EDHREC rank, cards with none last", () => {
  const cards = [
    card('Unranked', { edhrec_rank: null }),
    card('Sol Ring', { edhrec_rank: 1 }),
    card('Arcane Signet', { edhrec_rank: 2 }),
  ];
  expect(names(sortBy(cards, 'commander', self))).toEqual([
    'Sol Ring',
    'Arcane Signet',
    'Unranked',
  ]);
});

test('newest first goes by the first printing, cards with none last, then by name', () => {
  const cards = [
    card('Undated', { first_printed: null }),
    card('Old', { first_printed: '1993-08-05' }),
    card('New B', { first_printed: '2026-11-14' }),
    card('New A', { first_printed: '2026-11-14' }),
  ];
  expect(names(sortBy(cards, 'newest', self))).toEqual(['New A', 'New B', 'Old', 'Undated']);
});

test('cost goes from the cheapest, then by name', () => {
  const cards = [
    card('Fireball', { mana_value: 1 }),
    card('Inferno', { mana_value: 6 }),
    card('Land', { mana_value: 0 }),
    card('Bolt', { mana_value: 1 }),
  ];
  expect(names(sortBy(cards, 'cost', self))).toEqual(['Land', 'Bolt', 'Fireball', 'Inferno']);
});

test('color goes white, blue, black, red, green, then several colors, then none; each by cost', () => {
  const cards = [
    card('Colorless', { colors: '' }),
    card('Gold', { colors: 'UR' }),
    card('Green', { colors: 'G' }),
    card('Red 2', { colors: 'R', mana_value: 2 }),
    card('Red 1', { colors: 'R', mana_value: 1 }),
    card('Black', { colors: 'B' }),
    card('Blue', { colors: 'U' }),
    card('White', { colors: 'W' }),
  ];
  expect(names(sortBy(cards, 'color', self))).toEqual([
    'White',
    'Blue',
    'Black',
    'Red 1',
    'Red 2',
    'Green',
    'Gold',
    'Colorless',
  ]);
});

test('items with nothing to sort by go last, in the order given', () => {
  const fields = new Map([
    ['b', card('Bolt')],
    ['a', card('Abrade')],
  ]);
  expect(sortBy(['x', 'b', 'y', 'a'], 'name', (id) => fields.get(id))).toEqual([
    'a',
    'b',
    'x',
    'y',
  ]);
});

test("an order saved that the list doesn't offer gives its first", () => {
  expect(readSort('cost', OWN_SORTS, FIRST_OWN_SORT)).toBe('cost');
  expect(readSort('played', OWN_SORTS, FIRST_OWN_SORT)).toBe('name');
  expect(readSort(undefined, OWN_SORTS, FIRST_OWN_SORT)).toBe('name');
});
