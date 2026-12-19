// The player's own lists of cards, made by entering card names - one
// card, or a whole decklist pasted in - and by filters (see filters.ts),
// which narrow the names entered, or pick from every card when there are
// none. Names are found in the search file's rows (see search.ts).
// No React and no browser storage in here, so it can be tested alone;
// storage.ts keeps the lists.

import { type Card } from './cards';
import { type Filters, matches, matchingIds } from './filters';
import { namesOf, type SearchRow } from './search';
import { type CardSort, FIRST_OWN_SORT, OWN_SORTS, readSort } from './sortCards';

export interface CustomList {
  id: string;
  name: string;
  /**
   * Its cards' oracle ids, in the order added. Their data comes from the
   * every-card files when it is needed (see loadedCards.ts): always the
   * latest, and at about 39 bytes a card, a list of thousands still fits
   * in the browser's storage.
   */
  ids: string[];
  /** The order the card list shows it in, if the player chose one (see listSort) */
  sort?: CardSort;
}

/**
 * The order the card list shows a list in, from what it saved (its
 * sort): A to Z, unless the player chose another
 */
export function listSort(saved: CustomList['sort']): CardSort {
  return readSort(saved, OWN_SORTS, FIRST_OWN_SORT);
}

/** The name a new list gets when the player leaves it empty */
export const DEFAULT_LIST_NAME = 'My list';

/**
 * The longest a list's name can be, in letters: room for a deck's name
 * ("Mono-Red Aggro (sideboard)") and most names made from the filters
 * ("Pauper-legal white creatures, mana value 1"). Where a name has too
 * little room on the screen it slides to show the rest (see
 * useSlideWhenLong in oneLine.ts), so a long one costs only the time to
 * read it.
 */
export const MAX_NAME_LENGTH = 40;

/**
 * A new list's name: as the player gave it, or made to fit the room
 * given, in letters (see describe in filters.ts)
 */
export type GivenName = string | ((room: number) => string);

/**
 * A name as a list keeps it: without spaces at either end, and no longer
 * than MAX_NAME_LENGTH (or the room given), cut at a word's end with "…".
 * The name field stops typing there already, and a name made from the
 * filters fits the room it is given (see GivenName). Empty when only
 * spaces were given.
 */
export function listName(given: string, room = MAX_NAME_LENGTH): string {
  const name = given.trim();
  // Counted by letters, not UTF-16 units, so an emoji is never cut in half
  const letters = [...name];
  if (letters.length <= room) return name;
  const cut = letters.slice(0, room - 1).join('');
  // A word the cut ends with is whole when a space or comma follows it,
  // in the cut or just past it: "white creatures," keeps "creatures"
  const whole = /[\s,]$/.test(cut) || /[\s,]/.test(letters[room - 1]);
  // Otherwise cut at the last word's end, unless that would lose more
  // than half the room
  const space = cut.lastIndexOf(' ');
  const words = !whole && space > cut.length / 2 ? cut.slice(0, space) : cut;
  return `${words.replace(/[\s,]+$/, '')}…`;
}

/**
 * Section headings of decklists exported by MTG Arena, MTGO, Moxfield and
 * the like, which are not cards. Compared as nameKey gives them.
 */
const HEADINGS = new Set([
  'deck',
  'main',
  'maindeck',
  'main deck',
  'sideboard',
  'commander',
  'companion',
  'about',
]);

/**
 * The card names in what the player entered, each once, in the order
 * given. One name a line; a decklist's counts ("4 ", "4x "), set codes
 * and collector numbers ("(MH2) 123") and section headings are left out.
 */
export function cardNamesFrom(text: string): string[] {
  const names = new Map<string, string>();
  for (const line of text.split('\n')) {
    const name = nameInLine(line)?.name;
    if (name !== undefined && !names.has(nameKey(name))) names.set(nameKey(name), name);
  }
  return [...names.values()];
}

/**
 * One line of what the player entered: its count as written ("4 ",
 * "4x ", or "" when it has none) and the card's name, without a set code
 * after it. Null for a line with no card: blank, or a heading.
 */
export function nameInLine(line: string): { count: string; name: string } | null {
  const trimmed = line.trim();
  const count = /^\d+x?\s+/i.exec(trimmed)?.[0] ?? '';
  // From the set code to the end of the line: "(MH2) 123 *F*"
  const name = trimmed
    .slice(count.length)
    .replace(/\s+\([a-z0-9]{2,6}\)(\s.*)?$/i, '')
    .trim();
  if (name === '' || name.endsWith(':')) return null;
  if (count === '' && HEADINGS.has(nameKey(name))) return null;
  return { count, name };
}

/**
 * A name as it is compared: without case, accents, commas, apostrophes,
 * colons, slashes or extra spaces - so "lorien revealed" finds Lórien
 * Revealed, "jace the mind sculptor" Jace, the Mind Sculptor, "urzas
 * saga" Urza's Saga, "summon shiva" Summon: Shiva, and "Wear/Tear" or
 * "wear tear" Wear // Tear: on a phone, all of them but the colon are on
 * the keyboard's second page. No two cards' names are the same without
 * them, but Summon: Leviathan's other name (see rowsByName).
 */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[,'‘’]/g, '')
    .replace(/[:/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * The search file's rows by every name a card can be entered by: the
 * full name, its other names (namesOf), and each half of a split,
 * double-faced or adventure card, which the full name writes "Brazen
 * Borrower // Petty Theft". A card's name in the app wins over another
 * card's other name or half of the same name: Leviathan is the card of
 * that name, not Summon: Leviathan.
 */
export function rowsByName(rows: readonly SearchRow[]): Map<string, SearchRow> {
  const byName = new Map<string, SearchRow>();
  for (const row of rows) byName.set(nameKey(row[1]), row);
  for (const row of rows) {
    for (const name of namesOf(row)) {
      for (const each of [name, ...name.split(' // ')]) {
        if (!byName.has(nameKey(each))) byName.set(nameKey(each), row);
      }
    }
  }
  return byName;
}

/** The cards the names entered and the filters pick, before they are added */
export interface Picked {
  /**
   * Their oracle ids, each once: in the order the names were entered,
   * or the search file's order, by name, when none was
   */
  ids: string[];
  /** Names that are no card the app has: a typo, a joke card, a basic land */
  unknown: string[];
  /** Names of cards the filters leave out */
  leftOut: string[];
}

/**
 * The cards a list's edit screen adds: the named cards that pass the
 * filters, or every card that does when no name is entered
 */
export function pickCards(
  rows: readonly SearchRow[],
  byName: ReadonlyMap<string, SearchRow>,
  names: readonly string[],
  filters: Filters,
): Picked {
  if (names.length === 0) return { ids: matchingIds(rows, filters), unknown: [], leftOut: [] };
  // A card entered by two of its names ("Fire", "Ice") is picked once
  const ids = new Set<string>();
  const unknown: string[] = [];
  const leftOut: string[] = [];
  for (const name of names) {
    const row = byName.get(nameKey(name));
    if (row === undefined) unknown.push(name);
    else if (!matches(row, filters)) leftOut.push(name);
    else ids.add(row[0]);
  }
  return { ids: [...ids], unknown, leftOut };
}

/** What adding cards did */
export interface AddedIds {
  list: CustomList;
  added: number;
  /** How many of them the list had already */
  already: number;
}

/**
 * The list with these cards added at its end, in the order given: all
 * but those it has already, so filtering again after a new set adds only
 * the set's cards
 */
export function addIds(list: CustomList, ids: readonly string[]): AddedIds {
  const had = new Set(list.ids);
  const added = ids.filter((id) => !had.has(id));
  return {
    list: { ...list, ids: [...list.ids, ...added] },
    added: added.length,
    already: ids.length - added.length,
  };
}

/** What was just added to a list, for its cards to say, and to undo */
export interface JustAdded {
  /** The list's id */
  id: string;
  /** In words (see addedWords) */
  what: string;
  /** The list's cards as they were before; null when adding them made the list */
  before: string[] | null;
}

/**
 * What adding cards did, in words: "12 added · 3 already there". `leftOut`
 * is how many of the names entered the filters left out.
 */
export function addedWords(added: number, already: number, leftOut: number): string {
  return [
    `${added.toLocaleString()} added`,
    already > 0 ? `${already.toLocaleString()} already there` : null,
    leftOut > 0 ? `${leftOut.toLocaleString()} not matching the filters` : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/** The list without these cards; the cards' progress stays, see progress.ts */
export function removeCards(list: CustomList, oracleIds: ReadonlySet<string>): CustomList {
  return { ...list, ids: list.ids.filter((id) => !oracleIds.has(id)) };
}

/**
 * Whether another of the lists has this name (as listName keeps it).
 * Capitals don't count: "Burn" and "burn" look like the same list in a
 * row of names. The list being renamed, if any, is passed over, so it can
 * change only its capitals.
 */
export function nameTaken(
  lists: readonly CustomList[],
  name: string,
  renamed: string | null = null,
): boolean {
  const key = listName(name).toLocaleLowerCase();
  return lists.some((list) => list.id !== renamed && list.name.toLocaleLowerCase() === key);
}

/**
 * The name a list gets from what was typed to rename it, as listName
 * keeps it; null when it keeps the one it has: nothing was typed, or
 * another list has that name
 */
export function newNameFrom(
  typed: string,
  lists: readonly CustomList[],
  renamed: string | null = null,
): string | null {
  const given = listName(typed);
  return given === '' || nameTaken(lists, given, renamed) ? null : given;
}

/**
 * A name no other list has: the one given, or with a number after it
 * ("My list (2)"), cut shorter to leave room for the number. In
 * brackets, so it isn't read as part of a name that ends in a number:
 * "Pauper-legal creatures, MV 1 (2)", not "MV 1 2".
 */
function freeName(lists: readonly CustomList[], given: GivenName): string {
  const inRoom = (room: number) => listName(typeof given === 'string' ? given : given(room), room);
  let name = inRoom(MAX_NAME_LENGTH);
  for (let number = 2; nameTaken(lists, name); number++) {
    const end = ` (${number})`;
    name = `${inRoom(MAX_NAME_LENGTH - end.length)}${end}`;
  }
  return name;
}

/**
 * The name a new list gets: as listName keeps it, and an empty or blank
 * one becomes DEFAULT_LIST_NAME. A name one of the lists has already gets
 * a number: the player's own names are refused before this (see
 * nameTaken), so it is one the app made, the default or the filters'.
 * A new list's edit screen shows it before the list is made.
 */
export function newListName(name: GivenName, lists: readonly CustomList[] = []): string {
  const given = typeof name === 'string' && listName(name) === '' ? DEFAULT_LIST_NAME : name;
  return freeName(lists, given);
}

/** A new, empty list, named as newListName says */
export function newList(name: GivenName, lists: readonly CustomList[] = []): CustomList {
  return { id: newListId(), name: newListName(name, lists), ids: [] };
}

/** An id for a new list of the player's */
export function newListId(): string {
  // Not crypto.randomUUID: it exists only on https pages, and the app is
  // also opened over plain http on the local network to test on a phone
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Whether a value read back from storage is a list. One saved before
 * lists kept only their cards' ids, with each card's data, is not: it is
 * passed over.
 */
export function isCustomList(value: unknown): value is CustomList {
  if (typeof value !== 'object' || value === null) return false;
  const list = value as Record<string, unknown>;
  return (
    typeof list.id === 'string' &&
    typeof list.name === 'string' &&
    Array.isArray(list.ids) &&
    list.ids.every((id) => typeof id === 'string')
  );
}

/** The shape of data/cards/<key>.json, every card's data, as loadedCards.ts loads it */
export interface CardsFile {
  cards: Card[];
}
