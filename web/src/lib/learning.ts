// What the player is learning: a format's most played cards, as chosen
// on the Formats screen's Most played tab, or one of their own lists.
// App.tsx keeps it in one value, and beside it the last most played
// cards that loaded; what follows from the two is worked out here.
// No React and no browser storage in here, so it can be tested alone.

import { type CustomList } from './customLists';
import { FIRST_CHOICE, type MetaChoice, metaListName, readMetaChoice } from './metaLists';

/** A format's most played cards: the format, and which of its cards */
export interface MetaLearning {
  kind: 'meta';
  format: string;
  choice: MetaChoice;
}

/** One of the player's own lists, by its id */
export interface ListLearning {
  kind: 'list';
  id: string;
}

export type Learning = MetaLearning | ListLearning;

/**
 * The format whose file the cards being learned come from. Their wrong
 * answers come from its other cards first, and its other cards'
 * pictures stay saved offline. Null for a list of the player's: its
 * cards come from many formats, so none is kept for it.
 */
export function learnedFormat(learning: Learning | null): string | null {
  return learning?.kind === 'meta' ? learning.format : null;
}

/** The player's list being learned; null for a format's most played */
export function learnedList(
  learning: Learning | null,
  lists: readonly CustomList[],
): CustomList | null {
  if (learning?.kind !== 'list') return null;
  return lists.find((list) => list.id === learning.id) ?? null;
}

/** Its name, as Home and the card list show it */
export function learningName(learning: Learning | null, lists: readonly CustomList[]): string {
  if (learning?.kind === 'meta') return metaListName(learning.format, learning.choice);
  return learnedList(learning, lists)?.name ?? '';
}

/**
 * What the Formats screen's Most played tab opens with: the most played
 * cards being learned, else the last that loaded, else no format yet
 */
export function metaShown(
  learning: Learning | null,
  lastMeta: MetaLearning | null,
): { format: string | null; choice: MetaChoice } {
  if (learning?.kind === 'meta') return learning;
  return lastMeta ?? { format: null, choice: FIRST_CHOICE };
}

/**
 * The way back when what is learned fails to load: the last most played
 * cards that did load. Not for the same format, which would fail again.
 */
export function fallback(
  learning: Learning | null,
  lastMeta: MetaLearning | null,
): MetaLearning | null {
  if (lastMeta === null) return null;
  return learning?.kind === 'meta' && learning.format === lastMeta.format ? null : lastMeta;
}

/**
 * What is saved for the next time the app opens: the list open, if one
 * is, and the last most played cards that loaded. Those, not a format
 * chosen since, so the app never reopens on a format it can't show.
 * Kept while a list is open too: the Most played tab shows them, and
 * they open again when that list is deleted.
 */
export interface SavedLearning {
  list: string | null;
  meta: MetaLearning | null;
}

export function toSaved(learning: Learning | null, lastMeta: MetaLearning | null): SavedLearning {
  return { list: learning?.kind === 'list' ? learning.id : null, meta: lastMeta };
}

/**
 * What was saved, from its JSON. Nothing saved, or something this app
 * doesn't know, gives nothing: the player chooses on the Formats screen.
 */
export function parseSaved(text: string | null): SavedLearning {
  let saved: unknown = null;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch {
    // Not JSON: as if nothing were saved
  }
  const fields = isObject(saved) ? saved : {};
  return {
    list: typeof fields.list === 'string' ? fields.list : null,
    meta: readMeta(fields.meta),
  };
}

function readMeta(saved: unknown): MetaLearning | null {
  if (!isObject(saved) || typeof saved.format !== 'string') return null;
  return { kind: 'meta', format: saved.format, choice: readMetaChoice(saved.choice) };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * What the app opens with: the list saved, if the player still has it,
 * else the most played cards saved. Null when there is neither, and the
 * player chooses on the Formats screen.
 */
export function startLearning(saved: SavedLearning, lists: readonly CustomList[]): Learning | null {
  if (saved.list !== null && lists.some((list) => list.id === saved.list)) {
    return { kind: 'list', id: saved.list };
  }
  return saved.meta;
}
