import { expect, test } from 'vitest';

import { rowsByName } from './customLists';
import {
  lineAt,
  MOST_SUGGESTED,
  nameIndex,
  suggestNames,
  takenIds,
  withName,
} from './nameSuggestions';
import { type SearchRow } from './search';

/** A row of the search file with a name and an EDHREC rank, null for none */
function row(name: string, rank: number | null, alsoNamed: string[] = []): SearchRow {
  return [name, name, '', 1, 'Instant', ['modern'], null, rank, {}, alsoNamed, [], []];
}

// In name order, as the search file has them
const rows = [
  row('Brazen Borrower // Petty Theft', 300),
  row('Chain Lightning', 400),
  row('Claim // Fame', 4000),
  row('Claim the Firstborn', 3000),
  row('Esper Origins // Esper Maduin', 5000, ['Esper Origins // Summon: Esper Maduin']),
  row('Leviathan', 20000),
  row('Leviathan Slayer', 600),
  row('Lightning Axe', 7000),
  row('Lightning Bolt', 160),
  row('Lightning Helix', 500),
  row('Lórien Revealed', 2000),
  row('Shock', 900),
  row('Shockwave', null),
  row('Summon: Leviathan', 9000, ['Leviathan']),
];
const index = nameIndex(rows);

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
  expect(suggestNames(index, 'claim fame')).toEqual([]);
});

test("half a two-part card's name finds the card first, then others that start with it", () => {
  expect(suggestNames(index, 'Claim')).toEqual(['Claim // Fame', 'Claim the Firstborn']);
  expect(suggestNames(index, 'fame')).toEqual(['Claim // Fame']);
  expect(suggestNames(index, 'petty theft')).toEqual(['Brazen Borrower // Petty Theft']);
  expect(suggestNames(index, 'borrower pet')).toEqual(['Brazen Borrower // Petty Theft']);
});

test('a card is found by a word of its other names, and is whole by them', () => {
  expect(suggestNames(index, 'summon esp')).toEqual(['Esper Origins // Esper Maduin']);
  expect(suggestNames(index, 'Summon: Esper Maduin')).toEqual(['Esper Origins // Esper Maduin']);
  expect(suggestNames(index, 'esper origins // summon esper maduin')).toEqual([]);
});

test('a name two cards go by finds both, before the cards it is only a word of', () => {
  expect(suggestNames(index, 'Leviathan')).toEqual([
    'Summon: Leviathan',
    'Leviathan',
    'Leviathan Slayer',
  ]);
  expect(suggestNames(index, 'summon leviathan')).toEqual([]);
});

test('a card entered already, on another line or in the list, is not suggested', () => {
  const text = 'Lightning Bolt\nligh\npetty theft';
  const line = lineAt(text, text.indexOf('ligh') + 4);
  if (line === null) throw new Error('no line');
  const taken = takenIds(text, line, rowsByName(rows), ['Lightning Helix']);
  expect([...taken].sort()).toEqual([
    'Brazen Borrower // Petty Theft',
    'Lightning Bolt',
    'Lightning Helix',
  ]);
  expect(suggestNames(index, line.name, taken)).toEqual(['Chain Lightning', 'Lightning Axe']);
});

test('a name two cards go by finds the one not taken', () => {
  expect(suggestNames(index, 'leviathan', new Set(['Leviathan']))).toEqual([
    'Summon: Leviathan',
    'Leviathan Slayer',
  ]);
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
