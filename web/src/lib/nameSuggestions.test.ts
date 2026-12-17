import { expect, test } from 'vitest';

import { lineAt, MOST_SUGGESTED, nameIndex, suggestNames, withName } from './nameSuggestions';
import { type SearchRow } from './search';

/** A row of the search file with a name and an EDHREC rank, null for none */
function row(name: string, rank: number | null): SearchRow {
  return [name, name, '', 1, 'Instant', ['modern'], null, rank, {}];
}

// In name order, as the search file has them
const index = nameIndex([
  row('Brazen Borrower // Petty Theft', 300),
  row('Chain Lightning', 400),
  row('Claim // Fame', 4000),
  row('Claim the Firstborn', 3000),
  row('Lightning Axe', 7000),
  row('Lightning Bolt', 160),
  row('Lightning Helix', 500),
  row('Lórien Revealed', 2000),
  row('Shock', 900),
  row('Shockwave', null),
]);

test('names with a word that starts with what is typed, the most played first', () => {
  expect(suggestNames(index, 'light')).toEqual([
    'Lightning Bolt',
    'Chain Lightning',
    'Lightning Helix',
    'Lightning Axe',
  ]);
  expect(suggestNames(index, 'bolt')).toEqual(['Lightning Bolt']);
  expect(suggestNames(index, 'pett')).toEqual(['Brazen Borrower // Petty Theft']);
});

test('typed without case or accents', () => {
  expect(suggestNames(index, 'LORI')).toEqual(['Lórien Revealed']);
});

test('nothing for one letter, or for a name already whole', () => {
  expect(suggestNames(index, 'l')).toEqual([]);
  expect(suggestNames(index, 'lightning bolt')).toEqual([]);
  expect(suggestNames(index, 'Shock')).toEqual([]);
  expect(suggestNames(index, 'claim // fame')).toEqual([]);
});

test("half a two-part card's name finds the card, and others that start with it", () => {
  expect(suggestNames(index, 'Claim')).toEqual(['Claim the Firstborn', 'Claim // Fame']);
  expect(suggestNames(index, 'fame')).toEqual(['Claim // Fame']);
  expect(suggestNames(index, 'petty theft')).toEqual(['Brazen Borrower // Petty Theft']);
});

test('a card with no rank comes after those with one', () => {
  expect(suggestNames(index, 'sho')).toEqual(['Shock', 'Shockwave']);
});

test('no more than MOST_SUGGESTED', () => {
  const many = nameIndex(Array.from({ length: 20 }, (_, i) => row(`Goblin ${i}`, i)));
  expect(suggestNames(many, 'gob')).toHaveLength(MOST_SUGGESTED);
});

test("the caret's line, its count kept apart from the name", () => {
  const text = 'Shock\n4x light\nCounterspell';
  const caret = text.indexOf('light') + 2;
  expect(lineAt(text, caret)).toEqual({ start: 6, end: 14, count: '4x ', name: 'light' });
  expect(lineAt('Shock\n', 6)).toBeNull();
  expect(lineAt('Sideboard', 9)).toBeNull();
});

test('a name picked on the last line starts a new line', () => {
  const text = 'Shock\n4 light';
  const line = lineAt(text, text.length);
  expect(line).not.toBeNull();
  if (line === null) return;
  const picked = withName(text, line, 'Lightning Bolt');
  expect(picked.text).toBe('Shock\n4 Lightning Bolt\n');
  expect(picked.caret).toBe(picked.text.length);
});

test('a name picked on another line leaves the caret at its end', () => {
  const text = 'light\nShock';
  const line = lineAt(text, 3);
  expect(line).not.toBeNull();
  if (line === null) return;
  expect(withName(text, line, 'Lightning Bolt')).toEqual({
    text: 'Lightning Bolt\nShock',
    caret: 14,
  });
});
