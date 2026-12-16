// Keeps the progress, what the player chose to learn, their own lists
// and settings on this device, as named text values in the browser's
// IndexedDB (see savedDisk.ts). They are read into memory once, as the
// app opens (openSaved), so the screens read them at once. A save goes
// to the database, and into memory once it is there, so memory always
// holds what is really saved.
//
// Once players have data saved, a change to its shape must carry their
// data over. So the shape has a version number, saved beside the data,
// and each change to the shape adds a step to STEPS that turns the data
// of one version into the next.

import { type CustomList, isCustomList } from './customLists';
import { parseSaved, type SavedLearning } from './learning';
import { parseProgress, type Progress } from './progress';
import { type Disk, openDisk } from './savedDisk';
import { type CardSort, FIRST_META_SORT, META_SORTS, readSort } from './sortCards';

/** Values to save, by key; null removes the key */
type Changes = Record<string, string | null>;

/**
 * Changes the saved data from one version's shape to the next one's: it
 * reads with read and gives back its changes, which are saved with the
 * new version all together. If they can't be (storage full), the step
 * runs again next time.
 */
export type Step = () => Changes;

/**
 * One step per change to the saved data's shape, oldest first: STEPS[0]
 * turns version 1 into version 2, and so on
 */
const STEPS: readonly Step[] = [];

/** The version of the shape this code saves: one more than its steps */
export const VERSION = STEPS.length + 1;

/** Every key the app saves under starts with this */
const PREFIX = 'meta-morphis-';

const VERSION_KEY = 'meta-morphis-version';

/** Storage switched off (some private windows): nothing is read, no save works */
const NO_DISK: Disk = {
  readAll: () => Promise.resolve(new Map()),
  write: () => Promise.resolve(false),
};

/** Where saves go */
let disk: Disk = NO_DISK;
/** Everything saved, as the database holds it */
let memory = new Map<string, string>();
/** The last save, which the next one waits for */
let saving: Promise<unknown> = Promise.resolve();

/**
 * Reads everything saved into memory and brings it to the newest shape.
 * Call it once, before the first screen shows. With storage switched off,
 * the app starts with nothing saved and saves nothing.
 */
export async function openSaved(
  open: () => Promise<Disk> = openDisk,
  steps: readonly Step[] = STEPS,
): Promise<void> {
  try {
    disk = await open();
    memory = await disk.readAll();
  } catch {
    disk = NO_DISK;
    memory = new Map();
  }
  await upgradeSaved(steps);
}

/** The saved text, or null when there is none */
function read(key: string): string | null {
  return memory.get(key) ?? null;
}

/**
 * Saves the changes all together, or none of them; false when they
 * couldn't be saved: storage is full or switched off. Saves run one after
 * another, so changes worked out by a function, run when the save's turn
 * comes, start from what every save before it saved. `replace` removes
 * everything saved first.
 */
function write(changes: Changes | (() => Changes), replace = false): Promise<boolean> {
  const done = saving
    .then(async () => {
      const given = new Map(Object.entries(typeof changes === 'function' ? changes() : changes));
      if (!(await disk.write(given, replace))) return false;
      if (replace) memory = new Map();
      for (const [key, value] of given) {
        if (value === null) memory.delete(key);
        else memory.set(key, value);
      }
      return true;
    })
    // A save that failed in a way nobody foresaw mustn't stop the ones after it
    .catch(() => false);
  saving = done;
  return done;
}

/**
 * Runs the steps from the saved version up to the newest, saving each
 * step's changes with its version, so a step that fails (storage full)
 * is tried again next time from where it stopped.
 *
 * No saved version means version 1: data saved before versions were
 * kept has version 1's shape. A new device counts as version 1 too and
 * runs every step over nothing saved, so a step must leave missing
 * values missing. The version is then saved, whatever data follows, so
 * the data is never taken for an older shape. A saved version newer than
 * this code's (an older copy of the app still open) is left alone.
 */
async function upgradeSaved(steps: readonly Step[]): Promise<void> {
  const saved = read(VERSION_KEY);
  let version = versionOf(saved);
  while (version <= steps.length) {
    const step = steps[version - 1];
    const next = String(version + 1);
    if (!(await write(() => ({ ...step(), [VERSION_KEY]: next })))) return;
    version++;
  }
  if (saved === null) await write({ [VERSION_KEY]: String(version) });
}

/** The version a saved version number stands for: none or nonsense is 1 */
function versionOf(saved: string | null): number {
  const version = saved === null ? 1 : Number(saved);
  return Number.isInteger(version) && version >= 1 ? version : 1;
}

/** Everything the app has saved, as text by key, and the version of its shape */
export interface SavedData {
  version: number;
  values: Record<string, string>;
}

/**
 * Everything the app has saved, for a backup (see backup.ts). Each value
 * is copied as it is, so a key no longer read, waiting for a step to turn
 * it into a new one, goes along too. Read from memory at once, so the
 * share sheet can still open in the tap that asked for it.
 */
export function allSaved(): SavedData {
  const values: Record<string, string> = {};
  for (const [key, value] of memory) {
    if (key !== VERSION_KEY) values[key] = value;
  }
  // The version the steps reached: lower than VERSION if one failed
  return { version: versionOf(read(VERSION_KEY)), values };
}

/**
 * Puts `saved` in place of everything the app has saved, all at once:
 * what it lacks is gone afterwards. Values under keys that aren't the
 * app's are left out. The screens have read the old values already, so
 * reload the page after it: the steps run from the backup's version as
 * it opens.
 *
 * False when storage is full or switched off, and then nothing changed.
 */
export function replaceSaved(saved: SavedData): Promise<boolean> {
  const after: Changes = {};
  for (const [key, value] of Object.entries(saved.values)) {
    if (key.startsWith(PREFIX) && key !== VERSION_KEY) after[key] = value;
  }
  after[VERSION_KEY] = String(saved.version);
  return write(after, true);
}

const KEY = 'meta-morphis-progress';

export function loadProgress(): Progress {
  return parseProgress(read(KEY));
}

export function saveProgress(progress: Progress): Promise<boolean> {
  // Not saved: the app still works, it just won't remember this session
  return write({ [KEY]: JSON.stringify(progress) });
}

const LEARNING_KEY = 'meta-morphis-learning';

/** What the player was learning last time (see learning.ts) */
export function loadLearning(): SavedLearning {
  return parseSaved(read(LEARNING_KEY));
}

export function saveLearning(saved: SavedLearning): Promise<boolean> {
  // Not saved: the player chooses again next time
  return write({ [LEARNING_KEY]: JSON.stringify(saved) });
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
  void write({ [ORDER_KEY]: made });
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

export function saveColumns(columns: number, landscape: boolean): Promise<boolean> {
  // Not saved: the list starts with as many as fit next time
  return write({ [landscape ? LANDSCAPE_COLUMNS_KEY : COLUMNS_KEY]: String(columns) });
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

export function saveMetaSort(sort: CardSort): Promise<boolean> {
  // Not saved: the most played come first again next time
  return write({ [META_SORT_KEY]: sort });
}

const SOUNDS_KEY = 'meta-morphis-sounds';

/** Whether answers make a sound: on unless the player turned them off */
export function loadSoundsOn(): boolean {
  return read(SOUNDS_KEY) !== 'off';
}

export function saveSoundsOn(on: boolean): Promise<boolean> {
  // Not saved: sounds are on again next time
  return write({ [SOUNDS_KEY]: on ? 'on' : 'off' });
}

const LAST_BACKUP_KEY = 'meta-morphis-last-backup';

/** The day of the last backup made on this device ("2026-12-13"), or null if none */
export function loadLastBackup(): string | null {
  const saved = read(LAST_BACKUP_KEY);
  return saved !== null && /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : null;
}

export function saveLastBackup(day: string): Promise<boolean> {
  // Not saved: the player is reminded to back up sooner than needed
  return write({ [LAST_BACKUP_KEY]: day });
}

/** The ids of the player's lists, in the order they were made */
const LIST_ORDER_KEY = 'meta-morphis-lists';
/**
 * Each list is saved on its own, under this and its id, so a change to
 * one never writes the others
 */
const LIST_KEY = 'meta-morphis-list-';

/** The saved lists' ids, in order */
function listOrder(): string[] {
  try {
    const saved: unknown = JSON.parse(read(LIST_ORDER_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  } catch {
    // Not readable: as if there were none
    return [];
  }
}

/** The player's own lists (see customLists.ts), in the order they were made */
export function loadLists(): CustomList[] {
  return listOrder().flatMap((id) => {
    try {
      const list: unknown = JSON.parse(read(LIST_KEY + id) ?? 'null');
      return isCustomList(list) ? [list] : [];
    } catch {
      // Not readable: passed over
      return [];
    }
  });
}

/**
 * Saves a new or changed list, alone; a new one goes last. False when it
 * could not be saved: storage is full or switched off. A list holds its
 * cards' ids, about 39 bytes a card.
 */
export function saveList(list: CustomList): Promise<boolean> {
  return write(() => {
    const order = listOrder();
    const changes: Changes = { [LIST_KEY + list.id]: JSON.stringify(list) };
    if (!order.includes(list.id)) changes[LIST_ORDER_KEY] = JSON.stringify([...order, list.id]);
    return changes;
  });
}

export function deleteList(id: string): Promise<boolean> {
  return write(() => ({
    [LIST_KEY + id]: null,
    [LIST_ORDER_KEY]: JSON.stringify(listOrder().filter((each) => each !== id)),
  }));
}
