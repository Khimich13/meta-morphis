// Full card names suggested while the player types one in a list's Cards
// box (see CardsField), found in the search file's rows, which the edit
// screen has loaded already: no download of its own, and a look through
// some 32,000 short names takes about a millisecond a letter typed.

import { nameInLine, nameKey } from './customLists';
import { type SearchRow } from './search';

/** The most names suggested at once: what fits above the phone's keyboard */
export const MOST_SUGGESTED = 5;

/** Fewer letters typed than this find too many cards to be of use */
const FEWEST_LETTERS = 2;

/** Every card's name, made ready to suggest from */
export interface NameIndex {
  /** The names, the most played first (by EDHREC rank), then by name */
  names: string[];
  /** Each name as nameKey compares it, in the same order */
  keys: string[];
  /** Every card's full name, as nameKey gives it */
  whole: ReadonlySet<string>;
}

/** Made once, as the search file comes in */
export function nameIndex(rows: readonly SearchRow[]): NameIndex {
  // The file's rows are in name order, and sort keeps it among cards of
  // the same rank. A card with no rank (on no EDHREC list) goes last.
  const ranked = [...rows].sort((a, b) => (a[7] ?? Infinity) - (b[7] ?? Infinity));
  const names = ranked.map((row) => row[1]);
  const keys = names.map(nameKey);
  return { names, keys, whole: new Set(keys) };
}

/**
 * The cards a name being typed could be: those with a word that starts
 * with it, the most played first. A player may remember a card by any
 * of its words: "light" finds Lightning Bolt and Chain Lightning,
 * "bolt" finds Lightning Bolt, "petty" Brazen Borrower // Petty Theft.
 * None for a name already whole, so a pasted decklist, or a name just
 * picked, shows nothing. Half a two-part card's name isn't whole: "rags"
 * still finds Rags // Riches, and "claim" Claim // Fame with Claim Jumper
 * and the rest, so the player sees the card it means and can pick it.
 */
export function suggestNames(index: NameIndex, typed: string): string[] {
  const key = nameKey(typed);
  if ([...key].length < FEWEST_LETTERS || index.whole.has(key)) return [];
  const found: string[] = [];
  const wordStart = ` ${key}`;
  for (let i = 0; i < index.keys.length && found.length < MOST_SUGGESTED; i++) {
    const each = index.keys[i];
    if (each.startsWith(key) || each.includes(wordStart)) found.push(index.names[i]);
  }
  return found;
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
