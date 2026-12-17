// Full card names suggested while the player types one in a list's Cards
// box (see CardsField), found in the search file's rows, which the edit
// screen has loaded already: no download of its own, and a look through
// some 32,000 short names takes about a millisecond a letter typed.

import { cardNamesFrom, nameInLine, nameKey } from './customLists';
import { namesOf, type SearchRow } from './search';

/** The most names suggested at once: what fits above the phone's keyboard */
export const MOST_SUGGESTED = 5;

/** Fewer letters typed than this find too many cards to be of use */
const FEWEST_LETTERS = 2;

/** Every card's name, made ready to suggest from */
export interface NameIndex {
  /** The names, the most played first (by EDHREC rank), then by name */
  names: string[];
  /** Each name's card's oracle id, in the same order */
  ids: string[];
  /**
   * Each card's names as nameKey compares them, in the same order: its
   * name in the app and its other ones (namesOf), joined by " // ". A
   * word of any of them finds the card; what is typed, without slashes,
   * never runs from one name into the next.
   */
  keys: string[];
  /** The full names, as nameKey gives them, that only one card goes by */
  whole: ReadonlySet<string>;
  /**
   * Each name a card is entered by exactly - a full name, other name or
   * half, as rowsByName has them - and the places of the cards it names
   * in `names`, the most played first
   */
  exact: ReadonlyMap<string, number[]>;
}

/** Made once, as the search file comes in */
export function nameIndex(rows: readonly SearchRow[]): NameIndex {
  // The file's rows are in name order, and sort keeps it among cards of
  // the same rank. A card with no rank (on no EDHREC list) goes last.
  const ranked = [...rows].sort((a, b) => (a[7] ?? Infinity) - (b[7] ?? Infinity));
  const names = ranked.map((row) => row[1]);
  const ids = ranked.map((row) => row[0]);
  const keys = ranked.map((row) => namesOf(row).map(nameKey).join(' // '));
  return { names, ids, keys, whole: namesOfOne(rows), exact: exactNames(ranked) };
}

/** NameIndex's `exact`, from the rows the most played first */
function exactNames(ranked: readonly SearchRow[]): Map<string, number[]> {
  const exact = new Map<string, number[]>();
  ranked.forEach((row, place) => {
    const keys = namesOf(row).flatMap((name) => [name, ...name.split(' // ')].map(nameKey));
    for (const key of new Set(keys)) exact.set(key, [...(exact.get(key) ?? []), place]);
  });
  return exact;
}

/**
 * The full names, as nameKey gives them, that only one card goes by. A
 * name two cards go by - Leviathan's, also Summon: Leviathan's other name
 * - isn't whole, so typing it still shows both.
 */
function namesOfOne(rows: readonly SearchRow[]): Set<string> {
  const cards = new Map<string, number>();
  for (const row of rows) {
    for (const key of new Set(namesOf(row).map(nameKey))) {
      cards.set(key, (cards.get(key) ?? 0) + 1);
    }
  }
  return new Set([...cards].filter(([, count]) => count === 1).map(([key]) => key));
}

/**
 * The cards a name being typed could be: those with a word that starts
 * with it, the most played first - but first of all those it names
 * exactly, which the player most likely means: "leviathan" puts
 * Leviathan and Summon: Leviathan before Leviathan Slayer, and "fire"
 * Fire // Ice before Fireball. A player may remember a card by any
 * of its words: "light" finds Lightning Bolt and Chain Lightning,
 * "bolt" finds Lightning Bolt, "petty" Brazen Borrower // Petty Theft,
 * "summon esper" Esper Origins // Esper Maduin (by Scryfall's name).
 * None for a name already whole, so a pasted decklist, or a name just
 * picked, shows nothing. Half a two-part card's name isn't whole: "rags"
 * still finds Rags // Riches, and "claim" Claim // Fame with Claim Jumper
 * and the rest, so the player sees the card it means and can pick it.
 * Nor is a name two cards go by: "leviathan" finds Leviathan and Summon:
 * Leviathan, though the name entered as it is adds Leviathan (see
 * rowsByName in customLists.ts). Nor a card `taken`, by oracle id: one
 * on another line of the box or in the list already (see takenIds), so
 * the same card isn't entered twice.
 */
export function suggestNames(
  index: NameIndex,
  typed: string,
  taken: ReadonlySet<string> = new Set(),
): string[] {
  const key = nameKey(typed);
  if ([...key].length < FEWEST_LETTERS || index.whole.has(key)) return [];
  const named = new Set(index.exact.get(key));
  const found = [...named].filter((i) => !taken.has(index.ids[i])).slice(0, MOST_SUGGESTED);
  const wordStart = ` ${key}`;
  for (let i = 0; i < index.keys.length && found.length < MOST_SUGGESTED; i++) {
    const each = index.keys[i];
    if (named.has(i) || taken.has(index.ids[i])) continue;
    if (each.startsWith(key) || each.includes(wordStart)) found.push(i);
  }
  return found.map((i) => index.names[i]);
}

/**
 * The oracle ids of the cards not to suggest on the box's `line`: those
 * named on its other lines, by any of their names, and those `inList`,
 * the list's own cards
 */
export function takenIds(
  text: string,
  line: TypedLine,
  byName: ReadonlyMap<string, SearchRow>,
  inList: readonly string[],
): Set<string> {
  const others = cardNamesFrom(text.slice(0, line.start) + text.slice(line.end));
  const named = others.flatMap((name) => byName.get(nameKey(name))?.[0] ?? []);
  return new Set([...inList, ...named]);
}

/** The line of the box the caret is on, where the name is being typed */
export interface TypedLine {
  /** Where the line starts in the box's text */
  start: number;
  /** Where it ends: the line break after it, or the text's end */
  end: number;
  /** Its count as written, kept when a name is picked: "4 " */
  count: string;
  /** The name typed so far */
  name: string;
}

/** The line the caret is on; null when it holds no card's name */
export function lineAt(text: string, caret: number): TypedLine | null {
  const start = text.lastIndexOf('\n', caret - 1) + 1;
  const next = text.indexOf('\n', caret);
  const end = next === -1 ? text.length : next;
  const found = nameInLine(text.slice(start, end));
  return found === null ? null : { start, end, ...found };
}

/**
 * The box's text with the line's name made the one picked, and where
 * the caret goes. On the last line a line break follows, so the next
 * name can be typed straight away; on another, the caret stays at the
 * name's end.
 */
export function withName(
  text: string,
  line: TypedLine,
  name: string,
): { text: string; caret: number } {
  const last = line.end === text.length;
  const picked = `${line.count}${name}${last ? '\n' : ''}`;
  return {
    text: text.slice(0, line.start) + picked + text.slice(line.end),
    caret: line.start + picked.length,
  };
}
