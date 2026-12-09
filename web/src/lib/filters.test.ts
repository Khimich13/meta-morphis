import { expect, test } from 'vitest';

import {
  type ColorChoice,
  colorsSummary,
  cycleColor,
  cycleType,
  describe,
  type Filters,
  manaValuesSummary,
  matchCount,
  matches,
  matchingIds,
  newFilters,
  toggle,
  typesSummary,
} from './filters';
import { type SearchRow } from './search';

/** A row of the search file, with what a test doesn't set left plain */
function row(
  name: string,
  {
    colors = '',
    manaValue = 1,
    typeLine = 'Instant',
    legalIn = ['pauper', 'modern'],
  }: {
    colors?: string;
    manaValue?: number;
    typeLine?: string;
    legalIn?: string[];
  } = {},
): SearchRow {
  return [name, name, colors, manaValue, typeLine, legalIn, null, null, {}];
}

/** Every card, with the filters given and none of the others */
function only(filters: Partial<Filters>): Filters {
  return { ...newFilters(null), ...filters };
}

test('a format takes the cards legal in it', () => {
  const card = row('Opt', { legalIn: ['modern'] });
  expect(matches(card, only({ format: 'modern' }))).toBe(true);
  expect(matches(card, only({ format: 'pauper' }))).toBe(false);
});

test('any format takes them all', () => {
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

test('a card with a color left out never shows', () => {
  const nonblue = only({ colorsLeftOut: ['U'] });
  expect(matches(row('Lightning Bolt', { colors: 'R' }), nonblue)).toBe(true);
  expect(matches(row('Fire // Ice', { colors: 'UR' }), nonblue)).toBe(false);
  expect(matches(row('Ornithopter'), nonblue)).toBe(true);
  // Red, but not blue too
  const redNonblue = only({ colors: ['R'], colorsLeftOut: ['U'] });
  expect(matches(row('Lightning Bolt', { colors: 'R' }), redNonblue)).toBe(true);
  expect(matches(row('Fire // Ice', { colors: 'UR' }), redNonblue)).toBe(false);
  // Colorless left out leaves the colored cards
  const colored = only({ colorsLeftOut: ['C'] });
  expect(matches(row('Ornithopter'), colored)).toBe(false);
  expect(matches(row('Opt', { colors: 'U' }), colored)).toBe(true);
});

test('tapping a color chooses it, then leaves it out, then neither', () => {
  const none = { colors: [], colorsLeftOut: [] };
  const chosen = cycleColor(none, 'U');
  expect(chosen).toEqual({ colors: ['U'], colorsLeftOut: [] });
  const leftOut = cycleColor(chosen, 'U');
  expect(leftOut).toEqual({ colors: [], colorsLeftOut: ['U'] });
  expect(cycleColor(leftOut, 'U')).toEqual(none);
  // In the order of the colors, whatever order they were tapped in
  expect(cycleColor({ colors: ['G'], colorsLeftOut: [] }, 'W')).toEqual({
    colors: ['W', 'G'],
    colorsLeftOut: [],
  });
});

test('the colors dropdown sums up the colors chosen and left out', () => {
  const summary = (choice: Partial<ColorChoice>) =>
    colorsSummary({ colors: [], colorsLeftOut: [], ...choice });
  expect(summary({})).toBe('Any');
  expect(summary({ colors: ['U'] })).toBe('Blue');
  expect(summary({ colors: ['W', 'B', 'C'] })).toBe('White, black or colorless');
  expect(summary({ colors: ['R'], colorsLeftOut: ['U'] })).toBe('Red, nonblue');
  expect(summary({ colorsLeftOut: ['C'] })).toBe('Colored');
});

test('the types dropdown sums up the types chosen', () => {
  expect(typesSummary({ types: [], typesLeftOut: [] })).toBe('Any');
  expect(typesSummary({ types: ['instant', 'sorcery'], typesLeftOut: [] })).toBe(
    'Instants or sorceries',
  );
  expect(typesSummary({ types: ['artifact'], typesLeftOut: ['creature'] })).toBe(
    'Noncreature artifacts',
  );
  expect(typesSummary({ types: [], typesLeftOut: ['creature', 'land'] })).toBe(
    'Noncreature, nonland cards',
  );
});

test('the mana value dropdown sums up the values chosen, the last as "or more"', () => {
  expect(manaValuesSummary([])).toBe('Any');
  expect(manaValuesSummary([2])).toBe('2');
  expect(manaValuesSummary([0, 1, 7])).toBe('0, 1 or 7+');
});

test('a card shows when it has any chosen mana value, the last taking the larger ones', () => {
  const filters = only({ manaValues: [0, 7] });
  expect(matches(row('Ornithopter', { manaValue: 0 }), filters)).toBe(true);
  expect(matches(row('Emrakul', { manaValue: 15 }), filters)).toBe(true);
  expect(matches(row('Opt', { manaValue: 1 }), filters)).toBe(false);
});

test('every match is added, in the order given, and the count is of them all', () => {
  const rows = Array.from({ length: 300 }, (_, i) => row(`Card ${i}`));
  const ids = matchingIds(rows, newFilters(null));
  expect(ids).toHaveLength(300);
  expect(ids[0]).toBe('Card 0');
  expect(matchingIds(rows, only({ colors: ['U'] }))).toEqual([]);
  expect(matchCount(rows, newFilters(null))).toBe(300);
  expect(matchCount(rows, only({ colors: ['U'] }))).toBe(0);
});

test('a list is named after its filters', () => {
  expect(describe({ ...newFilters('pauper'), colors: ['U'], types: ['instant'] })).toBe(
    'Pauper-legal blue instants',
  );
  expect(
    describe({
      format: 'pioneer',
      colors: ['W', 'U', 'B'],
      colorsLeftOut: [],
      types: ['creature', 'sorcery'],
      typesLeftOut: [],
      manaValues: [],
    }),
  ).toBe('Pioneer-legal white, blue or black creatures or sorceries');
  expect(describe({ ...newFilters('modern'), manaValues: [0, 1, 7] })).toBe(
    'Modern-legal cards, mana value 0, 1 or 7+',
  );
  expect(describe(newFilters(null))).toBe('Every card');
  expect(describe(only({ manaValues: [2] }))).toBe('Every card, mana value 2');
  expect(describe(only({ colors: ['C'], types: ['artifact'] }))).toBe('Colorless artifacts');
  expect(describe({ ...newFilters('pauper'), typesLeftOut: ['creature', 'land'] })).toBe(
    'Pauper-legal noncreature, nonland cards',
  );
  expect(describe(only({ colorsLeftOut: ['U'], typesLeftOut: ['land'] }))).toBe(
    'Nonblue, nonland cards',
  );
  expect(describe(only({ colorsLeftOut: ['C'], types: ['artifact'] }))).toBe('Colored artifacts');
});

test('tapping a value takes it out or puts it in, in the order of all values', () => {
  expect(toggle(['W', 'U', 'B'], ['B'], 'W')).toEqual(['W', 'B']);
  expect(toggle(['W', 'U', 'B'], ['W', 'B'], 'W')).toEqual(['B']);
});
