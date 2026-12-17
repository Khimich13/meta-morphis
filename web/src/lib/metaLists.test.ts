import { expect, test } from 'vitest';

import { type Card } from './cards';
import { type Color, type ColorField } from './filters';
import {
  FIRST_CHOICE,
  type MetaChoice,
  metaCards,
  metaListName,
  readMetaChoice,
} from './metaLists';

/** A card with nothing to it but what a meta list picks cards by */
function card(name: string, typeLine: string, colors = ''): Card {
  return {
    oracle_id: name,
    name,
    images: [],
    large_images: [],
    art_box: null,
    name_box: null,
    name_text_boxes: [],
    art: '',
    artist: '',
    art_from: null,
    horizontal: [],
    aftermath: false,
    melded_from: [],
    melds_into: null,
    meld_half: null,
    back: null,
    spell: null,
    halves: null,
    type: 'card',
    cost: null,
    power_toughness: null,
    creature_type: null,
    colors,
    mana_value: 1,
    type_line: typeLine,
    legal_in: [],
    first_printed: null,
    edhrec_rank: null,
    played: {},
  };
}

/** A format's file, the most played first */
const FORMAT = [
  card('Lightning Bolt', 'Instant', 'R'),
  card('Bojuka Bog', 'Land'),
  card('Myr Enforcer', 'Artifact Creature — Myr'),
  card('Counterspell', 'Instant', 'U'),
  card('Dryad Arbor', 'Land Creature — Forest Dryad', 'G'),
  card('Ornithopter', 'Artifact Creature — Thopter'),
  card('Prophetic Prism', 'Artifact'),
  card('Fire // Ice', 'Instant', 'UR'),
];

/** No color or type chosen or left out */
const ANY: MetaChoice = { size: 50, colorFields: [field('')], types: [], typesLeftOut: [] };

/** A Colors field, its colors as a card writes them: field('R', 'U') is red, nonblue */
function field(colors: string, leftOut = ''): ColorField {
  return { colors: [...colors] as Color[], colorsLeftOut: [...leftOut] as Color[] };
}

/** These Colors fields: colors('UR', 'G') is blue-red, or green */
function colors(...fields: (string | ColorField)[]): Pick<MetaChoice, 'colorFields'> {
  return { colorFields: fields.map((each) => (typeof each === 'string' ? field(each) : each)) };
}

function names(choice: Partial<MetaChoice>): string[] {
  return metaCards(FORMAT, { ...ANY, ...choice }).map((each) => each.name);
}

test('with nothing chosen, a list is the most played cards, lands too', () => {
  expect(names({})).toEqual(FORMAT.map((each) => each.name));
});

test('a new player starts on the most played nonland cards', () => {
  expect(names(FIRST_CHOICE)).toEqual([
    'Lightning Bolt',
    'Myr Enforcer',
    'Counterspell',
    'Ornithopter',
    'Prophetic Prism',
    'Fire // Ice',
  ]);
  expect(metaListName('pauper', FIRST_CHOICE)).toBe("Pauper's 50 most played nonland cards");
});

test('a list takes the first cards that match, up to its size', () => {
  const many = Array.from({ length: 120 }, (_, n) => card(`Card ${n}`, 'Instant'));
  const taken = (size: MetaChoice['size']) =>
    metaCards(many, { ...ANY, size }).map((each) => each.name);
  expect(taken(50)).toEqual(many.slice(0, 50).map((each) => each.name));
  // Fewer match than it could take
  expect(taken(200)).toHaveLength(120);
});

test('a card shows with any of the types chosen', () => {
  expect(names({ types: ['creature'] })).toEqual(['Myr Enforcer', 'Dryad Arbor', 'Ornithopter']);
  expect(names({ types: ['land', 'instant'] })).toEqual([
    'Lightning Bolt',
    'Bojuka Bog',
    'Counterspell',
    'Dryad Arbor',
    'Fire // Ice',
  ]);
});

test('a card with a type left out never shows', () => {
  // Noncreature artifacts
  expect(names({ types: ['artifact'], typesLeftOut: ['creature'] })).toEqual(['Prophetic Prism']);
  // Noncreature, nonland cards: the spells
  expect(names({ typesLeftOut: ['creature', 'land'] })).toEqual([
    'Lightning Bolt',
    'Counterspell',
    'Prophetic Prism',
    'Fire // Ice',
  ]);
});

test('a card shows with every color of any Colors field', () => {
  expect(names(colors('U'))).toEqual(['Counterspell', 'Fire // Ice']);
  expect(names(colors('UR'))).toEqual(['Fire // Ice']);
  expect(names({ ...colors('R', 'G'), types: ['land'] })).toEqual(['Dryad Arbor']);
  expect(names(colors(field('U', 'R')))).toEqual(['Counterspell']);
  expect(names({ ...colors('C'), types: ['artifact'] })).toEqual([
    'Myr Enforcer',
    'Ornithopter',
    'Prophetic Prism',
  ]);
});

test('a card with a color left out never shows', () => {
  const nonblue = names(colors(field('', 'U')));
  expect(nonblue).not.toContain('Counterspell');
  expect(nonblue).not.toContain('Fire // Ice');
  expect(nonblue).toContain('Ornithopter');
  expect(names(colors(field('', 'C')))).not.toContain('Ornithopter');
});

test('a list is named by its format, size, colors and types', () => {
  const name = (choice: Partial<MetaChoice>) => metaListName('pauper', { ...ANY, ...choice });
  expect(name({})).toBe("Pauper's 50 most played cards");
  expect(name({ size: 100, ...colors('U'), types: ['creature'] })).toBe(
    "Pauper's 100 most played blue creatures",
  );
  expect(name({ ...colors('U', 'R'), types: ['instant', 'sorcery'] })).toBe(
    "Pauper's 50 most played blue or red instants or sorceries",
  );
  expect(name({ ...colors('UR', 'G'), types: ['instant'] })).toBe(
    "Pauper's 50 most played blue-red or green instants",
  );
  expect(name({ types: ['artifact'], typesLeftOut: ['creature'] })).toBe(
    "Pauper's 50 most played noncreature artifacts",
  );
  expect(name({ ...colors('C'), typesLeftOut: ['creature', 'land'] })).toBe(
    "Pauper's 50 most played colorless noncreature, nonland cards",
  );
  expect(name({ ...colors(field('R', 'U')), types: ['instant'] })).toBe(
    "Pauper's 50 most played red nonblue instants",
  );
});

test('a saved choice is read back, its colors and types in order', () => {
  const saved = {
    size: 200,
    colorFields: [
      { colors: ['G', 'W'], colorsLeftOut: ['C', 'U'] },
      { colors: ['R'], colorsLeftOut: [] },
    ],
    types: ['land'],
    typesLeftOut: ['creature'],
  };
  expect(readMetaChoice(saved)).toEqual({
    size: 200,
    ...colors(field('WG', 'UC'), 'R'),
    types: ['land'],
    typesLeftOut: ['creature'],
  });
});

test('anything else saved gives the first choice', () => {
  for (const saved of [
    null,
    'creatures',
    { ...ANY, size: 75 },
    { ...ANY, colorFields: [{ colors: ['P'], colorsLeftOut: [] }] },
    { ...ANY, colorFields: [{ colors: [], colorsLeftOut: ['P'] }] },
    { ...ANY, colorFields: [field('U'), { colors: [] }] },
    { ...ANY, colorFields: [] },
    { ...ANY, types: ['tribal'] },
    { size: 50, colorFields: [field('')], types: [] },
    // Saved before a Colors field took every color chosen in it
    { size: 50, colors: [], colorsLeftOut: [], types: [], typesLeftOut: [] },
  ]) {
    expect(readMetaChoice(saved)).toEqual(FIRST_CHOICE);
  }
});
