import { afterEach, expect, test, vi } from 'vitest';

import { makeBackup, readBackup, remindToBackUp, restoreBackup } from './backup';
import { EMPTY_PROGRESS, type Progress } from './progress';
import { VERSION } from './storage';

/**
 * A stand-in for the browser's localStorage, with what it holds to begin
 * with. `failAt` makes that save (1 the first) fail, as when storage is full.
 */
function fakeStorage(start: Record<string, string>, failAt?: number) {
  const values = new Map(Object.entries(start));
  let saves = 0;
  vi.stubGlobal('localStorage', {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saves++;
      if (saves === failAt) throw new Error('storage is full');
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const PHONE = {
  'meta-morphis-version': String(VERSION),
  'meta-morphis-progress': '{"cards":{"a":{"level":2}}}',
  'meta-morphis-custom-lists': '[{"id":"x","name":"Mine","ids":["a"]}]',
  'meta-morphis-sounds': 'off',
};

/** Another site's value on the same address: neither backed up nor touched */
const OTHER = { 'other-app': 'kept' };

test('a backup restored on another device brings back everything saved', () => {
  fakeStorage({ ...PHONE, ...OTHER });
  const { name, text } = makeBackup('2026-12-13');
  expect(name).toBe('metamorphis-backup-2026-12-13.json');

  const app = fakeStorage({
    'meta-morphis-progress': '{"cards":{}}',
    'meta-morphis-columns': '4',
    ...OTHER,
  });
  const read = readBackup(text);
  if (!('backup' in read)) throw new Error(read.problem);
  expect(read.backup.made).toBe('2026-12-13');
  expect(restoreBackup(read.backup)).toBe(true);
  // The columns, saved only on the second device, are gone, and the
  // backup restored is the last one
  expect(Object.fromEntries(app)).toEqual({
    ...PHONE,
    ...OTHER,
    'meta-morphis-last-backup': '2026-12-13',
  });
});

test('restoring sets the last backup to the backup restored, not the one before it', () => {
  fakeStorage({ ...PHONE, 'meta-morphis-last-backup': '2026-10-01' });
  const read = readBackup(makeBackup('2026-12-13').text);
  if (!('backup' in read)) throw new Error(read.problem);
  const app = fakeStorage({});
  expect(restoreBackup(read.backup)).toBe(true);
  expect(app.get('meta-morphis-last-backup')).toBe('2026-12-13');
});

/** Progress with this many cards seen, the first lesson on `first` */
function seen(count: number, first: string): Progress {
  const card = { right: 1, wrong: 0, box: 1, due: first };
  const cards = Object.fromEntries(Array.from({ length: count }, (_, i) => [`c${i}`, card]));
  return { ...EMPTY_PROGRESS, cards, lessonDays: [first] };
}

test('Home reminds to back up 30 days after the last backup', () => {
  const progress = seen(100, '2026-01-01');
  expect(remindToBackUp(progress, '2026-11-15', '2026-12-14')).toBe(false);
  expect(remindToBackUp(progress, '2026-11-14', '2026-12-14')).toBe(true);
});

test('with no backup yet, Home reminds 30 days after the first lesson', () => {
  expect(remindToBackUp(seen(100, '2026-11-15'), null, '2026-12-14')).toBe(false);
  expect(remindToBackUp(seen(100, '2026-11-14'), null, '2026-12-14')).toBe(true);
  expect(remindToBackUp(EMPTY_PROGRESS, null, '2026-12-14')).toBe(false);
});

test('Home stays quiet until 100 cards are seen', () => {
  expect(remindToBackUp(seen(99, '2026-01-01'), null, '2026-12-14')).toBe(false);
});

test('a file that is not a backup is turned down', () => {
  for (const text of [
    'hello',
    'null',
    '{}',
    '{"app":"Other","version":1,"made":"2026-12-13","saved":{}}',
    '{"app":"MetaMorphis","version":0,"made":"2026-12-13","saved":{}}',
    '{"app":"MetaMorphis","version":1,"made":"Dec 13","saved":{}}',
    '{"app":"MetaMorphis","version":1,"made":"2026-12-13","saved":{"meta-morphis-sounds":1}}',
  ]) {
    expect(readBackup(text)).toEqual({ problem: "This file isn't a MetaMorphis backup." });
  }
});

test('a backup from a newer version is turned down', () => {
  const text = JSON.stringify({
    app: 'MetaMorphis',
    version: VERSION + 1,
    made: '2026-12-13',
    saved: {},
  });
  const read = readBackup(text);
  expect('problem' in read && read.problem).toMatch(/newer version/);
});

test('a backup that does not fit leaves what was saved as it was', () => {
  fakeStorage(PHONE);
  const { text } = makeBackup('2026-12-13');
  const read = readBackup(text);
  if (!('backup' in read)) throw new Error(read.problem);

  const before = { 'meta-morphis-progress': '{"cards":{}}', ...OTHER };
  // The second of the backup's values doesn't fit
  const app = fakeStorage(before, 2);
  expect(restoreBackup(read.backup)).toBe(false);
  expect(Object.fromEntries(app)).toEqual(before);
});
