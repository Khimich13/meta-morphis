import { expect, test } from 'vitest';

import { newList } from './customLists';
import {
  fallback,
  learnedFormat,
  learnedList,
  type Learning,
  learningName,
  type MetaLearning,
  metaShown,
  parseSaved,
  startLearning,
  toSaved,
} from './learning';
import { FIRST_CHOICE } from './metaLists';

const pauper: MetaLearning = { kind: 'meta', format: 'pauper', choice: FIRST_CHOICE };
const modern: MetaLearning = { kind: 'meta', format: 'modern', choice: FIRST_CHOICE };
const burn = newList('Burn');
const lists = [newList('Elves'), burn];
const burnOpen: Learning = { kind: 'list', id: burn.id };

test("a format's most played cards come from its file; a list's from none", () => {
  expect(learnedFormat(pauper)).toBe('pauper');
  expect(learnedFormat(burnOpen)).toBeNull();
  expect(learnedFormat(null)).toBeNull();
});

test('the list being learned is found by its id', () => {
  expect(learnedList(burnOpen, lists)).toBe(burn);
  expect(learnedList(pauper, lists)).toBeNull();
});

test('what is learned is named', () => {
  expect(learningName(pauper, lists)).toBe("Pauper's 50 most played nonland cards");
  expect(learningName(burnOpen, lists)).toBe('Burn');
  expect(learningName(null, lists)).toBe('');
});

test('the way back is the last most played cards that loaded', () => {
  expect(fallback(modern, pauper)).toBe(pauper);
  expect(fallback(burnOpen, pauper)).toBe(pauper);
});

test('there is no way back to the format that failed, or when none loaded', () => {
  expect(fallback(pauper, pauper)).toBeNull();
  expect(fallback(pauper, { ...pauper, choice: { ...FIRST_CHOICE, size: 200 } })).toBeNull();
  expect(fallback(burnOpen, null)).toBeNull();
});

test('what is saved reads back', () => {
  for (const saved of [toSaved(burnOpen, pauper), toSaved(modern, pauper), toSaved(null, null)]) {
    expect(parseSaved(JSON.stringify(saved))).toEqual(saved);
  }
});

test('a format chosen but not loaded is not saved', () => {
  expect(toSaved(modern, pauper)).toEqual({ list: null, meta: pauper });
});

test('anything else saved is as if nothing were', () => {
  for (const text of [null, 'not json', '"pauper"', '{"list": 3, "meta": {"format": 1}}']) {
    expect(parseSaved(text)).toEqual({ list: null, meta: null });
  }
});

test("a saved format with a choice this app doesn't know gets the first choice", () => {
  const text = JSON.stringify({ list: null, meta: { format: 'pauper', choice: { size: 75 } } });
  expect(parseSaved(text).meta).toEqual(pauper);
});

test('the app opens on the list saved, else the most played cards saved', () => {
  expect(startLearning({ list: burn.id, meta: pauper }, lists)).toEqual(burnOpen);
  expect(startLearning({ list: null, meta: pauper }, lists)).toBe(pauper);
  expect(startLearning({ list: null, meta: null }, lists)).toBeNull();
});

test('a saved list the player no longer has opens the most played cards', () => {
  expect(startLearning({ list: 'gone', meta: pauper }, lists)).toBe(pauper);
  expect(startLearning({ list: 'gone', meta: null }, lists)).toBeNull();
});

test('the Most played tab shows what is learned, else the last that loaded', () => {
  expect(metaShown(modern, pauper)).toBe(modern);
  expect(metaShown(burnOpen, pauper)).toBe(pauper);
  expect(metaShown(burnOpen, null)).toEqual({ format: null, choice: FIRST_CHOICE });
  expect(metaShown(null, null)).toEqual({ format: null, choice: FIRST_CHOICE });
});
