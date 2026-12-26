// Filters: cards picked by what they are - their colors, types, the
// other words of their type line and mana value - the formats they are
// legal in and the sets they were printed in, at which rarity, by the rows of the search
// file (see search.ts). A format's most played cards are
// its meta lists' (see metaLists.ts).
// A list's edit screen adds every card they match to the list,
// which then keeps those cards: the filters aren't saved. Colors, types
// and formats are each chosen or left out; a meta list picks its cards
// by the same color and type rules. Colors, types and type lines take
// the cards with all of a field's, and "+ Or" adds another field:
// blue-red, or green; artifact creatures, or lands.
// No React and no browser storage in here, so it can be tested alone.

import { formatLabel } from './cards';
import { type SearchRow, type SearchSet } from './search';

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
  // A card type by the rules, as on "Kindred Instant — Elf", though it
  // stands before the others as a supertype does
  'kindred',
] as const;
export type CardType = (typeof TYPES)[number];

/**
 * The types in the order a type line writes them, for a list's name:
 * "kindred instants", "enchantment artifacts", "artifact lands", "land
 * creatures", as every card with two of them had it on 2026-12-17
 */
const TYPE_LINE_ORDER: readonly CardType[] = [
  'kindred',
  'enchantment',
  'artifact',
  'land',
  'planeswalker',
  'creature',
  'battle',
  'instant',
  'sorcery',
];

/**
 * The colors of one Colors field: a card fits it when it has every one
 * of `colors` and none of `colorsLeftOut`, as a type line field takes
 * the cards with all its words. A card's own colors, not its color
 * identity: with blue and red chosen, the cards that are both, three-
 * color ones too; leaving out white, black and green too makes it
 * exactly blue-red.
 */
export interface ColorField {
  colors: Color[];
  /** "Nonblue cards" leave out blue; colorless left out leaves colored cards */
  colorsLeftOut: Color[];
}

/**
 * The colors a list takes: a card shows when it fits any of the fields
 * (see ColorField), "blue-red or green", or none has a color chosen or
 * left out
 */
export interface ColorChoice {
  /** The first field's is always there, empty or not; another is added by "+ Or" */
  colorFields: ColorField[];
}

/** A Colors field with nothing chosen or left out: any color */
export const ANY_COLOR: ColorField = { colors: [], colorsLeftOut: [] };

/**
 * A field's colors after the player taps one: each goes from neither to
 * chosen, to left out, and back to neither, as a type does (see
 * cycleType). Colorless chosen takes out the colors chosen, and a color
 * chosen takes out colorless: no card is both.
 */
export function cycleColor({ colors, colorsLeftOut }: ColorField, tapped: Color): ColorField {
  const [chosen, leftOut] = cycle(COLORS, colors, colorsLeftOut, tapped);
  const added = chosen.includes(tapped) && !colors.includes(tapped);
  const other = (color: Color) => (tapped === 'C') !== (color === 'C');
  return {
    colors: added ? chosen.filter((color) => !other(color)) : chosen,
    colorsLeftOut: leftOut,
  };
}

/** Whether a Colors field has a color chosen or left out: an empty one counts for nothing */
export function hasColorChoice({ colors, colorsLeftOut }: ColorField): boolean {
  return colors.length > 0 || colorsLeftOut.length > 0;
}

/** A color left out, as Magic writes it: "nonblue", and "colored" for colorless */
export function colorLeftOutWord(color: Color): string {
  return color === 'C' ? 'colored' : `non${COLOR_NAMES[color]}`;
}

/**
 * The types of one Types field: a card fits it when its front has every
 * one of `types` and none of `typesLeftOut`, as a Colors field takes the
 * cards with all its colors: with artifact and creature chosen, artifact
 * creatures; with artifact chosen and creature left out, noncreature
 * artifacts.
 */
export interface TypeField {
  /** The types on a card's front: an artifact creature is both */
  types: CardType[];
  /** "Noncreature artifacts" leave out creature */
  typesLeftOut: CardType[];
}

/**
 * The types a list takes: a card shows when it fits any of the fields
 * (see TypeField), "artifact creatures or lands", or none has a type
 * chosen or left out
 */
export interface TypeChoice {
  /** The first field's is always there, empty or not; another is added by "+ Or" */
  typeFields: TypeField[];
}

/** A Types field with nothing chosen or left out: any type */
export const ANY_TYPE: TypeField = { types: [], typesLeftOut: [] };

/** The types no card has with another, but Kindred: no card is an instant and a creature */
const SPELL_TYPES: readonly CardType[] = ['instant', 'sorcery'];

/**
 * A field's types after the player taps one: each goes from neither to
 * chosen, to left out, and back to neither. Kept in the order of TYPES,
 * as toggle keeps them. An instant or a sorcery chosen takes out the
 * other types chosen, and another type chosen takes them out, as no
 * card is both; Kindred stays, as on "Kindred Instant — Elf".
 */
export function cycleType({ types, typesLeftOut }: TypeField, tapped: CardType): TypeField {
  const [chosen, leftOut] = cycle(TYPES, types, typesLeftOut, tapped);
  const added = chosen.includes(tapped) && !types.includes(tapped);
  const spell = (type: CardType) => SPELL_TYPES.includes(type);
  const together = (type: CardType) =>
    type === tapped ||
    type === 'kindred' ||
    tapped === 'kindred' ||
    (!spell(type) && !spell(tapped));
  return { types: added ? chosen.filter(together) : chosen, typesLeftOut: leftOut };
}

/** Whether a Types field has a type chosen or left out: an empty one counts for nothing */
export function hasTypeChoice({ types, typesLeftOut }: TypeField): boolean {
  return types.length > 0 || typesLeftOut.length > 0;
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
  return capitalized(words);
}

/**
 * A word of a type line, besides the card types the Types filter has:
 * a supertype, before the dash (Legendary, Snow), or a subtype, after
 * it (Elf, Equipment, Aura, Forest, Adventure, Jace)
 */
export interface TypeLineWord {
  word: string;
  /** Before the dash, so written before the subtypes */
  supertype: boolean;
}

/**
 * The type lines a list takes, each the words chosen in one Type line
 * field: a card shows when it has every word of any one of them -
 * ["Legendary Elf"] or ["Goblin Warrior"] - or none has a word. Chosen
 * only, never left out. Only as the type line has them, on any face, as
 * on Scryfall: a changeling, which has every creature type, isn't an
 * Elf unless its type line says so.
 */
export interface TypeLineChoice {
  /** Each one's words in the order a type line has them (see toggleTypeLineWord); the first field's is always there, empty or not */
  typeLines: TypeLineWord[][];
}

/**
 * A type line's words after the player taps one: put in, or taken out
 * if it was there. Kept as a type line writes them, the supertypes
 * first, so "Legendary Elf Warrior" is named the same however it was
 * tapped.
 */
export function toggleTypeLineWord(
  line: readonly TypeLineWord[],
  tapped: TypeLineWord,
): TypeLineWord[] {
  const after = line.some(({ word }) => word === tapped.word)
    ? line.filter(({ word }) => word !== tapped.word)
    : [...line, tapped];
  return after.sort(
    (a, b) => Number(b.supertype) - Number(a.supertype) || a.word.localeCompare(b.word),
  );
}

/**
 * The subtypes written in two words; every other is one word, so the
 * words after a type line's dash are each a subtype but these
 */
const TWO_WORD_SUBTYPES = ['Time Lord'];

/**
 * A type line's words, every face's ("Legendary Creature — Human
 * Werewolf // Legendary Creature — Werewolf"): those before the dash,
 * the card types with them, and the subtypes after it
 */
function typeLineParts(typeLine: string): { before: string[]; subtypes: string[] } {
  const before: string[] = [];
  const subtypes: string[] = [];
  for (const face of typeLine.split(' // ')) {
    const [types, after = ''] = face.split('—');
    before.push(...types.split(/\s+/).filter((word) => word !== ''));
    const words = after.split(/\s+/).filter((word) => word !== '');
    for (let at = 0; at < words.length; at++) {
      const two = `${words[at]} ${words[at + 1]}`;
      if (TWO_WORD_SUBTYPES.includes(two)) {
        subtypes.push(two);
        at++;
      } else subtypes.push(words[at]);
    }
  }
  return { before, subtypes };
}

/** A card type, Kindred too, which the Types filter has rather than the type line's */
function isCardType(word: string): boolean {
  return (TYPES as readonly string[]).includes(word.toLowerCase());
}

/**
 * Every word on the type lines of these rows but the card types, the
 * most cards first (Human, Legendary, Warrior, Aura…), then A to Z: the
 * ones a list's edit screen offers
 */
export function typeLineWordsOf(rows: readonly SearchRow[]): TypeLineWord[] {
  const cards = new Map<string, number>();
  const supertypes = new Set<string>();
  for (const [, , , , typeLine] of rows) {
    const { before, subtypes } = typeLineParts(typeLine);
    const words = new Set(subtypes);
    for (const word of before) {
      if (isCardType(word)) continue;
      words.add(word);
      supertypes.add(word);
    }
    // Once a card, whichever faces have it
    for (const word of words) cards.set(word, (cards.get(word) ?? 0) + 1);
  }
  return [...cards]
    .sort(([a, aCards], [b, bCards]) => bCards - aCards || a.localeCompare(b))
    .map(([word]) => ({ word, supertype: supertypes.has(word) }));
}

/**
 * The words to show as the player types in the dropdown's box, in the
 * order of `all`: those with a word that starts with what is typed,
 * whatever its case, so "gob" finds Goblin and "lord" Time Lord. All of
 * them while the box is empty.
 */
export function findTypeLineWords(all: readonly TypeLineWord[], typed: string): TypeLineWord[] {
  const start = typed.trim().toLowerCase();
  if (start === '') return [...all];
  return all.filter(({ word }) =>
    word
      .toLowerCase()
      .split(' ')
      .some((part) => part.startsWith(start)),
  );
}

/**
 * Whether a card of this type line has every word of any of the type
 * lines chosen, on any of its faces - a Kindred Instant — Elf, or a card
 * whose back is an Elf, is an Elf an opponent may show - or none has a
 * word
 */
export function hasTypeLine(typeLine: string, typeLines: readonly TypeLineWord[][]): boolean {
  const chosen = typeLines.filter((line) => line.length > 0);
  if (chosen.length === 0) return true;
  const card = wordsOf(typeLine);
  return chosen.some((line) => line.every(({ word }) => card.has(word)));
}

/**
 * Each type line's words, every face's, the card types with them: read
 * once and kept while the app is open, as a Type line field's list
 * counts its words through every card at each tap (see
 * typeLineWordCounts). Some 10,000 type lines, many cards sharing one.
 */
const typeLinesRead = new Map<string, ReadonlySet<string>>();

/** A type line's words, from typeLinesRead */
function wordsOf(typeLine: string): ReadonlySet<string> {
  let words = typeLinesRead.get(typeLine);
  if (words === undefined) {
    const { before, subtypes } = typeLineParts(typeLine);
    words = new Set([...before, ...subtypes]);
    typeLinesRead.set(typeLine, words);
  }
  return words;
}

/** What one Type line field's list offers (see typeLineWordCounts) */
export interface WordCounts {
  /** How many cards have all the field's words and pass the other filters */
  cards: number;
  /** Each word on those cards, and how many of them have it: what each would leave if added */
  counts: ReadonlyMap<string, number>;
}

/**
 * The words a Type line field can still add, and how many cards each
 * would leave: those on the cards that pass the other filters and
 * have every word the field has. The other type lines don't count:
 * they are other cards a list may take ("or"), not this field's.
 */
export function typeLineWordCounts(
  rows: readonly SearchRow[],
  filters: Filters,
  field: number,
): WordCounts {
  const others = { ...filters, typeLines: [[]] };
  const line = filters.typeLines[field] ?? [];
  let cards = 0;
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!matches(row, others)) continue;
    const words = wordsOf(row[4]);
    if (!line.every(({ word }) => words.has(word))) continue;
    cards++;
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return { cards, counts };
}

/**
 * One type line's words, as its field and a list's name show them:
 * "Legendary Elf Warrior", each word as the type line writes it,
 * capital and all
 */
export function typeLineWords(line: readonly TypeLineWord[]): string {
  return line.map(({ word }) => word).join(' ');
}

/**
 * The sets a list takes: a card shows when it was printed in any of
 * them, reprints too, as on Scryfall - or none is chosen. Each with its
 * name, for the list's name (see describe).
 */
export interface SetChoice {
  /** In the order the search file has them, the regular sets first (see toggleSet) */
  sets: SearchSet[];
}

/**
 * The sets after the player taps one: put in, or taken out if it was
 * there. Kept in the order of `all`, the search file's, so the same choice is
 * named the same way whatever order it was tapped in.
 */
export function toggleSet(
  all: readonly SearchSet[],
  chosen: readonly SearchSet[],
  tapped: SearchSet,
): SearchSet[] {
  const isChosen = (set: SearchSet) => chosen.some(({ code }) => code === set.code);
  return all.filter((set) => (set.code === tapped.code) !== isChosen(set));
}

/**
 * The sets to show as the player types in the dropdown's box, in the
 * order of `all`: those with a word of their name that starts with what
 * is typed, whatever its case - "dusk" and "house of" find Duskmourn:
 * House of Horror, "comm" every Commander set - and those whose code
 * does, as "blb" finds Bloomburrow. All of them while the box is empty.
 */
export function findSets(all: readonly SearchSet[], typed: string): SearchSet[] {
  const start = typed.trim().toLowerCase();
  if (start === '') return [...all];
  return all.filter(
    ({ code, name }) => code.startsWith(start) || ` ${name.toLowerCase()}`.includes(` ${start}`),
  );
}

/**
 * How many cards each set has that pass the other filters, by code: what
 * it would add to the list. The sets chosen don't count: each is another
 * set the cards may come from ("or"). The rarities chosen count in each
 * set: with Rare, a set's rares. A set with none is left out.
 */
export function setCounts(rows: readonly SearchRow[], filters: Filters): Map<string, number> {
  // The rarities are checked set by set below
  const others = { ...filters, sets: [], rarities: [] };
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!matches(row, others)) continue;
    const [, , , , , , , , , , printedIn, rarityLetters] = row;
    printedIn.forEach((code, at) => {
      if (anyOf(filters.rarities, (rarity) => rarityLetters[at].includes(rarity))) {
        counts.set(code, (counts.get(code) ?? 0) + 1);
      }
    });
  }
  return counts;
}

/** A row's place among those in a row of one group, which a bracket joins; null for a row by itself */
export type GroupPlace = 'first' | 'middle' | 'last' | null;

/**
 * Each set's place in its release, of the sets shown one after another:
 * Bloomburrow first, Bloomburrow Commander last. Told by the sets shown
 * only, as the others may be chosen, not found by what is typed, or have
 * no cards: two of a release are joined without the set they belong to,
 * and one left alone isn't.
 */
export function releasePlaces(shown: readonly SearchSet[]): GroupPlace[] {
  const releases = shown.map(({ code, belongs_to }) => belongs_to ?? code);
  return releases.map((release, at) => {
    const before = releases[at - 1] === release;
    const after = releases[at + 1] === release;
    if (before && after) return 'middle';
    if (before) return 'last';
    return after ? 'first' : null;
  });
}

/** A set as its dropdown's row shows it: "Bloomburrow (BLB)", its code as printed on its cards */
export function setLabel({ code, name }: SearchSet): string {
  return `${name} (${code.toUpperCase()})`;
}

/**
 * The sets chosen, as their dropdown shows them: "Bloomburrow or
 * Foundations", or "Any" when there are none
 */
export function setsSummary(sets: readonly SearchSet[]): string {
  return sets.length === 0 ? 'Any' : joinOr(sets.map(({ name }) => name));
}

/** The rarities to choose from, as the search file writes them; not "s", special (see search.ts) */
export const RARITIES = ['c', 'u', 'r', 'm'] as const;
export type Rarity = (typeof RARITIES)[number];
const RARITY_NAMES: Record<Rarity, string> = {
  c: 'common',
  u: 'uncommon',
  r: 'rare',
  m: 'mythic',
};

/**
 * The rarities a list takes: a card shows when it was printed at any of
 * them in a set chosen - "Bloomburrow" and "Rare" give Bloomburrow's
 * rares - or, with no set chosen, in any set, so Lightning Bolt, common
 * in Magic 2010 and uncommon in Double Masters, shows under both. As
 * Scryfall's e: and r: find a card by one printing with both. None
 * chosen lets every card through.
 */
export interface RarityChoice {
  /** In the order of RARITIES */
  rarities: Rarity[];
}

/** A rarity as its row shows it: "Mythic" */
export function rarityLabel(rarity: Rarity): string {
  return capitalized(RARITY_NAMES[rarity]);
}

/**
 * The rarities chosen, as their dropdown shows them: "Rare or mythic",
 * or "Any" when there are none
 */
export function raritiesSummary(rarities: readonly Rarity[]): string {
  return rarities.length === 0
    ? 'Any'
    : capitalized(joinOr(rarities.map((rarity) => RARITY_NAMES[rarity])));
}

/**
 * Whether the card has a printing in a set chosen at a rarity chosen
 * (see SetChoice and RarityChoice), from its row's printed_in and
 * rarities, each set's at the same place
 */
function hasPrinting(row: SearchRow, { sets, rarities }: SetChoice & RarityChoice): boolean {
  if (sets.length === 0 && rarities.length === 0) return true;
  const [, , , , , , , , , , printedIn, rarityLetters] = row;
  return printedIn.some(
    (code, at) =>
      anyOf(sets, (set) => set.code === code) &&
      anyOf(rarities, (rarity) => rarityLetters[at].includes(rarity)),
  );
}

/** The mana values to choose from: the last stands for itself or more */
export const MANA_VALUES = [0, 1, 2, 3, 4, 5, 6, 7];
const MOST = MANA_VALUES[MANA_VALUES.length - 1];

/**
 * What filters pick. For formats, sets, rarities and mana values, a card
 * shows when it has any of those chosen; none chosen lets every card
 * through. A card with a format left out never shows. A card fits the
 * colors, the types and the type lines when it fits any one of their
 * fields (see ColorChoice, TypeChoice and TypeLineChoice), and the sets
 * and rarities with one printing (see RarityChoice).
 */
export interface Filters
  extends FormatChoice, SetChoice, RarityChoice, ColorChoice, TypeChoice, TypeLineChoice {
  /** MOST is that or more */
  manaValues: number[];
}

/** Filters that pass the cards legal in a format, or every card without one, as a list's edit screen starts */
export function newFilters(format: string | null): Filters {
  return {
    formats: format === null ? [] : [format],
    formatsLeftOut: [],
    sets: [],
    rarities: [],
    colorFields: [ANY_COLOR],
    typeFields: [ANY_TYPE],
    typeLines: [[]],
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
    hasPrinting(row, filters) &&
    hasColors(colors, filters.colorFields) &&
    hasTypes(typeLine, filters.typeFields) &&
    hasTypeLine(typeLine, filters.typeLines) &&
    anyOf(filters.manaValues, (value) => value === Math.min(manaValue, MOST))
  );
}

/**
 * Whether a card of these colors, as Card's colors ("UR", "" when
 * colorless), fits any of the Colors fields - has every color one
 * chooses and none it leaves out - or none has a color
 */
export function hasColors(colors: string, fields: readonly ColorField[]): boolean {
  const has = (color: Color) => (color === 'C' ? colors === '' : colors.includes(color));
  const chosen = fields.filter(hasColorChoice);
  return (
    chosen.length === 0 ||
    chosen.some((field) => field.colors.every(has) && !field.colorsLeftOut.some(has))
  );
}

/**
 * Whether a card of this type line fits any of the Types fields - has
 * every type one chooses and none it leaves out - or none has a type.
 * Its types are the words before the front's dash: a "Legendary
 * Artifact Creature" is an artifact and a creature. The front's only,
 * as the card is in hand: Emeria's Call, "Sorcery // Land", is a
 * sorcery, and an Adventure card a creature.
 */
export function hasTypes(typeLine: string, fields: readonly TypeField[]): boolean {
  const front = typeLine.split(' // ')[0];
  const words = front.split('—')[0].toLowerCase().split(/\s+/);
  const has = (type: CardType) => words.includes(type);
  const chosen = fields.filter(hasTypeChoice);
  return (
    chosen.length === 0 ||
    chosen.some((field) => field.types.every(has) && !field.typesLeftOut.some(has))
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
  kindred: 'kindred cards',
};

/**
 * Filters with fewer details for a list's name, each step leaving out
 * one more of those that matter least: which formats the cards aren't
 * legal in, their mana values, the colors and types left out ("nonblue,
 * noncreature"), the formats they are legal in, their colors, their
 * types, their rarities, their sets, and last the type lines, the
 * closest to what a list of legendary Elves is about
 */
const LESS_DETAIL: ((filters: Filters) => Filters)[] = [
  (filters) => ({ ...filters, formatsLeftOut: [] }),
  (filters) => ({ ...filters, manaValues: [] }),
  (filters) => ({
    ...filters,
    colorFields: leftOutDropped(filters.colorFields, hasColorChoice, ANY_COLOR, (field) => ({
      ...field,
      colorsLeftOut: [],
    })),
    typeFields: leftOutDropped(filters.typeFields, hasTypeChoice, ANY_TYPE, (field) => ({
      ...field,
      typesLeftOut: [],
    })),
  }),
  (filters) => ({ ...filters, formats: [] }),
  (filters) => ({ ...filters, colorFields: [ANY_COLOR] }),
  (filters) => ({ ...filters, typeFields: [ANY_TYPE] }),
  (filters) => ({ ...filters, rarities: [] }),
  (filters) => ({ ...filters, sets: [] }),
  (filters) => ({ ...filters, typeLines: [[]] }),
];

/**
 * Fields without what they leave out, for a shorter name. A field that
 * only left things out is then empty, and takes any card: so do all of
 * them then, or "nonblue or red" would be named "red" though the list
 * has green cards.
 */
function leftOutDropped<F>(
  fields: readonly F[],
  hasChoice: (field: F) => boolean,
  any: F,
  drop: (field: F) => F,
): F[] {
  const dropped = fields.filter(hasChoice).map(drop);
  return dropped.length > 0 && dropped.every(hasChoice) ? dropped : [any];
}

/**
 * A name for a list with these filters, which a new one gets when the
 * player leaves its name empty: "Pauper-legal blue instants", "Pioneer-legal
 * red or green creatures", "Legendary Elf or Goblin creatures",
 * "Modern- or Pauper-legal lands", "Modern-legal cards not legal in
 * Standard", "Red creatures from Bloomburrow", "Rare or mythic cards
 * from Bloomburrow", "Every card, mana value 0, 1 or 2".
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
  const { formats, formatsLeftOut, sets, rarities, manaValues } = filters;
  let name = cardWords(filters);
  // Before everything else the cards are: "rare or mythic green creatures"
  if (rarities.length > 0) {
    name = `${joinOr(rarities.map((rarity) => RARITY_NAMES[rarity]))} ${name}`;
  }
  // Not "every card" then: "Cards from Bloomburrow"
  if (sets.length > 0) name += ` from ${joinOr(sets.map((set) => set.name))}`;
  if (formats.length > 0) {
    // "Modern- or Pauper-legal": each but the last keeps its hyphen
    const last = formats.length - 1;
    const labels = formats.map((format, at) => formatLabel(format) + (at < last ? '-' : ''));
    name = `${joinOr(labels)}-legal ${name}`;
  } else if (name === 'cards' && formatsLeftOut.length === 0) name = 'every card';
  if (formatsLeftOut.length > 0) name += ` not legal in ${joinOr(formatsLeftOut.map(formatLabel))}`;
  if (manaValues.length > 0) name += `, ${manaValue} ${joinOr(manaValues.map(manaValueLabel))}`;
  return capitalized(name);
}

/**
 * What a list's cards are, as its name says it: "blue-red or green
 * creatures", "noncreature artifacts", "nonblue, nonland cards",
 * "colorless noncreature, nonland cards", "artifact creatures or lands",
 * "green Legendary Elf Creatures", "Elf or Goblin Warrior cards", or
 * just "cards". The colors and types left out are written as Magic's
 * rules text writes them, and the type lines as it writes them before
 * "cards" (see typeLineWords): "Elf", never "Elves". After type line
 * words the types take a capital too, as on the card, so the name
 * doesn't read "Legendary Aura enchantments". A meta list has no type
 * lines.
 */
export function cardWords({
  colorFields,
  typeFields,
  typeLines = [],
}: ColorChoice & TypeChoice & Partial<TypeLineChoice>): string {
  const colors = colorFields.filter(hasColorChoice);
  const chosenTypes = typeFields.filter(hasTypeChoice);
  const types = chosenTypes.length === 0 ? [ANY_TYPE] : chosenTypes;
  const lines = joinOr(typeLines.filter((line) => line.length > 0).map(typeLineWords));
  const capital = lines !== '';
  // One Types field's words have the type lines after what it leaves out,
  // "noncreature Elf cards"; with more, the type lines come first, as
  // they are true of every one: "Legendary artifacts or enchantments"
  const typePart =
    types.length === 1
      ? typeFieldWords(types[0], lines, capital)
      : [lines, joinOr(types.map((field) => typeFieldWords(field, '', capital)))]
          .filter((part) => part !== '')
          .join(' ');
  const colorWords = joinOr(colors.map((field) => colorFieldWords(field, ' ')));
  // The types left out go on from the colors left out, as one list:
  // "nonblue, nonland cards", but "red nonland cards"
  const leftOutLast = (colors.at(-1)?.colorsLeftOut.length ?? 0) > 0;
  const leftOutFirst = (types.length === 1 || !capital) && types[0].typesLeftOut.length > 0;
  const between = leftOutLast && leftOutFirst ? ', ' : ' ';
  return [colorWords, typePart].filter((part) => part !== '').join(between);
}

/**
 * One Types field's words, as a list's name has them: those left out,
 * the type lines (`lines`), and the types chosen, the last of them as
 * more than one, in the order a type line writes them: "noncreature
 * artifacts", "artifact creatures", "noncreature, nonland cards",
 * "Legendary Artifact Creatures" with `capital`
 */
function typeFieldWords(
  { types, typesLeftOut }: TypeField,
  lines: string,
  capital: boolean,
): string {
  const word = (words: string) => (capital ? capitalized(words) : words);
  const chosen = TYPE_LINE_ORDER.filter((type) => types.includes(type));
  const last = chosen.at(-1);
  const chosenWords =
    last === undefined
      ? 'cards'
      : chosen.map((type) => word(type === last ? TYPE_PLURALS[type] : type)).join(' ');
  return [typesLeftOut.map((type) => `non${type}`).join(', '), lines, chosenWords]
    .filter((part) => part !== '')
    .join(' ');
}

/**
 * One Colors field's colors, those chosen joined as Magic players say a
 * pair, "blue-red", then those left out after `between`: " " in a list's
 * name ("red nonblue"), ", " in the field ("Red, nonblue")
 */
function colorFieldWords({ colors, colorsLeftOut }: ColorField, between: string): string {
  return [
    colors.map((color) => COLOR_NAMES[color]).join('-'),
    colorsLeftOut.map(colorLeftOutWord).join(', '),
  ]
    .filter((part) => part !== '')
    .join(between);
}

/**
 * One Colors field's colors chosen and left out, as it shows them:
 * "Blue-red", "Red, nonblue", or "" when there are none (see
 * ColorFields in Toggles.tsx for what the field shows then)
 */
export function colorsSummary(field: ColorField): string {
  return capitalized(colorFieldWords(field, ', '));
}

/**
 * One Types field's types chosen and left out, as it shows them:
 * "Artifact creatures", "Noncreature artifacts", or "" when there are
 * none (see TypeFields in Toggles.tsx for what the field shows then)
 */
export function typesSummary(field: TypeField): string {
  return hasTypeChoice(field) ? capitalized(typeFieldWords(field, '', false)) : '';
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

/** Words with a capital first: "Blue or red", "Creatures" */
export function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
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
