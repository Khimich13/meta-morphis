// Keeps the progress, what the player chose to learn and their own
// lists in the browser's localStorage: a small store of named text
// values that survives closing the page. It belongs to this browser on
// this device only.
//
// Once players have data saved, a change to its shape must carry their
// data over. So the shape has a version number, saved beside the data,
// and each change to the shape adds a step to STEPS that turns the data
// of one version into the next.

import { type CustomList, isCustomList } from './customLists';
import { parseSaved, type SavedLearning } from './learning';
import { parseProgress, type Progress } from './progress';

/** Changes the saved data from one version's shape to the next one's */
export type Step = () => void;

/**
 * One step per change to the saved data's shape, oldest first: STEPS[0]
 * turns version 1 into version 2, and so on. A step reads and writes
 * with get and set (not read and write, which wait for the steps), and
 * throws when set gives false, so the step is tried again next time.
 */
const STEPS: readonly Step[] = [];

/** The version of the shape this code saves: one more than its steps */
export const VERSION = STEPS.length + 1;

const VERSION_KEY = 'meta-morphis-version';

/** The saved text, or null when there is none or storage is off */
function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Storage can be switched off, for example in some private windows
    return null;
  }
}

/** False when it could not be saved (storage full or off); null removes the key */
function set(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs the steps from the saved version up to the newest, saving the
 * version after each, so a step that fails (storage full) is tried again
 * next time from where it stopped.
 *
 * No saved version means version 1: data saved before versions were
 * kept has version 1's shape. A new device counts as version 1 too and
 * runs every step over nothing saved, so a step must leave missing
 * values missing. The version is then saved, whatever data follows, so
 * the data is never taken for an older shape. A saved version newer than
 * this code's (an older copy of the app still open) is left alone.
 */
export function upgradeSaved(steps: readonly Step[] = STEPS): void {
  const saved = get(VERSION_KEY);
  let version = saved === null ? 1 : Number(saved);
  if (!Number.isInteger(version) || version < 1) version = 1;
  while (version <= steps.length) {
    try {
      steps[version - 1]();
    } catch {
      // Storage full or switched off: the rest waits for next time
      return;
    }
    version++;
    set(VERSION_KEY, String(version));
  }
  if (saved === null) set(VERSION_KEY, String(version));
}

let upgraded = false;

/**
 * The saved values are read where the app first needs them, in more than
 * one screen, so whichever reads first runs the steps, once a page load.
 * No load then sees data in an old shape, and no save writes the new shape
 * where a step would take it for the old.
 */
function upgradeOnce(): void {
  if (upgraded) return;
  upgraded = true;
  upgradeSaved();
}

/** The saved text, in the newest shape; null when there is none or storage is off */
function read(key: string): string | null {
  upgradeOnce();
  return get(key);
}

/** False when it could not be saved: storage is full or switched off */
function write(key: string, value: string): boolean {
  upgradeOnce();
  return set(key, value);
}

const KEY = 'meta-morphis-progress';

export function loadProgress(): Progress {
  return parseProgress(read(KEY));
}

export function saveProgress(progress: Progress): void {
  // Not saved: the app still works, it just won't remember this session
  write(KEY, JSON.stringify(progress));
}

const LEARNING_KEY = 'meta-morphis-learning';

/** What the player was learning last time (see learning.ts) */
export function loadLearning(): SavedLearning {
  return parseSaved(read(LEARNING_KEY));
}

export function saveLearning(saved: SavedLearning): void {
  // Not saved: the player chooses again next time
  write(LEARNING_KEY, JSON.stringify(saved));
}

const ORDER_KEY = 'meta-morphis-order';

/**
 * What this device shuffles new cards by (see learningOrder in
 * nextLessons.ts): made the first time, then kept, so the cards that come
 * next stay the same and their pictures can be saved ahead
 */
export function loadOrderSeed(): string {
  const saved = read(ORDER_KEY);
  if (saved !== null && saved !== '') return saved;
  // Not crypto.randomUUID, as for a list's id (see newListId). Storage
  // switched off: a new order each time the app opens, as new cards
  // came before it was kept.
  const made = Math.random().toString(36).slice(2);
  write(ORDER_KEY, made);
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
  const saved = Number(read(landscape ? LANDSCAPE_COLUMNS_KEY : COLUMNS_KEY));
  return Number.isInteger(saved) && saved > 0 ? saved : null;
}

export function saveColumns(columns: number, landscape: boolean): void {
  // Not saved: the list starts with as many as fit next time
  write(landscape ? LANDSCAPE_COLUMNS_KEY : COLUMNS_KEY, String(columns));
}

const SOUNDS_KEY = 'meta-morphis-sounds';

/** Whether answers make a sound: on unless the player turned them off */
export function loadSoundsOn(): boolean {
  return read(SOUNDS_KEY) !== 'off';
}

export function saveSoundsOn(on: boolean): void {
  // Not saved: sounds are on again next time
  write(SOUNDS_KEY, on ? 'on' : 'off');
}

const CUSTOM_LISTS_KEY = 'meta-morphis-custom-lists';

/**
 * The player's own lists (see customLists.ts), in the order they were
 * made. Lists saved as filters, before filters added cards to lists
 * instead, are passed over.
 */
export function loadLists(): CustomList[] {
  try {
    const saved: unknown = JSON.parse(read(CUSTOM_LISTS_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isCustomList) : [];
  } catch {
    // Not readable: as if there were none
    return [];
  }
}

/**
 * False when the lists could not be saved: storage is full or switched
 * off. A list holds its cards' ids, about 39 bytes a card.
 */
export function saveLists(lists: readonly CustomList[]): boolean {
  return write(CUSTOM_LISTS_KEY, JSON.stringify(lists));
}
