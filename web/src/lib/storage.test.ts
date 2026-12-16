import { expect, test, vi } from 'vitest';

import { newList } from './customLists';
import { fakeDisk } from './fakeDisk';
import { FIRST_CHOICE } from './metaLists';
import {
  deleteList,
  loadColumns,
  loadLearning,
  loadLists,
  loadMetaSort,
  loadOrderSeed,
  loadSoundsOn,
  openSaved,
  saveColumns,
  saveLearning,
  saveList,
  saveMetaSort,
  saveSoundsOn,
  type Step,
  VERSION,
} from './storage';

/**
 * Opens the saved data on a stand-in disk holding `start`, as the app
 * does when it starts, and gives the disk's values as they change. See
 * fakeDisk for `failAt`.
 */
async function opened(
  start: Record<string, string> = {},
  { failAt, steps }: { failAt?: number | 'all'; steps?: readonly Step[] } = {},
) {
  const { disk, values } = fakeDisk(start, failAt);
  await openSaved(() => Promise.resolve(disk), steps);
  return values;
}

/** Opens the app with storage switched off */
function openedOff() {
  return openSaved(() => Promise.reject(new Error('storage is off')));
}

test('upright and sideways keep their own number of columns', async () => {
  await opened();
  expect(loadColumns(false)).toBeNull();
  expect(loadColumns(true)).toBeNull();
  await saveColumns(2, false);
  await saveColumns(5, true);
  expect(loadColumns(false)).toBe(2);
  expect(loadColumns(true)).toBe(5);
});

test('sounds are on until the player turns them off', async () => {
  await opened();
  expect(loadSoundsOn()).toBe(true);
  await saveSoundsOn(false);
  expect(loadSoundsOn()).toBe(false);
  await saveSoundsOn(true);
  expect(loadSoundsOn()).toBe(true);
});

test('with storage switched off, sounds are on and nothing is saved', async () => {
  await openedOff();
  expect(loadSoundsOn()).toBe(true);
  expect(await saveSoundsOn(false)).toBe(false);
  expect(loadSoundsOn()).toBe(true);
});

test('most played cards are most played first until the player sorts them otherwise', async () => {
  await opened();
  expect(loadMetaSort()).toBe('played');
  await saveMetaSort('name');
  expect(loadMetaSort()).toBe('name');
  // An order this app doesn't know
  await opened({ 'meta-morphis-meta-sort': 'price' });
  expect(loadMetaSort()).toBe('played');
});

test('lists are saved and read back, a new one last', async () => {
  const values = await opened();
  expect(loadLists()).toEqual([]);
  const burn = newList('Burn');
  const blue = { ...newList('Blue'), ids: ['a', 'b'] };
  expect(await saveList(burn)).toBe(true);
  expect(await saveList(blue)).toBe(true);
  expect(loadLists()).toEqual([burn, blue]);

  // As the app finds them when it opens again
  await opened(Object.fromEntries(values));
  expect(loadLists()).toEqual([burn, blue]);
});

test('a change to one list saves that list alone, in its place', async () => {
  const { disk } = fakeDisk();
  await openSaved(() => Promise.resolve(disk));
  const burn = newList('Burn');
  const blue = newList('Blue');
  await saveList(burn);
  await saveList(blue);

  const write = vi.spyOn(disk, 'write');
  const sorted = { ...burn, sort: 'name' as const };
  await saveList(sorted);
  const changes = write.mock.calls[0][0];
  expect([...changes.keys()]).toEqual([`meta-morphis-list-${burn.id}`]);
  expect(loadLists()).toEqual([sorted, blue]);
});

test('lists saved one straight after another are all kept', async () => {
  await opened();
  const names = ['Burn', 'Blue', 'Elves'];
  // None waits for the one before: each still finds the others in the order
  await Promise.all(names.map((name) => saveList(newList(name))));
  expect(loadLists().map((list) => list.name)).toEqual(names);
});

test('a deleted list is gone, and the others stay in order', async () => {
  const values = await opened();
  const [burn, blue, elves] = ['Burn', 'Blue', 'Elves'].map((name) => newList(name));
  for (const list of [burn, blue, elves]) await saveList(list);
  expect(await deleteList(blue.id)).toBe(true);
  expect(loadLists()).toEqual([burn, elves]);
  expect(values.has(`meta-morphis-list-${blue.id}`)).toBe(false);
});

test('unreadable saved lists are passed over', async () => {
  const burn = newList('Burn');
  await opened({ 'meta-morphis-lists': 'not json' });
  expect(loadLists()).toEqual([]);
  await opened({
    'meta-morphis-lists': JSON.stringify(['a', 'b', 'gone', burn.id]),
    'meta-morphis-list-a': 'not json',
    'meta-morphis-list-b': JSON.stringify({ id: 'b' }),
    [`meta-morphis-list-${burn.id}`]: JSON.stringify(burn),
  });
  expect(loadLists()).toEqual([burn]);
});

test('saving reports full storage, and nothing changes', async () => {
  await opened({}, { failAt: 'all' });
  expect(await saveList(newList('Burn'))).toBe(false);
  expect(loadLists()).toEqual([]);
});

test('what is learned is remembered', async () => {
  await opened();
  expect(loadLearning()).toEqual({ list: null, meta: null });
  const saved = {
    list: 'abc',
    meta: { kind: 'meta', format: 'modern', choice: FIRST_CHOICE },
  } as const;
  await saveLearning(saved);
  expect(loadLearning()).toEqual(saved);
});

test('the order new cards come in is made once, then kept', async () => {
  const values = await opened();
  const seed = loadOrderSeed();
  expect(seed).not.toBe('');
  await vi.waitFor(() => expect(values.get('meta-morphis-order')).toBe(seed));
  await opened(Object.fromEntries(values));
  expect(loadOrderSeed()).toBe(seed);
});

test('an order is made even when storage is switched off', async () => {
  await openedOff();
  expect(loadOrderSeed()).not.toBe('');
});

test('a new device saves the newest version', async () => {
  const values = await opened();
  expect(values.get('meta-morphis-version')).toBe(String(VERSION));
});

/** Steps that note when they run, and save a value each */
function noting(ran: number[], count: number): Step[] {
  return Array.from({ length: count }, (_, i) => () => {
    ran.push(i + 1);
    return { [`meta-morphis-step-${i + 1}`]: 'done' };
  });
}

test('steps run from the saved version up to the newest, in order', async () => {
  const ran: number[] = [];
  const values = await opened({ 'meta-morphis-version': '2' }, { steps: noting(ran, 3) });
  expect(ran).toEqual([2, 3]);
  expect(values.get('meta-morphis-version')).toBe('4');
  expect(values.has('meta-morphis-step-1')).toBe(false);
  expect(values.get('meta-morphis-step-3')).toBe('done');
});

test('data saved before versions were kept is version 1', async () => {
  const ran: number[] = [];
  const values = await opened({ 'meta-morphis-sounds': 'off' }, { steps: noting(ran, 1) });
  expect(ran).toEqual([1]);
  expect(values.get('meta-morphis-version')).toBe('2');
});

test('a step that could not be saved runs again next time', async () => {
  const ran: number[] = [];
  const steps = noting(ran, 2);
  // The second step's save fails, as when the device is full
  const values = await opened({ 'meta-morphis-version': '1' }, { failAt: 2, steps });
  expect(values.get('meta-morphis-version')).toBe('2');
  expect(values.has('meta-morphis-step-2')).toBe(false);

  const after = await opened(Object.fromEntries(values), { steps });
  expect(ran).toEqual([1, 2, 2]);
  expect(after.get('meta-morphis-version')).toBe('3');
  expect(after.get('meta-morphis-step-2')).toBe('done');
});

test('a version newer than the code is left alone', async () => {
  const ran: number[] = [];
  const values = await opened({ 'meta-morphis-version': '9' }, { steps: noting(ran, 1) });
  expect(ran).toEqual([]);
  expect(values.get('meta-morphis-version')).toBe('9');
});
