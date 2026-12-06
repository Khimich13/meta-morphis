// Filters: cards picked by what they are - their colors, types and mana
// value - among the cards legal in a format, or every card, by the rows
// of the search file (see search.ts). A format's most played cards are
// its meta lists' (see metaLists.ts).
// Add cards adds every card they match to one of the player's lists,
// which then keeps those cards: the filters aren't saved. A meta list
// picks its cards by the same color and type rules.
// No React and no browser storage in here, so it can be tested alone.

import { formatLabel } from './cards';
import { type SearchRow } from './search';

/**
 * Where the cards filters pick come from:
 *   legal - the cards legal in a format
 *   every - every card
 */
export type Source = 'legal' | 'every';
export const SOURCES: Source[] = ['legal', 'every'];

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
  if (types.includes(tapped)) {
    return {
      types: toggle(TYPES, types, tapped),
      typesLeftOut: toggle(TYPES, typesLeftOut, tapped),
    };
  }
  if (typesLeftOut.includes(tapped)) {
    return { types: [...types], typesLeftOut: toggle(TYPES, typesLeftOut, tapped) };
  }
  return { types: toggle(TYPES, types, tapped), typesLeftOut: [...typesLeftOut] };
}

/** The mana values to choose from: the last stands for itself or more */
export const MANA_VALUES = [0, 1, 2, 3, 4, 5, 6, 7];
const MOST = MANA_VALUES[MANA_VALUES.length - 1];

/**
 * What filters pick. For colors, types and mana values, a card
 * shows when it has any of those chosen; none chosen lets every card
 * through. A card with a type left out never shows.
 */
export interface Filters extends TypeChoice {
  source: Source;
  /** The format a legal source is of; null for every card */
  format: string | null;
  /**
   * A card's own colors, not its color identity: with blue and red
   * chosen, blue cards, red cards and cards that are both
   */
  colors: Color[];
  /** MOST is that or more */
  manaValues: number[];
}

/** The filters Add cards starts with: the cards legal in a format, or every card without one */
export function newFilters(format: string | null): Filters {
  return {
    source: format === null ? 'every' : 'legal',
    format,
    colors: [],
    types: [],
    typesLeftOut: [],
    manaValues: [],
  };
}

/** Whether a row of the search file passes the filters */
export function matches(row: SearchRow, filters: Filters): boolean {
  const [, , colors, manaValue, typeLine, legalIn] = row;
  const { source, format } = filters;
  if (source !== 'every') {
    if (format === null) return false;
    if (!legalIn.includes(format)) return false;
  }
  return (
    hasColors(colors, filters.colors) &&
    hasTypes(typeLine, filters.types, filters.typesLeftOut) &&
    anyOf(filters.manaValues, (value) => value === Math.min(manaValue, MOST))
  );
}

/**
 * Whether a card of these colors, as Card's colors ("UR", "" when
 * colorless), has any of those chosen; true when none is
 */
export function hasColors(colors: string, chosen: readonly Color[]): boolean {
  return anyOf(chosen, (color) => (color === 'C' ? colors === '' : colors.includes(color)));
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
 * The oracle ids of the cards that pass the filters: what Add cards
 * adds. In the search file's order, by name: the card list sorts them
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
 * A name for a list with these filters, which a new one gets when the
 * player leaves its name empty: "Pauper-legal blue instants", "Pioneer-legal
 * red or green creatures", "Every card, mana value 0, 1 or 2"
 */
export function describe(filters: Filters): string {
  const { source, format, colors, types, typesLeftOut, manaValues } = filters;
  let name = cardWords(colors, types, typesLeftOut);
  if (source === 'every') {
    if (name === 'cards') name = 'every card';
  } else if (format !== null) {
    name = `${formatLabel(format)}-legal ${name}`;
  }
  if (manaValues.length > 0) {
    const values = manaValues.map((value) => (value === MOST ? `${MOST}+` : String(value)));
    name += `, mana value ${joinOr(values)}`;
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * What a list's cards are, as its name says it: "blue or red creatures",
 * "noncreature artifacts", "colorless noncreature, nonland cards", or
 * just "cards". The types left out are written as Magic's rules text
 * writes them.
 */
export function cardWords(
  colors: readonly Color[],
  types: readonly CardType[],
  leftOut: readonly CardType[],
): string {
  return [
    joinOr(colors.map((color) => COLOR_NAMES[color])),
    leftOut.map((type) => `non${type}`).join(', '),
    types.length === 0 ? 'cards' : joinOr(types.map((type) => TYPE_PLURALS[type])),
  ]
    .filter((part) => part !== '')
    .join(' ');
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
