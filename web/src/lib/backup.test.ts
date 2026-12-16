import { expect, test } from 'vitest';

import { makeBackup, readBackup, remindToBackUp, restoreBackup } from './backup';
import { fakeDisk } from './fakeDisk';
import { EMPTY_PROGRESS, type Progress } from './progress';
import { openSaved, VERSION } from './storage';

/**
 * Opens the saved data on a stand-in disk holding `start`, as the app
 * does when it starts, and gives the disk's values as they change.
 * `failAt` makes that save (1 the first) fail, as when the device is full.
 */
async function opened(start: Record<string, string>, failAt?: number) {
  const { disk, values } = fakeDisk(start, failAt);
  await openSaved(() => Promise.resolve(disk));
  return values;
}

const PHONE = {
  'meta-morphis-version': String(VERSION),
  'meta-morphis-progress': '{"cards":{"a":{"level":2}}}',
  'meta-morphis-lists': '["x"]',
  'meta-morphis-list-x': '{"id":"x","name":"Mine","ids":["a"]}',
  'meta-morphis-sounds': 'off',
};

test('a backup restored on another device brings back everything saved', async () => {
  await opened(PHONE);
  const { name, text } = makeBackup('2026-12-13');
  expect(name).toBe('metamorphis-backup-2026-12-13.json');

  const app = await opened({
    'meta-morphis-version': String(VERSION),
    'meta-morphis-progress': '{"cards":{}}',
    'meta-morphis-columns': '4',
  });
  const read = readBackup(text);
  if (!('backup' in read)) throw new Error(read.problem);
  expect(read.backup.made).toBe('2026-12-13');
  expect(await restoreBackup(read.backup)).toBe(true);
  // The columns, saved only on the second device, are gone, and the
  // backup restored is the last one
  expect(Object.fromEntries(app)).toEqual({ ...PHONE, 'meta-morphis-last-backup': '2026-12-13' });
});

test('restoring sets the last backup to the backup restored, not the one before it', async () => {
  await opened({ ...PHONE, 'meta-morphis-last-backup': '2026-10-01' });
  const read = readBackup(makeBackup('2026-12-13').text);
  if (!('backup' in read)) throw new Error(read.problem);
  const app = await opened({});
  expect(await restoreBackup(read.backup)).toBe(true);
  expect(app.get('meta-morphis-last-backup')).toBe('2026-12-13');
});

test("a backup's values that aren't the app's are left out", async () => {
  const text = JSON.stringify({
    app: 'MetaMorphis',
    version: VERSION,
    made: '2026-12-13',
    saved: { 'meta-morphis-sounds': 'off', 'other-app': 'not ours' },
  });
  const read = readBackup(text);
  if (!('backup' in read)) throw new Error(read.problem);
  const app = await opened({});
  expect(await restoreBackup(read.backup)).toBe(true);
  expect(app.has('other-app')).toBe(false);
  expect(app.get('meta-morphis-sounds')).toBe('off');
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

test('a backup that does not fit leaves what was saved as it was', async () => {
  await opened(PHONE);
  const read = readBackup(makeBackup('2026-12-13').text);
  if (!('backup' in read)) throw new Error(read.problem);

  const before = {
    'meta-morphis-version': String(VERSION),
    'meta-morphis-progress': '{"cards":{}}',
  };
  const app = await opened(before, 1);
  expect(await restoreBackup(read.backup)).toBe(false);
  expect(Object.fromEntries(app)).toEqual(before);
});
