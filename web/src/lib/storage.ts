// Keeps the progress, what the player chose to learn and their own
// lists in the browser's localStorage: a small store of named text
// values that survives closing the page. It belongs to this browser on
// this device only.

import { isSavedList, type SavedList } from './filterLists';
import { type MetaChoice, parseMetaChoice } from './metaLists';
import { parseProgress, type Progress } from './progress';

const KEY = 'meta-morphis-progress';

export function loadProgress(): Progress {
  try {
    return parseProgress(localStorage.getItem(KEY));
  } catch {
    // Storage can be switched off, for example in some private windows
    return parseProgress(null);
  }
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage is full or switched off: the app still works, it just
    // won't remember this session
  }
}

const FORMAT_KEY = 'meta-morphis-format';

/** The format the player chose last time, or null if none was chosen */
export function loadFormat(): string | null {
  try {
    return localStorage.getItem(FORMAT_KEY);
  } catch {
    return null;
  }
}

export function saveFormat(format: string): void {
  try {
    localStorage.setItem(FORMAT_KEY, format);
  } catch {
    // Not remembered: the player is asked again next time
  }
}

const META_KEY = 'meta-morphis-meta';

/**
 * Which of the format's most played cards the player chose to learn
 * last time: how many, and of which colors and types
 */
export function loadMetaChoice(): MetaChoice {
  try {
    return parseMetaChoice(localStorage.getItem(META_KEY));
  } catch {
    return parseMetaChoice(null);
  }
}

export function saveMetaChoice(choice: MetaChoice): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(choice));
  } catch {
    // Not remembered: the first choice is shown next time (see FIRST_CHOICE)
  }
}

const ORDER_KEY = 'meta-morphis-order';

/**
 * What this device shuffles new cards by (see learningOrder in
 * nextLessons.ts): made the first time, then kept, so the cards that come
 * next stay the same and their pictures can be saved ahead
 */
export function loadOrderSeed(): string {
  // Not crypto.randomUUID, as for a list's id (see newListId)
  const made = Math.random().toString(36).slice(2);
  try {
    const saved = localStorage.getItem(ORDER_KEY);
    if (saved !== null && saved !== '') return saved;
    localStorage.setItem(ORDER_KEY, made);
  } catch {
    // Storage switched off: a new order each time the app opens, as
    // new cards came before it was kept
  }
  return made;
}

const COLUMNS_KEY = 'meta-morphis-columns';
const LANDSCAPE_COLUMNS_KEY = 'meta-morphis-columns-landscape';

/**
 * Cards per row in the card list, as last pinched, or null if never.
 * Upright and sideways each keep their own, since a sideways phone has
 * room for about twice as many.
 */
export function loadColumns(landscape: boolean): number | null {
  try {
    const saved = Number(localStorage.getItem(landscape ? LANDSCAPE_COLUMNS_KEY : COLUMNS_KEY));
    return Number.isInteger(saved) && saved > 0 ? saved : null;
  } catch {
    return null;
  }
}

export function saveColumns(columns: number, landscape: boolean): void {
  try {
    localStorage.setItem(landscape ? LANDSCAPE_COLUMNS_KEY : COLUMNS_KEY, String(columns));
  } catch {
    // Not remembered: the list starts with as many as fit next time
  }
}

const SOUNDS_KEY = 'meta-morphis-sounds';

/** Whether answers make a sound: on unless the player turned them off */
export function loadSoundsOn(): boolean {
  try {
    return localStorage.getItem(SOUNDS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveSoundsOn(on: boolean): void {
  try {
    localStorage.setItem(SOUNDS_KEY, on ? 'on' : 'off');
  } catch {
    // Not remembered: sounds are on again next time
  }
}

const CUSTOM_LISTS_KEY = 'meta-morphis-custom-lists';

/**
 * The player's own lists, of cards (see customLists.ts) and of filters
 * (see filterLists.ts), in the order they were made
 */
export function loadLists(): SavedList[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CUSTOM_LISTS_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isSavedList) : [];
  } catch {
    // Switched off, or not readable: as if there were none
    return [];
  }
}

/**
 * False when the lists could not be saved: storage is full or switched
 * off. A list of cards holds every card's data, so a long one takes
 * room; a filter list holds only its filters.
 */
export function saveLists(lists: readonly SavedList[]): boolean {
  try {
    localStorage.setItem(CUSTOM_LISTS_KEY, JSON.stringify(lists));
    return true;
  } catch {
    return false;
  }
}

const OPEN_LIST_KEY = 'meta-morphis-open-list';

/** The id of the player's own list chosen last time, or null for a format's list */
export function loadOpenList(): string | null {
  try {
    return localStorage.getItem(OPEN_LIST_KEY);
  } catch {
    return null;
  }
}

/** null when a format's list is chosen */
export function saveOpenList(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(OPEN_LIST_KEY);
    else localStorage.setItem(OPEN_LIST_KEY, id);
  } catch {
    // Not remembered: the format's list opens next time
  }
}
