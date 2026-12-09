// Filters: cards picked by what they are - their colors, types and mana
// value - and the formats they are legal in, by the rows of the search
// file (see search.ts). A format's most played cards are
// its meta lists' (see metaLists.ts).
// A list's edit screen adds every card they match to the list,
// which then keeps those cards: the filters aren't saved. Colors, types
// and formats are each chosen or left out; a meta list picks its cards
// by the same color and type rules.
// No React and no browser storage in here, so it can be tested alone.

import { formatLabel } from './cards';
import { type SearchRow } from './search';

/** The colors as the search file writes them, and C for colorless */
export const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'] as const;
export type Color = (typeof COLORS)[number];
export const COLOR_NAMES: Record<Color, string> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
  C: 'colorless',
};

/** The card types, as a type line has them, in lower case */
export const TYPES = [
  'creature',
  'instant',
  'sorcery',
  'artifact',
  'enchantment',
  'planeswalker',
  'battle',
  'land',
] as const;
export type CardType = (typeof TYPES)[number];

/**
 * The colors a list takes: a card shows when it has any of `colors` -
 * or none is chosen - and none of `colorsLeftOut`. A card's own colors,
 * not its color identity: with blue and red chosen, blue cards, red
 * cards and cards that are both.
 */
export interface ColorChoice {
  colors: Color[];
  /** "Nonblue cards" leave out blue; colorless left out leaves colored cards */
  colorsLeftOut: Color[];
}

/**
 * The colors after the player taps one: each goes from neither to
 * chosen, to left out, and back to neither, as a type does (see
 * cycleType)
 */
export function cycleColor({ colors, colorsLeftOut }: ColorChoice, tapped: Color): ColorChoice {
  const [chosen, leftOut] = cycle(COLORS, colors, colorsLeftOut, tapped);
  return { colors: chosen, colorsLeftOut: leftOut };
}

/** A color left out, as Magic writes it: "nonblue", and "colored" for colorless */
export function colorLeftOutWord(color: Color): string {
  return color === 'C' ? 'colored' : `non${COLOR_NAMES[color]}`;
}

/**
 * The types a list takes: a card shows when it has any of `types` - or
 * none is chosen - and none of `typesLeftOut`
 */
export interface TypeChoice {
  /** The types on a card's front: an artifact creature is both */
  types: CardType[];
  /** "Noncreature artifacts" leave out creature */
  typesLeftOut: CardType[];
}

/**
 * The types after the player taps one: each goes from neither to chosen,
 * to left out, and back to neither. Kept in the order of TYPES, as
 * toggle keeps them.
 */
export function cycleType({ types, typesLeftOut }: TypeChoice, tapped: CardType): TypeChoice {
  const [chosen, leftOut] = cycle(TYPES, types, typesLeftOut, tapped);
  return { types: chosen, typesLeftOut: leftOut };
}

/** The chosen and left out after a tap, as cycleColor and cycleType take them */
function cycle<T>(
  all: readonly T[],
  chosen: readonly T[],
  leftOut: readonly T[],
  tapped: T,
): [T[], T[]] {
  if (chosen.includes(tapped)) {
    return [toggle(all, chosen, tapped), toggle(all, leftOut, tapped)];
  }
  if (leftOut.includes(tapped)) return [[...chosen], toggle(all, leftOut, tapped)];
  return [toggle(all, chosen, tapped), [...leftOut]];
}

/**
 * The formats a list takes: a card shows when it is legal in any of
 * `formats` - or none is chosen - and in none of `formatsLeftOut`
 */
export interface FormatChoice {
  formats: string[];
  /** "Not in Standard" leaves out the cards legal in Standard */
  formatsLeftOut: string[];
}

/**
 * The formats after the player taps one, as for a color or a type: from
 * neither to chosen, to left out, and back. Kept in the order of `all`,
 * the formats as the dropdown lists them.
 */
export function cycleFormat(
  { formats, formatsLeftOut }: FormatChoice,
  all: readonly string[],
  tapped: string,
): FormatChoice {
  const [chosen, leftOut] = cycle(all, formats, formatsLeftOut, tapped);
  return { formats: chosen, formatsLeftOut: leftOut };
}

/** A format left out, as its row and the dropdown say it: "not in Standard" */
export function formatLeftOutWords(format: string): string {
  return `not in ${formatLabel(format)}`;
}

/**
 * The formats chosen and left out, as their dropdown shows them:
 * "Modern or Pauper", "Modern, not in Standard", or "Any" when there
 * are none
 */
export function formatsSummary({ formats, formatsLeftOut }: FormatChoice): string {
  if (formats.length === 0 && formatsLeftOut.length === 0) return 'Any';
  const words = [joinOr(formats.map(formatLabel)), ...formatsLeftOut.map(formatLeftOutWords)]
    .filter((part) => part !== '')
    .join(', ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The mana values to choose from: the last stands for itself or more */
export const MANA_VALUES = [0, 1, 2, 3, 4, 5, 6, 7];
const MOST = MANA_VALUES[MANA_VALUES.length - 1];

/**
 * What filters pick. For formats, colors, types and mana values, a card
 * shows when it has any of those chosen; none chosen lets every card
 * through. A card with a format, color or type left out never shows.
 */
export interface Filters extends FormatChoice, ColorChoice, TypeChoice {
  /** MOST is that or more */
  manaValues: number[];
}

/** Filters that pass the cards legal in a format, or every card without one, as a list's edit screen starts */
export function newFilters(format: string | null): Filters {
  return {
    formats: format === null ? [] : [format],
    formatsLeftOut: [],
    colors: [],
    colorsLeftOut: [],
    types: [],
    typesLeftOut: [],
    manaValues: [],
  };
}

/** Whether a row of the search file passes the filters */
export function matches(row: SearchRow, filters: Filters): boolean {
  const [, , colors, manaValue, typeLine, legalIn] = row;
  const legal = (format: string) => legalIn.includes(format);
  return (
    anyOf(filters.formats, legal) &&
    !filters.formatsLeftOut.some(legal) &&
    hasColors(colors, filters.colors, filters.colorsLeftOut) &&
    hasTypes(typeLine, filters.types, filters.typesLeftOut) &&
    anyOf(filters.manaValues, (value) => value === Math.min(manaValue, MOST))
  );
}

/**
 * Whether a card of these colors, as Card's colors ("UR", "" when
 * colorless), has any of those chosen - or none is chosen - and none of
 * those left out
 */
export function hasColors(
  colors: string,
  chosen: readonly Color[],
  leftOut: readonly Color[],
): boolean {
  const has = (color: Color) => (color === 'C' ? colors === '' : colors.includes(color));
  return anyOf(chosen, has) && !leftOut.some(has);
}

/**
 * Whether a card of this type line has any of the types chosen - or
 * none is chosen - and none of those left out: "noncreature artifacts"
 * choose artifact and leave out creature. Its types are the words before
 * the dash: a "Legendary Artifact Creature" is an artifact and a creature.
 */
export function hasTypes(
  typeLine: string,
  chosen: readonly CardType[],
  leftOut: readonly CardType[],
): boolean {
  const types = typeLine.split('—')[0].toLowerCase().split(/\s+/);
  return (
    anyOf(chosen, (type) => types.includes(type)) && !leftOut.some((type) => types.includes(type))
  );
}

/** True when none is chosen, or the card has any of those chosen */
function anyOf<T>(chosen: readonly T[], has: (value: T) => boolean): boolean {
  return chosen.length === 0 || chosen.some(has);
}

/** How many rows pass the filters */
export function matchCount(rows: readonly SearchRow[], filters: Filters): number {
  return rows.reduce((count, row) => count + (matches(row, filters) ? 1 : 0), 0);
}

/**
 * The oracle ids of the cards that pass the filters: what a list's edit
 * screen adds. In the search file's order, by name: the card list sorts them
 * for viewing, and lessons take new cards in an order of their own (see
 * learningOrder in nextLessons.ts).
 */
export function matchingIds(rows: readonly SearchRow[], filters: Filters): string[] {
  return rows.filter((row) => matches(row, filters)).map(([oracleId]) => oracleId);
}

/** Each type as a list's name writes more than one */
const TYPE_PLURALS: Record<CardType, string> = {
  creature: 'creatures',
  instant: 'instants',
  sorcery: 'sorceries',
  artifact: 'artifacts',
  enchantment: 'enchantments',
  planeswalker: 'planeswalkers',
  battle: 'battles',
  land: 'lands',
};

/**
 * Filters with fewer details for a list's name, each step leaving out
 * one more of those that matter least: which formats the cards aren't
 * legal in, their mana values, the colors and types left out ("nonblue,
 * noncreature"), the formats they are legal in, their colors, their types
 */
const LESS_DETAIL: ((filters: Filters) => Filters)[] = [
  (filters) => ({ ...filters, formatsLeftOut: [] }),
  (filters) => ({ ...filters, manaValues: [] }),
  (filters) => ({ ...filters, colorsLeftOut: [], typesLeftOut: [] }),
  (filters) => ({ ...filters, formats: [] }),
  (filters) => ({ ...filters, colors: [] }),
  (filters) => ({ ...filters, types: [] }),
];

/**
 * A name for a list with these filters, which a new one gets when the
 * player leaves its name empty: "Pauper-legal blue instants", "Pioneer-legal
 * red or green creatures", "Modern- or Pauper-legal lands", "Modern-legal
 * cards not legal in Standard", "Every card, mana value 0, 1 or 2".
 *
 * No longer than `room` letters (a list's name has MAX_NAME_LENGTH in
 * customLists.ts), and never cut off with "…": a name too long says
 * "MV" for mana value, then leaves out details (see LESS_DETAIL) until it
 * fits. Still true of every card in the list, only less exact:
 * "Pauper-legal white or blue creatures" for those of mana value 1 alone.
 * The list's cards are the filters' all the same.
 */
export function describe(filters: Filters, room = Infinity): string {
  const fits = (name: string) => [...name].length <= room;
  let name = nameOf(filters, 'mana value');
  if (fits(name)) return name;
  let less = filters;
  name = nameOf(less, 'MV');
  for (const step of LESS_DETAIL) {
    if (fits(name)) break;
    less = step(less);
    name = nameOf(less, 'MV');
  }
  return name;
}

/** describe's name with every detail of the filters, its mana values after `manaValue` */
function nameOf(filters: Filters, manaValue: string): string {
  const { formats, formatsLeftOut, manaValues } = filters;
  let name = cardWords(filters);
  if (formats.length > 0) {
    // "Modern- or Pauper-legal": each but the last keeps its hyphen
    const last = formats.length - 1;
    const labels = formats.map((format, at) => formatLabel(format) + (at < last ? '-' : ''));
    name = `${joinOr(labels)}-legal ${name}`;
  } else if (name === 'cards' && formatsLeftOut.length === 0) name = 'every card';
  if (formatsLeftOut.length > 0) name += ` not legal in ${joinOr(formatsLeftOut.map(formatLabel))}`;
  if (manaValues.length > 0) name += `, ${manaValue} ${joinOr(manaValues.map(manaValueLabel))}`;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * What a list's cards are, as its name says it: "blue or red creatures",
 * "noncreature artifacts", "nonblue, nonland cards", "colorless
 * noncreature, nonland cards", or just "cards". The colors and types
 * left out are written as Magic's rules text writes them.
 */
export function cardWords({
  colors,
  colorsLeftOut,
  types,
  typesLeftOut,
}: ColorChoice & TypeChoice): string {
  return [
    joinOr(colors.map((color) => COLOR_NAMES[color])),
    [...colorsLeftOut.map(colorLeftOutWord), ...typesLeftOut.map((type) => `non${type}`)].join(
      ', ',
    ),
    types.length === 0 ? 'cards' : joinOr(types.map((type) => TYPE_PLURALS[type])),
  ]
    .filter((part) => part !== '')
    .join(' ');
}

/**
 * The colors chosen and left out, as their dropdown shows them: "Blue
 * or red", "Red, nonblue", or "Any" when there are none
 */
export function colorsSummary({ colors, colorsLeftOut }: ColorChoice): string {
  if (colors.length === 0 && colorsLeftOut.length === 0) return 'Any';
  const words = [
    joinOr(colors.map((color) => COLOR_NAMES[color])),
    ...colorsLeftOut.map(colorLeftOutWord),
  ]
    .filter((part) => part !== '')
    .join(', ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The types chosen, as their dropdown shows them: "Instants or
 * sorceries", "Noncreature artifacts", or "Any" when there are none
 */
export function typesSummary({ types, typesLeftOut }: TypeChoice): string {
  if (types.length === 0 && typesLeftOut.length === 0) return 'Any';
  const words = cardWords({ colors: [], colorsLeftOut: [], types, typesLeftOut });
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The mana values chosen, as their dropdown shows them: "0, 1 or 7+",
 * or "Any" when there are none
 */
export function manaValuesSummary(manaValues: readonly number[]): string {
  return manaValues.length === 0 ? 'Any' : joinOr(manaValues.map(manaValueLabel));
}

/** A mana value as the player reads it: the last is "7+" */
export function manaValueLabel(value: number): string {
  return value === MOST ? `${MOST}+` : String(value);
}

/** "0, 1 or 2" */
function joinOr(words: readonly string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;
}

/**
 * The values chosen after the player taps one: taken out if it was
 * chosen, put in if not. Kept in the order of `all`, so the same choice
 * is saved and named the same way whatever order it was tapped in.
 */
export function toggle<T>(all: readonly T[], chosen: readonly T[], tapped: T): T[] {
  return all.filter((value) => (value === tapped) !== chosen.includes(value));
}
