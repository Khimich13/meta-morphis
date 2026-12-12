import { afterEach, expect, test, vi } from 'vitest';

import { newList } from './customLists';
import { newFilters } from './filters';
import { FIRST_CHOICE } from './metaLists';
import {
  loadColumns,
  loadLearning,
  loadLists,
  loadOrderSeed,
  loadSoundsOn,
  saveColumns,
  saveLearning,
  saveLists,
  saveSoundsOn,
} from './storage';

/** A stand-in for the browser's localStorage */
function fakeStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('upright and sideways keep their own number of columns', () => {
  fakeStorage();
  expect(loadColumns(false)).toBeNull();
  expect(loadColumns(true)).toBeNull();
  saveColumns(2, false);
  saveColumns(5, true);
  expect(loadColumns(false)).toBe(2);
  expect(loadColumns(true)).toBe(5);
});

test('sounds are on until the player turns them off', () => {
  fakeStorage();
  expect(loadSoundsOn()).toBe(true);
  saveSoundsOn(false);
  expect(loadSoundsOn()).toBe(false);
  saveSoundsOn(true);
  expect(loadSoundsOn()).toBe(true);
});

test('sounds are on when storage is switched off', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('storage is off');
    },
  });
  expect(loadSoundsOn()).toBe(true);
});

test('lists are saved and read back', () => {
  fakeStorage();
  expect(loadLists()).toEqual([]);
  const lists = [newList('Burn'), { ...newList('Blue'), ids: ['a', 'b'] }];
  expect(saveLists(lists)).toBe(true);
  expect(loadLists()).toEqual(lists);
});

test('unreadable saved lists are passed over', () => {
  const values = fakeStorage();
  values.set('meta-morphis-custom-lists', 'not json');
  expect(loadLists()).toEqual([]);
  values.set('meta-morphis-custom-lists', JSON.stringify([{ id: 'a' }, newList('Burn')]));
  expect(loadLists().map((list) => list.name)).toEqual(['Burn']);
  // A list saved as its filters, before filters added cards to lists
  const filterList = { id: 'f', name: 'Pauper', filters: newFilters('pauper') };
  values.set('meta-morphis-custom-lists', JSON.stringify([filterList, newList('Burn')]));
  expect(loadLists().map((list) => list.name)).toEqual(['Burn']);
});

test('saving reports full storage', () => {
  vi.stubGlobal('localStorage', {
    setItem: () => {
      throw new Error('quota exceeded');
    },
  });
  expect(saveLists([newList('Burn')])).toBe(false);
});

test('what is learned is remembered', () => {
  fakeStorage();
  expect(loadLearning()).toEqual({ list: null, meta: null });
  const saved = {
    list: 'abc',
    meta: { kind: 'meta', format: 'modern', choice: FIRST_CHOICE },
  } as const;
  saveLearning(saved);
  expect(loadLearning()).toEqual(saved);
});

test('the order new cards come in is made once, then kept', () => {
  fakeStorage();
  const seed = loadOrderSeed();
  expect(seed).not.toBe('');
  expect(loadOrderSeed()).toBe(seed);
});

test('an order is made even when storage is switched off', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('storage is off');
    },
  });
  expect(loadOrderSeed()).not.toBe('');
});
