import { expect, test } from 'vitest';

import {
  type Color,
  type ColorField,
  colorsSummary,
  cycleColor,
  cycleFormat,
  cycleType,
  describe,
  type Filters,
  findSets,
  findTypeLineWords,
  releasePlaces,
  formatsSummary,
  manaValuesSummary,
  matchCount,
  raritiesSummary,
  rarityLabel,
  matches,
  matchingIds,
  newFilters,
  setCounts,
  setLabel,
  setsSummary,
  toggle,
  toggleSet,
  toggleTypeLineWord,
  type TypeLineWord,
  typeLineWordCounts,
  typeLineWords,
  typeLineWordsOf,
  type TypeField,
  TYPES,
  typesSummary,
} from './filters';
import { type SearchRow, type SearchSet } from './search';

/** A row of the search file, with what a test doesn't set left plain */
function row(
  name: string,
  {
    colors = '',
    manaValue = 1,
    typeLine = 'Instant',
    legalIn = ['pauper', 'modern'],
    printedIn = [],
    rarities = printedIn.map(() => 'c'),
  }: {
    colors?: string;
    manaValue?: number;
    typeLine?: string;
    legalIn?: string[];
    printedIn?: string[];
    /** The card's in each set of printedIn: common in all of them unless given */
    rarities?: string[];
  } = {},
): SearchRow {
  return [
    name,
    name,
    colors,
    manaValue,
    typeLine,
    legalIn,
    null,
    null,
    {},
    [],
    printedIn,
    rarities,
  ];
}

/** Every card, with the filters given and none of the others */
function only(filters: Partial<Filters>): Filters {
  return { ...newFilters(null), ...filters };
}

/** A Colors field, its colors as the search file writes them: field('R', 'U') is red, nonblue */
function field(colors: string, leftOut = ''): ColorField {
  return { colors: [...colors] as Color[], colorsLeftOut: [...leftOut] as Color[] };
}

/** A Types field, its types by name: typeField('artifact', 'creature') is noncreature artifacts */
function typeField(chosen: string, leftOut = ''): TypeField {
  const read = (words: string) => TYPES.filter((type) => words.split(' ').includes(type));
  return { types: read(chosen), typesLeftOut: read(leftOut) };
}

/** These Types fields: types('artifact creature', 'land') is artifact creatures, or lands */
function types(...fields: (string | TypeField)[]): Pick<Filters, 'typeFields'> {
  return { typeFields: fields.map((each) => (typeof each === 'string' ? typeField(each) : each)) };
}

/** Filters with these Colors fields and nothing else: colors('UR', 'G') is blue-red, or green */
function colors(...fields: (string | ColorField)[]): Filters {
  return only({
    colorFields: fields.map((each) => (typeof each === 'string' ? field(each) : each)),
  });
}

test('a card shows when it is legal in any chosen format', () => {
  const card = row('Opt', { legalIn: ['modern'] });
  expect(matches(card, only({ formats: ['modern'] }))).toBe(true);
  expect(matches(card, only({ formats: ['pauper'] }))).toBe(false);
  expect(matches(card, only({ formats: ['pauper', 'modern'] }))).toBe(true);
});

test('a card legal in a format left out never shows', () => {
  const card = row('Opt', { legalIn: ['modern', 'pioneer'] });
  expect(matches(card, only({ formatsLeftOut: ['standard'] }))).toBe(true);
  expect(matches(card, only({ formatsLeftOut: ['pioneer'] }))).toBe(false);
  expect(matches(card, only({ formats: ['modern'], formatsLeftOut: ['pioneer'] }))).toBe(false);
});

test('tapping a format chooses it, then leaves it out, then neither', () => {
  const all = ['modern', 'pauper', 'standard'];
  const none = { formats: [], formatsLeftOut: [] };
  const chosen = cycleFormat(none, all, 'standard');
  expect(chosen).toEqual({ formats: ['standard'], formatsLeftOut: [] });
  const leftOut = cycleFormat(chosen, all, 'standard');
  expect(leftOut).toEqual({ formats: [], formatsLeftOut: ['standard'] });
  expect(cycleFormat(leftOut, all, 'standard')).toEqual(none);
  // In the order of all, whatever order they were tapped in
  expect(cycleFormat(chosen, all, 'modern').formats).toEqual(['modern', 'standard']);
});

test('the formats dropdown sums up the formats chosen and left out', () => {
  expect(formatsSummary({ formats: [], formatsLeftOut: [] })).toBe('Any');
  expect(formatsSummary({ formats: ['modern', 'pauper'], formatsLeftOut: [] })).toBe(
    'Modern or Pauper',
  );
  expect(formatsSummary({ formats: ['modern'], formatsLeftOut: ['standard'] })).toBe(
    'Modern, not in Standard',
  );
  expect(formatsSummary({ formats: [], formatsLeftOut: ['standard'] })).toBe('Not in Standard');
});

test('any format takes them all', () => {
  expect(matches(row('Opt', { legalIn: [] }), newFilters(null))).toBe(true);
});

test('a card shows when it has every color chosen in a field', () => {
  const blueRed = colors('UR');
  expect(matches(row('Fire // Ice', { colors: 'UR' }), blueRed)).toBe(true);
  expect(matches(row('Expansion // Explosion', { colors: 'UR' }), colors('R'))).toBe(true);
  // Other colors too, unless left out
  expect(matches(row('Crackling Drake', { colors: 'UBR' }), blueRed)).toBe(true);
  expect(matches(row('Crackling Drake', { colors: 'UBR' }), colors(field('UR', 'B')))).toBe(false);
  expect(matches(row('Opt', { colors: 'U' }), blueRed)).toBe(false);
  expect(matches(row('Ornithopter'), blueRed)).toBe(false);
});

test('a card shows when it fits any of the Colors fields', () => {
  const blueRedOrGreen = colors('UR', 'G');
  expect(matches(row('Fire // Ice', { colors: 'UR' }), blueRedOrGreen)).toBe(true);
  expect(matches(row('Llanowar Elves', { colors: 'G' }), blueRedOrGreen)).toBe(true);
  expect(matches(row('Opt', { colors: 'U' }), blueRedOrGreen)).toBe(false);
  // Blue or red, as one field took before
  const blueOrRed = colors('U', 'R');
  expect(matches(row('Opt', { colors: 'U' }), blueOrRed)).toBe(true);
  expect(matches(row('Lightning Bolt', { colors: 'R' }), blueOrRed)).toBe(true);
  expect(matches(row('Swords to Plowshares', { colors: 'W' }), blueOrRed)).toBe(false);
  // An added field with nothing chosen counts for nothing
  expect(matches(row('Swords to Plowshares', { colors: 'W' }), colors('U', ''))).toBe(false);
  expect(matches(row('Swords to Plowshares', { colors: 'W' }), colors(''))).toBe(true);
});

test('colorless takes only cards with no color', () => {
  expect(matches(row('Ornithopter'), colors('C'))).toBe(true);
  expect(matches(row('Opt', { colors: 'U' }), colors('C'))).toBe(false);
  expect(matches(row('Opt', { colors: 'U' }), colors('C', 'U'))).toBe(true);
});

test("a card shows when its front has every type chosen in a field, before the type line's dash", () => {
  const myr = row('Myr Enforcer', { typeLine: 'Artifact Creature — Myr' });
  expect(matches(myr, only(types('creature')))).toBe(true);
  expect(matches(myr, only(types('artifact')))).toBe(true);
  expect(matches(myr, only(types('artifact creature')))).toBe(true);
  expect(
    matches(row('Ornithopter', { typeLine: 'Artifact' }), only(types('artifact creature'))),
  ).toBe(false);
  expect(matches(row('Opt'), only(types('creature')))).toBe(false);
  // A creature type isn't a card type, though Land is the name of one
  expect(matches(row('Tarmogoyf', { typeLine: 'Creature — Lhurgoyf' }), only(types('land')))).toBe(
    false,
  );
});

test('a card shows when it fits any of the Types fields', () => {
  const instantsOrSorceries = only(types('instant', 'sorcery'));
  expect(matches(row('Opt'), instantsOrSorceries)).toBe(true);
  expect(matches(row('Duress', { typeLine: 'Sorcery' }), instantsOrSorceries)).toBe(true);
  expect(matches(row('Ornithopter', { typeLine: 'Artifact' }), instantsOrSorceries)).toBe(false);
  // An added field with nothing chosen counts for nothing
  expect(matches(row('Ornithopter', { typeLine: 'Artifact' }), only(types('instant', '')))).toBe(
    false,
  );
  expect(matches(row('Ornithopter', { typeLine: 'Artifact' }), only(types('')))).toBe(true);
});

test("a card's types are its front's, as it is in hand", () => {
  // A spell with a land on its back isn't a land
  const call = row("Emeria's Call", { typeLine: 'Sorcery // Land' });
  expect(matches(call, only(types('sorcery')))).toBe(true);
  expect(matches(call, only(types('land')))).toBe(false);
  expect(matches(call, only(types(typeField('', 'land'))))).toBe(true);
  // An Adventure card is a creature, not an instant
  const giant = row('Bonecrusher Giant', { typeLine: 'Creature — Giant // Instant — Adventure' });
  expect(matches(giant, only(types('creature')))).toBe(true);
  expect(matches(giant, only(types('instant')))).toBe(false);
});

test('a card with a type left out never shows', () => {
  const noncreature = only(types(typeField('artifact', 'creature')));
  const myr = row('Myr Enforcer', { typeLine: 'Artifact Creature — Myr' });
  expect(matches(myr, noncreature)).toBe(false);
  expect(matches(row('Prophetic Prism', { typeLine: 'Artifact' }), noncreature)).toBe(true);
  // With no type chosen, every other card shows
  expect(matches(row('Opt'), only(types(typeField('', 'creature'))))).toBe(true);
  expect(matches(myr, only(types(typeField('', 'creature'))))).toBe(false);
});

test('tapping a type chooses it, then leaves it out, then neither', () => {
  const none = typeField('');
  const chosen = cycleType(none, 'land');
  expect(chosen).toEqual(typeField('land'));
  const leftOut = cycleType(chosen, 'land');
  expect(leftOut).toEqual(typeField('', 'land'));
  expect(cycleType(leftOut, 'land')).toEqual(none);
  // In the order of the types, whatever order they were tapped in
  expect(cycleType(typeField('land'), 'creature')).toEqual(typeField('creature land'));
  expect(cycleType(typeField('creature', 'land'), 'creature')).toEqual(
    typeField('', 'creature land'),
  );
});

test('no card is an instant or a sorcery and of another type, so choosing one takes out the other', () => {
  expect(cycleType(typeField('artifact creature'), 'instant')).toEqual(typeField('instant'));
  expect(cycleType(typeField('instant'), 'sorcery')).toEqual(typeField('sorcery'));
  expect(cycleType(typeField('sorcery'), 'land')).toEqual(typeField('land'));
  // But Kindred: "Kindred Instant — Elf"
  expect(cycleType(typeField('kindred'), 'instant')).toEqual(typeField('instant kindred'));
  expect(cycleType(typeField('instant'), 'kindred')).toEqual(typeField('instant kindred'));
  // Left out, they can stay together: an instant is noncreature
  expect(cycleType(typeField('', 'creature'), 'instant')).toEqual(typeField('instant', 'creature'));
});

test('a card with a color left out never shows', () => {
  const nonblue = colors(field('', 'U'));
  expect(matches(row('Lightning Bolt', { colors: 'R' }), nonblue)).toBe(true);
  expect(matches(row('Fire // Ice', { colors: 'UR' }), nonblue)).toBe(false);
  expect(matches(row('Ornithopter'), nonblue)).toBe(true);
  // Red, but not blue too
  const redNonblue = colors(field('R', 'U'));
  expect(matches(row('Lightning Bolt', { colors: 'R' }), redNonblue)).toBe(true);
  expect(matches(row('Fire // Ice', { colors: 'UR' }), redNonblue)).toBe(false);
  // Colorless left out leaves the colored cards
  const colored = colors(field('', 'C'));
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
  expect(cycleColor(field('G'), 'W')).toEqual(field('WG'));
});

test('no card is colorless and of a color, so choosing one takes out the other', () => {
  expect(cycleColor(field('UR'), 'C')).toEqual(field('C'));
  expect(cycleColor(field('C'), 'U')).toEqual(field('U'));
  // Left out, they can stay together: a colorless card is nonblue
  expect(cycleColor(field('', 'U'), 'C')).toEqual(field('C', 'U'));
  expect(cycleColor(field('U'), 'U')).toEqual(field('', 'U'));
});

test('a Colors field sums up the colors chosen and left out', () => {
  expect(colorsSummary(field(''))).toBe('');
  expect(colorsSummary(field('U'))).toBe('Blue');
  expect(colorsSummary(field('WB'))).toBe('White-black');
  expect(colorsSummary(field('R', 'WU'))).toBe('Red, nonwhite, nonblue');
  expect(colorsSummary(field('', 'C'))).toBe('Colored');
});

test('a Types field sums up the types chosen and left out', () => {
  expect(typesSummary(typeField(''))).toBe('');
  expect(typesSummary(typeField('instant'))).toBe('Instants');
  // In the order a type line has them
  expect(typesSummary(typeField('creature artifact'))).toBe('Artifact creatures');
  expect(typesSummary(typeField('instant kindred'))).toBe('Kindred instants');
  expect(typesSummary(typeField('artifact', 'creature'))).toBe('Noncreature artifacts');
  expect(typesSummary(typeField('', 'creature land'))).toBe('Noncreature, nonland cards');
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
  expect(matchingIds(rows, colors('U'))).toEqual([]);
  expect(matchCount(rows, newFilters(null))).toBe(300);
  expect(matchCount(rows, colors('U'))).toBe(0);
});

// In the search file's order
const FDN: SearchSet = { code: 'fdn', name: 'Foundations', belongs_to: null };
const DSK: SearchSet = { code: 'dsk', name: 'Duskmourn: House of Horror', belongs_to: null };
const BLB: SearchSet = { code: 'blb', name: 'Bloomburrow', belongs_to: null };
const BLC: SearchSet = { code: 'blc', name: 'Bloomburrow Commander', belongs_to: 'blb' };
const SETS = [FDN, DSK, BLB, BLC];

test('a card shows when it was printed in any chosen set', () => {
  const card = row('Lightning Bolt', { printedIn: ['blb', 'm10'] });
  expect(matches(card, only({ sets: [BLB] }))).toBe(true);
  expect(matches(card, only({ sets: [FDN, BLB] }))).toBe(true);
  expect(matches(card, only({ sets: [FDN] }))).toBe(false);
  expect(matches(row('Opt'), only({ sets: [FDN] }))).toBe(false);
});

test("a set tapped is chosen, or no longer chosen, kept in the search file's order", () => {
  expect(toggleSet(SETS, [BLB], FDN)).toEqual([FDN, BLB]);
  expect(toggleSet(SETS, [FDN, BLB], FDN)).toEqual([BLB]);
});

test('a set is found by a word of its name or by its code', () => {
  const found = (typed: string) => findSets(SETS, typed).map(({ code }) => code);
  expect(found('')).toEqual(['fdn', 'dsk', 'blb', 'blc']);
  expect(found('BLOOM')).toEqual(['blb', 'blc']);
  expect(found('house of')).toEqual(['dsk']);
  expect(found('comm')).toEqual(['blc']);
  expect(found('blb')).toEqual(['blb']);
  // Not inside a word
  expect(found('burrow')).toEqual([]);
});

test('each set counts its cards that pass the other filters, whatever sets are chosen', () => {
  const rows = [
    row('Lightning Bolt', { colors: 'R', printedIn: ['blb', 'fdn'] }),
    row('Shock', { colors: 'R', printedIn: ['fdn'] }),
    row('Opt', { colors: 'U', printedIn: ['fdn'] }),
  ];
  const counts = setCounts(rows, { ...colors('R'), sets: [BLB] });
  expect([...counts]).toEqual([
    ['blb', 1],
    ['fdn', 2],
  ]);
});

test("a set's row shows its code as printed on its cards", () => {
  expect(setLabel(BLB)).toBe('Bloomburrow (BLB)');
});

test('the set dropdown sums up the sets chosen', () => {
  expect(setsSummary([])).toBe('Any');
  expect(setsSummary([FDN, BLB])).toBe('Foundations or Bloomburrow');
});

test('a list of sets is named after them last', () => {
  expect(describe(only({ sets: [BLB] }))).toBe('Cards from Bloomburrow');
  expect(describe({ ...colors('R'), ...types('creature'), sets: [FDN, BLB] })).toBe(
    'Red creatures from Foundations or Bloomburrow',
  );
  expect(describe(only({ formats: ['modern'], formatsLeftOut: ['standard'], sets: [BLB] }))).toBe(
    'Modern-legal cards from Bloomburrow not legal in Standard',
  );
  // Too long, the sets are left out after the types, before the type lines
  const elves = {
    ...colors('G'),
    ...types('creature'),
    typeLines: [[{ word: 'Elf', supertype: false }]],
    sets: [DSK],
  };
  expect(describe(elves)).toBe('Green Elf Creatures from Duskmourn: House of Horror');
  expect(describe(elves, 45)).toBe('Elf Creatures from Duskmourn: House of Horror');
  expect(describe(elves, 41)).toBe('Elf cards from Duskmourn: House of Horror');
  expect(describe(elves, 40)).toBe('Elf cards');
});

// Common in Magic 2010 and Bloomburrow, uncommon in Double Masters
const BOLT = row('Lightning Bolt', {
  colors: 'R',
  printedIn: ['2xm', 'blb', 'm10'],
  rarities: ['u', 'c', 'c'],
});

test('a card shows when it has any chosen rarity in any set', () => {
  expect(matches(BOLT, only({ rarities: ['c'] }))).toBe(true);
  expect(matches(BOLT, only({ rarities: ['u'] }))).toBe(true);
  expect(matches(BOLT, only({ rarities: ['r', 'u'] }))).toBe(true);
  expect(matches(BOLT, only({ rarities: ['r'] }))).toBe(false);
  // Printed in no set the filter by set offers
  expect(matches(row('Opt'), only({ rarities: ['c'] }))).toBe(false);
});

test('with a set chosen, a card shows when it has a chosen rarity in that set', () => {
  expect(matches(BOLT, only({ sets: [BLB], rarities: ['c'] }))).toBe(true);
  expect(matches(BOLT, only({ sets: [BLB], rarities: ['u'] }))).toBe(false);
  expect(matches(BOLT, only({ sets: [FDN, BLB], rarities: ['u', 'c'] }))).toBe(true);
  // Rare and mythic in one set, as some of The List's cards are
  const both = row('Both', { printedIn: ['plst'], rarities: ['rm'] });
  expect(matches(both, only({ rarities: ['m'] }))).toBe(true);
});

test('with a rarity chosen, each set counts its cards of that rarity there', () => {
  const rows = [BOLT, row('Shock', { colors: 'R', printedIn: ['blb'], rarities: ['u'] })];
  const counts = setCounts(rows, { ...newFilters(null), rarities: ['u'] });
  expect([...counts]).toEqual([
    ['2xm', 1],
    ['blb', 1],
  ]);
});

test('the rarity dropdown shows each rarity and sums up those chosen', () => {
  expect(rarityLabel('m')).toBe('Mythic');
  expect(raritiesSummary([])).toBe('Any');
  expect(raritiesSummary(['r', 'm'])).toBe('Rare or mythic');
});

test('a list is named after its rarities first', () => {
  expect(describe(only({ rarities: ['r', 'm'] }))).toBe('Rare or mythic cards');
  expect(describe({ ...colors('G'), ...types('creature'), sets: [BLB], rarities: ['u'] })).toBe(
    'Uncommon green creatures from Bloomburrow',
  );
  expect(describe(only({ formats: ['pauper'], rarities: ['c'] }))).toBe(
    'Pauper-legal common cards',
  );
  // Too long, the rarities are left out after the types, before the sets
  const rares: Filters = { ...colors('G'), ...types('creature'), sets: [DSK], rarities: ['r'] };
  expect(describe(rares)).toBe('Rare green creatures from Duskmourn: House of Horror');
  expect(describe(rares, 45)).toBe('Rare cards from Duskmourn: House of Horror');
  expect(describe(rares, 41)).toBe('Cards from Duskmourn: House of Horror');
});

test('a list is named after its filters', () => {
  expect(
    describe({ ...newFilters('pauper'), colorFields: [field('U')], ...types('instant') }),
  ).toBe('Pauper-legal blue instants');
  expect(
    describe({
      formats: ['pioneer'],
      formatsLeftOut: [],
      sets: [],
      rarities: [],
      colorFields: [field('W'), field('U'), field('B')],
      ...types('creature', 'sorcery'),
      typeLines: [[]],
      manaValues: [],
    }),
  ).toBe('Pioneer-legal white, blue or black creatures or sorceries');
  expect(describe({ ...colors('UR', 'G'), ...types('instant') })).toBe(
    'Blue-red or green instants',
  );
  expect(describe(only(types('artifact creature', 'land')))).toBe('Artifact creatures or lands');
  expect(describe(only(types(typeField('artifact', 'creature'), 'land')))).toBe(
    'Noncreature artifacts or lands',
  );
  // An added field with nothing chosen says nothing
  expect(describe(only(types('instant', '')))).toBe('Instants');
  // An added field with nothing chosen says nothing
  expect(describe(colors('UR', ''))).toBe('Blue-red cards');
  expect(describe({ ...newFilters('modern'), manaValues: [0, 1, 7] })).toBe(
    'Modern-legal cards, mana value 0, 1 or 7+',
  );
  expect(describe(newFilters(null))).toBe('Every card');
  expect(describe(only({ manaValues: [2] }))).toBe('Every card, mana value 2');
  expect(describe({ ...colors('C'), ...types('artifact') })).toBe('Colorless artifacts');
  expect(describe({ ...newFilters('pauper'), ...types(typeField('', 'creature land')) })).toBe(
    'Pauper-legal noncreature, nonland cards',
  );
  expect(describe({ ...colors(field('', 'U')), ...types(typeField('', 'land')) })).toBe(
    'Nonblue, nonland cards',
  );
  expect(describe({ ...colors(field('R', 'U')), ...types(typeField('', 'land')) })).toBe(
    'Red nonblue, nonland cards',
  );
  expect(describe({ ...colors('R'), ...types(typeField('', 'land')) })).toBe('Red nonland cards');
  expect(describe({ ...colors(field('', 'C')), ...types('artifact') })).toBe('Colored artifacts');
  expect(describe(only({ formats: ['modern', 'pioneer', 'pauper'], ...types('land') }))).toBe(
    'Modern-, Pioneer- or Pauper-legal lands',
  );
  expect(describe(only({ formats: ['modern'], formatsLeftOut: ['standard', 'pioneer'] }))).toBe(
    'Modern-legal cards not legal in Standard or Pioneer',
  );
  expect(describe(only({ formatsLeftOut: ['standard'], manaValues: [1] }))).toBe(
    'Cards not legal in Standard, mana value 1',
  );
});

test('a name too long for its room leaves out the details that matter least', () => {
  const whiteOnes = {
    ...newFilters('pauper'),
    colorFields: [field('W')],
    ...types('creature'),
  };
  // Whole when it fits
  expect(describe({ ...whiteOnes, manaValues: [1] }, 42)).toBe(
    'Pauper-legal white creatures, mana value 1',
  );
  // Else "MV" first
  expect(describe({ ...whiteOnes, manaValues: [1] }, 40)).toBe(
    'Pauper-legal white creatures, MV 1',
  );
  // Then the formats left out, then the mana values
  const notStandard = { ...whiteOnes, formatsLeftOut: ['standard'], manaValues: [1, 2] };
  expect(describe(notStandard)).toBe(
    'Pauper-legal white creatures not legal in Standard, mana value 1 or 2',
  );
  expect(describe(notStandard, 40)).toBe('Pauper-legal white creatures, MV 1 or 2');
  expect(describe(notStandard, 30)).toBe('Pauper-legal white creatures');
  // Then the colors and types left out, the formats, the colors
  const many = {
    formats: ['modern', 'pioneer', 'pauper'],
    formatsLeftOut: [],
    sets: [],
    rarities: [],
    colorFields: [field('W', 'R'), field('U', 'R'), field('B', 'R')],
    ...types(typeField('creature', 'land'), typeField('sorcery', 'land')),
    typeLines: [[]],
    manaValues: [],
  };
  expect(describe(many, 80)).toBe(
    'Modern-, Pioneer- or Pauper-legal white, blue or black creatures or sorceries',
  );
  expect(describe(many, 50)).toBe('White, blue or black creatures or sorceries');
  expect(describe(many, 40)).toBe('Creatures or sorceries');
  // At least "Every card", which leaves nothing out
  expect(describe({ ...many, ...types(TYPES.join(' ')) }, 10)).toBe('Every card');
});

test('a shorter name with a field that only left things out takes any card for them all', () => {
  // Nonblue or red: dropping "nonblue" would leave "red", though green cards are in
  expect(describe({ ...colors(field('', 'U'), 'R'), ...types('instant') }, 20)).toBe('Instants');
  expect(describe(only(types(typeField('', 'land'), 'artifact')), 10)).toBe('Every card');
});

/** Type lines as the filters keep them, from their words: "Legendary Elf" */
function lines(...typed: string[]): TypeLineWord[][] {
  return typed.map((line) =>
    line
      .replace('Time Lord', 'Time_Lord')
      .split(' ')
      .map((word) => ({
        word: word.replace('_', ' '),
        supertype: ['Legendary', 'Snow', 'World'].includes(word),
      })),
  );
}

test('a card shows when it has every word of a type line chosen, on any face', () => {
  const llanowar = row('Llanowar Elves', { typeLine: 'Creature — Elf Druid' });
  expect(matches(llanowar, only({ typeLines: lines('Elf') }))).toBe(true);
  expect(matches(llanowar, only({ typeLines: lines('Elf Druid') }))).toBe(true);
  expect(matches(llanowar, only({ typeLines: lines('Elf Warrior') }))).toBe(false);
  expect(matches(llanowar, only({ typeLines: lines('Goblin') }))).toBe(false);
  const elves = only({ typeLines: lines('Elf') });
  expect(matches(row('Elvish Promenade', { typeLine: 'Kindred Sorcery — Elf' }), elves)).toBe(true);
  // Any kind of card's words, and a back face's
  expect(
    matches(
      row('Bonesplitter', { typeLine: 'Artifact — Equipment' }),
      only({ typeLines: lines('Equipment') }),
    ),
  ).toBe(true);
  const turned = row('Delver of Secrets', {
    typeLine: 'Creature — Human Wizard // Creature — Human Insect',
  });
  expect(matches(turned, only({ typeLines: lines('Insect') }))).toBe(true);
  const giant = row('Bonecrusher Giant', { typeLine: 'Creature — Giant // Instant — Adventure' });
  expect(matches(giant, only({ typeLines: lines('Adventure') }))).toBe(true);
  expect(matches(row('Opt'), elves)).toBe(false);
  // Only as the type line has it: a changeling isn't counted an Elf
  expect(matches(row('Changeling Outcast', { typeLine: 'Creature — Shapeshifter' }), elves)).toBe(
    false,
  );
  // Time Lord is one subtype of two words
  const doctor = row('The Tenth Doctor', { typeLine: 'Legendary Creature — Time Lord Doctor' });
  expect(matches(doctor, only({ typeLines: lines('Legendary Time Lord') }))).toBe(true);
  expect(matches(doctor, only({ typeLines: lines('Legendary Snow') }))).toBe(false);
});

test('a card shows when it fits any of the type lines, and an empty one counts for nothing', () => {
  const ezuri = row('Ezuri, Renegade Leader', { typeLine: 'Legendary Creature — Elf Warrior' });
  const krenko = row('Krenko, Mob Boss', { typeLine: 'Legendary Creature — Goblin Warrior' });
  const llanowar = row('Llanowar Elves', { typeLine: 'Creature — Elf Druid' });
  const either = only({ typeLines: lines('Legendary Elf', 'Goblin Warrior') });
  expect(matches(ezuri, either)).toBe(true);
  expect(matches(krenko, either)).toBe(true);
  expect(matches(llanowar, either)).toBe(false);
  // A field added, no word chosen yet
  expect(matches(llanowar, only({ typeLines: [...lines('Goblin'), []] }))).toBe(false);
  expect(matches(llanowar, only({ typeLines: [[], []] }))).toBe(true);
});

test('a type line field counts the words it can add, with the other filters', () => {
  const rows = [
    row('Ezuri, Renegade Leader', { typeLine: 'Legendary Creature — Elf Warrior', colors: 'G' }),
    row('Elvish Warrior', { typeLine: 'Creature — Elf Warrior', colors: 'G' }),
    row('Llanowar Elves', { typeLine: 'Creature — Elf Druid', colors: 'G' }),
    row('Krenko, Mob Boss', { typeLine: 'Legendary Creature — Goblin Warrior', colors: 'R' }),
  ];
  const elves = typeLineWordCounts(rows, only({ typeLines: lines('Elf') }), 0);
  expect(elves.cards).toBe(3);
  expect(elves.counts.get('Warrior')).toBe(2);
  expect(elves.counts.get('Legendary')).toBe(1);
  // No card is an Elf and a Goblin
  expect(elves.counts.get('Goblin')).toBeUndefined();
  // The other filters count, the other type lines don't
  const red = typeLineWordCounts(rows, { ...colors('R'), typeLines: [[], ...lines('Elf')] }, 0);
  expect(red.cards).toBe(1);
  expect(red.counts.get('Goblin')).toBe(1);
  expect(red.counts.get('Elf')).toBeUndefined();
  // Words chosen that no card has with the other filters
  expect(typeLineWordCounts(rows, { ...colors('R'), typeLines: lines('Elf') }, 0).cards).toBe(0);
});

test('Kindred is a card type', () => {
  const promenade = row('Elvish Promenade', { typeLine: 'Kindred Sorcery — Elf' });
  expect(matches(promenade, only(types('kindred')))).toBe(true);
  expect(matches(promenade, only(types('kindred sorcery')))).toBe(true);
  expect(matches(promenade, only(types(typeField('', 'kindred'))))).toBe(false);
  expect(typesSummary(typeField('kindred'))).toBe('Kindred cards');
});

test('the words offered are every type line word but the card types, the most cards first', () => {
  const rows = [
    row('Llanowar Elves', { typeLine: 'Creature — Elf Druid' }),
    row('Ezuri, Renegade Leader', { typeLine: 'Legendary Creature — Elf Warrior' }),
    // Kindred is a card type, in the Types filter
    row('Elvish Promenade', { typeLine: 'Kindred Sorcery — Elf' }),
    row('Snow-Covered Forest', { typeLine: 'Basic Snow Land — Forest' }),
    row('Bonecrusher Giant', { typeLine: 'Creature — Giant // Instant — Adventure' }),
    row('The Tenth Doctor', { typeLine: 'Legendary Creature — Time Lord Doctor' }),
    // Counted once though both faces have it
    row('Huntmaster', { typeLine: 'Creature — Human Werewolf // Creature — Werewolf' }),
  ];
  const sub = (word: string) => ({ word, supertype: false });
  const sup = (word: string) => ({ word, supertype: true });
  expect(typeLineWordsOf(rows)).toEqual([
    sub('Elf'),
    sup('Legendary'),
    sub('Adventure'),
    sup('Basic'),
    sub('Doctor'),
    sub('Druid'),
    sub('Forest'),
    sub('Giant'),
    sub('Human'),
    sup('Snow'),
    sub('Time Lord'),
    sub('Warrior'),
    sub('Werewolf'),
  ]);
});

test('the type line box finds the words with a part that starts with what is typed', () => {
  const all = ['Human', 'Goblin', 'Time Lord', 'Hamster', 'Legendary'].map((word) => ({
    word,
    supertype: word === 'Legendary',
  }));
  const found = (typed: string) => findTypeLineWords(all, typed).map(({ word }) => word);
  expect(found('')).toEqual(['Human', 'Goblin', 'Time Lord', 'Hamster', 'Legendary']);
  expect(found('gob')).toEqual(['Goblin']);
  expect(found(' H ')).toEqual(['Human', 'Hamster']);
  expect(found('lord')).toEqual(['Time Lord']);
  expect(found('leg')).toEqual(['Legendary']);
  expect(found('man')).toEqual([]);
});

test('tapping a word puts it in or takes it out, as a type line has them', () => {
  const legendary = { word: 'Legendary', supertype: true };
  const warrior = toggleTypeLineWord([], { word: 'Warrior', supertype: false });
  const elfWarrior = toggleTypeLineWord(warrior, { word: 'Elf', supertype: false });
  // The supertypes first, then A to Z
  expect(typeLineWords(toggleTypeLineWord(elfWarrior, legendary))).toBe('Legendary Elf Warrior');
  expect(typeLineWords(toggleTypeLineWord(elfWarrior, { word: 'Elf', supertype: false }))).toBe(
    'Warrior',
  );
  expect(typeLineWords([])).toBe('');
});

test('a list is named after its type lines, and keeps them longest', () => {
  expect(describe({ ...newFilters('pauper'), typeLines: lines('Elf'), ...types('creature') })).toBe(
    'Pauper-legal Elf Creatures',
  );
  expect(describe({ ...colors('G'), typeLines: lines('Legendary Elf', 'Goblin') })).toBe(
    'Green Legendary Elf or Goblin cards',
  );
  expect(describe(only({ typeLines: lines('Elf Warrior', 'Goblin', 'Snow') }))).toBe(
    'Elf Warrior, Goblin or Snow cards',
  );
  // The types after type line words with a capital, as the card writes them
  expect(describe(only({ typeLines: lines('Legendary Aura'), ...types('enchantment') }))).toBe(
    'Legendary Aura Enchantments',
  );
  expect(describe(only({ typeLines: lines('Elf', 'Goblin'), ...types('kindred') }))).toBe(
    'Elf or Goblin Kindred cards',
  );
  // An empty field says nothing
  expect(describe(only({ typeLines: [...lines('Elf'), []] }))).toBe('Elf cards');
  expect(describe(only({ typeLines: lines('Equipment'), ...types('artifact') }))).toBe(
    'Equipment Artifacts',
  );
  expect(describe(only({ ...types(typeField('', 'creature')), typeLines: lines('Elf') }))).toBe(
    'Noncreature Elf cards',
  );
  expect(describe(only({ ...types('artifact creature'), typeLines: lines('Legendary') }))).toBe(
    'Legendary Artifact Creatures',
  );
  // With more Types fields, the type lines before them all
  expect(
    describe(only({ ...types('artifact', 'enchantment'), typeLines: lines('Legendary') })),
  ).toBe('Legendary Artifacts or Enchantments');
  const goblins = {
    ...newFilters('pauper'),
    colorFields: [field('R')],
    typeLines: lines('Legendary Goblin'),
    ...types('creature'),
  };
  expect(describe(goblins, 30)).toBe('Red Legendary Goblin Creatures');
  expect(describe(goblins, 26)).toBe('Legendary Goblin Creatures');
  expect(describe(goblins, 22)).toBe('Legendary Goblin cards');
  expect(describe(goblins, 20)).toBe('Every card');
});

test('tapping a value takes it out or puts it in, in the order of all values', () => {
  expect(toggle(['W', 'U', 'B'], ['B'], 'W')).toEqual(['W', 'B']);
  expect(toggle(['W', 'U', 'B'], ['W', 'B'], 'W')).toEqual(['B']);
});

test('a bracket joins the sets shown of one release', () => {
  const archive: SearchSet = { code: 'arc', name: 'Archive', belongs_to: 'blb' };
  expect(releasePlaces([FDN, BLB, BLC, archive, DSK])).toEqual([
    null,
    'first',
    'middle',
    'last',
    null,
  ]);
  // Bloomburrow itself is chosen, so shown elsewhere: the other two are still joined
  expect(releasePlaces([FDN, BLC, archive])).toEqual([null, 'first', 'last']);
  // Nothing to join it with
  expect(releasePlaces([BLC, DSK])).toEqual([null, null]);
});
