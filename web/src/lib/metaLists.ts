// A format's lists of most played cards: its file has every card its
// decks play, the most played first, and a list takes the first 50, 100
// or 200 of them that are of the colors and types the player chose.
// Worked out here from the file, so another choice needs no download
// and works offline at once.
// No React and no browser storage in here, so it can be tested alone.

import { type Card, formatLabel } from './cards';
import {
  type CardType,
  cardWords,
  type Color,
  COLORS,
  hasColors,
  hasTypes,
  TYPES,
} from './filterLists';

/** How many of a format's most played cards a list can take */
export const META_SIZES = [50, 100, 200] as const;
export type MetaSize = (typeof META_SIZES)[number];

/** Which of a format's most played cards its list takes */
export interface MetaChoice {
  /** The list takes the first this many of the cards that match */
  size: MetaSize;
  /**
   * A card's own colors, as a filter list's: with blue and red chosen,
   * blue cards, red cards and cards that are both. None chosen takes
   * every card.
   */
  colors: Color[];
  /** The types on a card's front, any of which it must have: none chosen takes every card */
  types: CardType[];
  /** The types it must have none of: noncreature artifacts leave out creature */
  typesLeftOut: CardType[];
}

/**
 * The list a new player starts on: a format's 50 most played nonland
 * cards. Lands would take many of its places (20 of Modern's 50 most
 * played on 2026-12-02, fetch lands and shock lands), and teach less.
 */
export const FIRST_CHOICE: MetaChoice = {
  size: 50,
  colors: [],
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
        hasColors(card.colors, choice.colors) &&
        hasTypes(card.type_line, choice.types, choice.typesLeftOut),
    )
    .slice(0, choice.size);
}

/** "Pauper's 50 most played blue creatures", "Modern's 100 most played nonland cards" */
export function metaListName(format: string, choice: MetaChoice): string {
  const cards = cardWords(choice.colors, choice.types, choice.typesLeftOut);
  return `${formatLabel(format)}'s ${choice.size} most played ${cards}`;
}

/**
 * A choice saved earlier, as JSON, if that is what the text holds; the
 * first choice otherwise: nothing saved, or something this app doesn't
 * know. Its colors and types are kept in the order of COLORS and TYPES,
 * as the buttons keep them.
 */
export function parseMetaChoice(text: string | null): MetaChoice {
  let saved: unknown = null;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch {
    // Not JSON: as if nothing were saved
  }
  if (typeof saved !== 'object' || saved === null) return FIRST_CHOICE;
  const fields = saved as Record<string, unknown>;
  const size = META_SIZES.find((each) => each === fields.size);
  const colors = known(COLORS, fields.colors);
  const types = known(TYPES, fields.types);
  const typesLeftOut = known(TYPES, fields.typesLeftOut);
  if (size === undefined || colors === null || types === null || typesLeftOut === null) {
    return FIRST_CHOICE;
  }
  return { size, colors, types, typesLeftOut };
}

/** The values of `all` a saved array holds, in the order of `all`; null if it holds anything else */
function known<T>(all: readonly T[], saved: unknown): T[] | null {
  if (!Array.isArray(saved) || !saved.every((value) => all.includes(value as T))) return null;
  return all.filter((value) => saved.includes(value));
}
