// Lists made from filters: cards picked by what they are - their colors,
// types and mana value - among a format's most played cards, the cards
// legal in a format, or every card. Such a list is saved as its filters,
// not its cards, and its cards are worked out again from the search file
// (see search.ts) each time it opens: a filter can match thousands of
// cards, whose full data wouldn't fit in the browser's storage, and new
// sets and changes in what is played come in by themselves.
// No React and no browser storage in here, so it can be tested alone;
// storage.ts keeps these lists with the player's lists of cards.

import { type Card, formatLabel } from './cards';
import { cardsWithIds, type CustomList, isCustomList } from './customLists';
import { loadSearchFile, type SearchRow } from './search';

/** How many cards a filter list has: the first of those its filters match */
export const FILTER_LIST_SIZE = 50;

/**
 * Where a filter list's cards come from:
 *   meta  - the cards played in a format's decks, as counted for its lists
 *   legal - the cards legal in a format
 *   every - every card
 */
export type Source = 'meta' | 'legal' | 'every';
export const SOURCES: Source[] = ['meta', 'legal', 'every'];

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
 * What a filter list takes. For colors, types and mana values, a card
 * shows when it has any of those chosen; none chosen lets every card
 * through. A card with a type left out never shows.
 */
export interface Filters extends TypeChoice {
  source: Source;
  /** The format a meta or legal source is of; null for every card */
  format: string | null;
  /**
   * A card's own colors, not its color identity: with blue and red
   * chosen, blue cards, red cards and cards that are both
   */
  colors: Color[];
  /** MOST is that or more */
  manaValues: number[];
}

export interface FilterList {
  id: string;
  name: string;
  filters: Filters;
}

/** A list the player made: of cards they entered, or of filters */
export type SavedList = CustomList | FilterList;

/** The filters a new list starts with: a format's most played cards, or every card without one */
export function newFilters(format: string | null): Filters {
  return {
    source: format === null ? 'every' : 'meta',
    format,
    colors: [],
    types: [],
    typesLeftOut: [],
    manaValues: [],
  };
}

/** Whether a row of the search file passes the filters */
export function matches(row: SearchRow, filters: Filters): boolean {
  const [, , colors, manaValue, typeLine, legalIn, , , played] = row;
  const { source, format } = filters;
  if (source !== 'every') {
    if (format === null) return false;
    if (source === 'meta' && played[format] === undefined) return false;
    if (source === 'legal' && !legalIn.includes(format)) return false;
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

/** A rank to sort by: a missing one goes after every other */
const UNRANKED = Number.MAX_SAFE_INTEGER;

/**
 * The rows that pass the filters, the most played first: by the
 * format's count for a format's cards, those it never counted then
 * following EDHREC's rank, and by EDHREC's rank for every card. Cards
 * neither ranks are last. The search file is sorted by name, and the
 * sort keeps that order among cards of the same rank.
 */
export function listRows(rows: readonly SearchRow[], filters: Filters): SearchRow[] {
  const { format } = filters;
  const played = (row: SearchRow) => (format === null ? undefined : row[8][format]?.[0]);
  const edhrec = (row: SearchRow) => row[7];
  return rows
    .filter((row) => matches(row, filters))
    .sort(
      (a, b) =>
        (played(a) ?? UNRANKED) - (played(b) ?? UNRANKED) ||
        (edhrec(a) ?? UNRANKED) - (edhrec(b) ?? UNRANKED),
    );
}

/** How many rows pass the filters, as listRows would find them */
export function matchCount(rows: readonly SearchRow[], filters: Filters): number {
  return rows.reduce((count, row) => count + (matches(row, filters) ? 1 : 0), 0);
}

/** The oracle ids of a filter list's cards, in its order */
export function listIds(rows: readonly SearchRow[], filters: Filters): string[] {
  return listRows(rows, filters)
    .slice(0, FILTER_LIST_SIZE)
    .map(([oracleId]) => oracleId);
}

/**
 * A filter list's cards, with their full data from the every-card files.
 * Fails if the search file or a card file can't be loaded (e.g. offline,
 * for one never loaded before).
 */
export async function filterListCards(filters: Filters): Promise<Card[]> {
  const search = await loadSearchFile();
  return cardsWithIds(listIds(search.cards, filters));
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
 * player leaves its name empty: "Pauper blue instants", "Pioneer-legal
 * red or green creatures", "Every card, mana value 0, 1 or 2"
 */
export function describe(filters: Filters): string {
  const { source, format, colors, types, typesLeftOut, manaValues } = filters;
  let name = cardWords(colors, types, typesLeftOut);
  if (source === 'every') {
    if (name === 'cards') name = 'every card';
  } else if (format !== null) {
    name = `${formatLabel(format)}${source === 'legal' ? '-legal' : ''} ${name}`;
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

/**
 * Whether a value read back from storage is a filter list, as far as
 * the app relies on it
 */
export function isFilterList(value: unknown): value is FilterList {
  if (typeof value !== 'object' || value === null) return false;
  const list = value as Record<string, unknown>;
  if (typeof list.id !== 'string' || typeof list.name !== 'string') return false;
  if (typeof list.filters !== 'object' || list.filters === null) return false;
  const filters = list.filters as Record<string, unknown>;
  return (
    SOURCES.some((source) => source === filters.source) &&
    (typeof filters.format === 'string' || filters.format === null) &&
    Array.isArray(filters.colors) &&
    Array.isArray(filters.types) &&
    Array.isArray(filters.typesLeftOut) &&
    Array.isArray(filters.manaValues)
  );
}

/** Whether a value read back from storage is a list of either kind */
export function isSavedList(value: unknown): value is SavedList {
  return isFilterList(value) || isCustomList(value);
}
