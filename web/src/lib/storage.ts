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
import { type CardSort, FIRST_META_SORT, META_SORTS, readSort } from './sortCards';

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

/** Every key the app saves under starts with this */
const PREFIX = 'meta-morphis-';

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
  let version = versionOf(saved);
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

/** The version a saved version number stands for: none or nonsense is 1 */
function versionOf(saved: string | null): number {
  const version = saved === null ? 1 : Number(saved);
  return Number.isInteger(version) && version >= 1 ? version : 1;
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

/** Everything the app has saved, as text by key, and the version of its shape */
export interface SavedData {
  version: number;
  values: Record<string, string>;
}

/** Every key the app has saved under, the version's too */
function savedKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
  } catch {
    // Storage switched off: nothing saved
  }
  return keys;
}

/**
 * Everything the app has saved, for a backup (see backup.ts). Each value
 * is copied as it is, so a key no longer read, waiting for a step to turn
 * it into a new one, goes along too.
 */
export function allSaved(): SavedData {
  upgradeOnce();
  const values: Record<string, string> = {};
  for (const key of savedKeys()) {
    const value = get(key);
    if (key !== VERSION_KEY && value !== null) values[key] = value;
  }
  // The version the steps reached: lower than VERSION if one failed
  return { version: versionOf(get(VERSION_KEY)), values };
}

/**
 * Puts `saved` in place of everything the app has saved: what it lacks
 * is gone afterwards. Values under keys that aren't the app's are left
 * out. The next read runs the steps from the backup's version. The
 * screens have read the old values already, so the page should reload.
 *
 * False when storage is full or switched off; then what was saved before
 * is put back.
 */
export function replaceSaved(saved: SavedData): boolean {
  const before: Record<string, string> = {};
  for (const key of savedKeys()) {
    const value = get(key);
    if (value !== null) before[key] = value;
  }
  const after: Record<string, string> = {};
  for (const [key, value] of Object.entries(saved.values)) {
    if (key.startsWith(PREFIX) && key !== VERSION_KEY) after[key] = value;
  }
  after[VERSION_KEY] = String(saved.version);

  const putInPlace = (values: Record<string, string>): boolean => {
    for (const key of savedKeys()) set(key, null);
    return Object.entries(values).every(([key, value]) => set(key, value));
  };
  // The data here may be in an older shape now: the steps must run again
  upgraded = false;
  if (putInPlace(after)) return true;
  // Was there room for it before? Then there is again, once the
  // backup's values are taken out
  putInPlace(before);
  return false;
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

const META_SORT_KEY = 'meta-morphis-meta-sort';

/**
 * The order the card list shows a format's most played cards in, the
 * same for all of them (see sortCards.ts). Each of the player's lists
 * keeps its own, with the list.
 */
export function loadMetaSort(): CardSort {
  return readSort(read(META_SORT_KEY), META_SORTS, FIRST_META_SORT);
}

export function saveMetaSort(sort: CardSort): void {
  // Not saved: the most played come first again next time
  write(META_SORT_KEY, sort);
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

const LAST_BACKUP_KEY = 'meta-morphis-last-backup';

/** The day of the last backup made on this device ("2026-12-13"), or null if none */
export function loadLastBackup(): string | null {
  const saved = read(LAST_BACKUP_KEY);
  return saved !== null && /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : null;
}

export function saveLastBackup(day: string): void {
  // Not saved: the player is reminded to back up sooner than needed
  write(LAST_BACKUP_KEY, day);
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
