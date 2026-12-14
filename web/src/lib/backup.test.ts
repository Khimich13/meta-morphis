import { afterEach, expect, test, vi } from 'vitest';

import { makeBackup, readBackup, restoreBackup } from './backup';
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
  // The columns, saved only on the second device, are gone
  expect(Object.fromEntries(app)).toEqual({ ...PHONE, ...OTHER });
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
