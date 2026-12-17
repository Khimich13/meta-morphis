// A format's lists of most played cards: its file has every card its
// decks play, the most played first, and a list takes the first 50, 100
// or 200 of them that are of the colors and types the player chose,
// and of none of those left out, by the filters' rules (see filters.ts).
// Worked out here from the file, so another choice needs no download
// and works offline at once.
// No React and no browser storage in here, so it can be tested alone.

import { type Card, formatLabel } from './cards';
import {
  ANY_COLOR,
  cardWords,
  type ColorChoice,
  type ColorField,
  COLORS,
  hasColors,
  hasTypes,
  type TypeChoice,
  TYPES,
} from './filters';

/** How many of a format's most played cards a list can take */
export const META_SIZES = [50, 100, 200] as const;
export type MetaSize = (typeof META_SIZES)[number];

/** Which of a format's most played cards its list takes: its colors and types as filters' */
export interface MetaChoice extends ColorChoice, TypeChoice {
  /** The list takes the first this many of the cards that match */
  size: MetaSize;
}

/**
 * The list a new player starts on: a format's 50 most played nonland
 * cards. Lands would take many of its places (20 of Modern's 50 most
 * played on 2026-12-02, fetch lands and shock lands), and teach less.
 */
export const FIRST_CHOICE: MetaChoice = {
  size: 50,
  colorFields: [ANY_COLOR],
  types: [],
  typesLeftOut: ['land'],
};

/**
 * A format's list: the first `size` of its cards, most played first,
 * that match the choice. Fewer when not that many match.
 */
export function metaCards(cards: readonly Card[], choice: MetaChoice): Card[] {
  return cards
    .filter(
      (card) =>
        hasColors(card.colors, choice.colorFields) &&
        hasTypes(card.type_line, choice.types, choice.typesLeftOut),
    )
    .slice(0, choice.size);
}

/** "Pauper's 50 most played blue creatures", "Modern's 100 most played nonland cards" */
export function metaListName(format: string, choice: MetaChoice): string {
  const cards = cardWords(choice);
  return `${formatLabel(format)}'s ${choice.size} most played ${cards}`;
}

/**
 * A choice saved earlier, read back from its JSON, if that is what it
 * holds; the first choice otherwise: nothing saved, or something this
 * app doesn't know. Its colors and types are kept in the order of
 * COLORS and TYPES, as the buttons keep them.
 */
export function readMetaChoice(saved: unknown): MetaChoice {
  if (typeof saved !== 'object' || saved === null) return FIRST_CHOICE;
  const fields = saved as Record<string, unknown>;
  const size = META_SIZES.find((each) => each === fields.size);
  const savedFields = Array.isArray(fields.colorFields) ? (fields.colorFields as unknown[]) : [];
  const colorFields = savedFields.flatMap((field) => readColorField(field) ?? []);
  const types = known(TYPES, fields.types);
  const typesLeftOut = known(TYPES, fields.typesLeftOut);
  if (
    size === undefined ||
    // The first is always there; one that can't be read spoils them all
    savedFields.length === 0 ||
    colorFields.length < savedFields.length ||
    types === null ||
    typesLeftOut === null
  ) {
    return FIRST_CHOICE;
  }
  return { size, colorFields, types, typesLeftOut };
}

/** A Colors field saved in a choice, or null if it holds something else */
function readColorField(saved: unknown): ColorField | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const fields = saved as Record<string, unknown>;
  const colors = known(COLORS, fields.colors);
  const colorsLeftOut = known(COLORS, fields.colorsLeftOut);
  return colors === null || colorsLeftOut === null ? null : { colors, colorsLeftOut };
}

/** The values of `all` a saved array holds, in the order of `all`; null if it holds anything else */
function known<T>(all: readonly T[], saved: unknown): T[] | null {
  if (!Array.isArray(saved) || !saved.every((value) => all.includes(value as T))) return null;
  return all.filter((value) => saved.includes(value));
}
