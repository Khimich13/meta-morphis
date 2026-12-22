import { expect, test } from 'vitest';

import {
  addedWords,
  addIds,
  cardNamesFrom,
  DEFAULT_LIST_NAME,
  isCustomList,
  listName,
  listSort,
  MAX_NAME_LENGTH,
  nameTaken,
  nameKey,
  newList,
  newListName,
  newNameFrom,
  pickCards,
  removeCards,
  rowsByName,
} from './customLists';
import { newFilters } from './filters';
import { type SearchRow } from './search';

/** A row of the search file whose oracle id is its name, an instant legal in Modern */
function row(name: string, legalIn = ['modern'], alsoNamed: string[] = []): SearchRow {
  return [name, name, '', 1, 'Instant', legalIn, null, null, {}, alsoNamed, [], []];
}

test('a single name is one card', () => {
  expect(cardNamesFrom('Lightning Bolt')).toEqual(['Lightning Bolt']);
});

test("a decklist's counts, set codes and headings are left out", () => {
  const text = [
    'Deck',
    '4 Lightning Bolt (M10) 146',
    '2x Counterspell',
    '',
    'Sideboard',
    '1 Pyroblast (ICE) 212 *F*',
    'Creatures:',
  ].join('\n');
  expect(cardNamesFrom(text)).toEqual(['Lightning Bolt', 'Counterspell', 'Pyroblast']);
});

test('a name entered twice is kept once', () => {
  expect(cardNamesFrom('4 Counterspell\n2 counterspell')).toEqual(['Counterspell']);
});

test('names compare without case, accents, commas, apostrophes, colons, slashes or spacing', () => {
  expect(nameKey('Lórien  Revealed')).toBe(nameKey('lorien revealed'));
  expect(nameKey('Summon: Shiva')).toBe(nameKey('summon shiva'));
  expect(nameKey('Urza’s Saga')).toBe(nameKey("Urza's Saga"));
  expect(nameKey('urzas saga')).toBe(nameKey("Urza's Saga"));
  expect(nameKey('jace the mind sculptor')).toBe(nameKey('Jace, the Mind Sculptor'));
  expect(nameKey('Wear/Tear')).toBe(nameKey('Wear // Tear'));
  expect(nameKey('wear tear')).toBe(nameKey('Wear // Tear'));
});

test('a card is found by its full name or by either half', () => {
  const borrower = row('Brazen Borrower // Petty Theft');
  const byName = rowsByName([borrower, row('Lórien Revealed')]);
  expect(byName.get(nameKey('Brazen Borrower // Petty Theft'))).toBe(borrower);
  expect(byName.get(nameKey('brazen borrower'))).toBe(borrower);
  expect(byName.get(nameKey('Petty Theft'))).toBe(borrower);
  expect(byName.get(nameKey('Lorien Revealed'))?.[1]).toBe('Lórien Revealed');
  expect(byName.has(nameKey('Pyroblast'))).toBe(false);
});

test("a card's full name wins over another card's half", () => {
  const fire = row('Fire');
  const split = row('Fire // Ice');
  const byName = rowsByName([split, fire]);
  expect(byName.get(nameKey('Fire'))).toBe(fire);
  expect(byName.get(nameKey('Ice'))).toBe(split);
});

test('a card is found by its other names and their halves', () => {
  const maduin = row(
    'Esper Origins // Esper Maduin',
    ['modern'],
    ['Esper Origins // Summon: Esper Maduin'],
  );
  const byName = rowsByName([maduin]);
  expect(byName.get(nameKey('Esper Origins // Esper Maduin'))).toBe(maduin);
  expect(byName.get(nameKey('esper origins // summon esper maduin'))).toBe(maduin);
  expect(byName.get(nameKey('esper origins summon esper maduin'))).toBe(maduin);
  expect(byName.get(nameKey('Summon: Esper Maduin'))).toBe(maduin);
  expect(byName.get(nameKey('Esper Maduin'))).toBe(maduin);
});

test("a card's name wins over another card's other name", () => {
  const leviathan = row('Leviathan');
  const summon = row('Summon: Leviathan', ['modern'], ['Leviathan']);
  const byName = rowsByName([leviathan, summon]);
  expect(byName.get(nameKey('Leviathan'))).toBe(leviathan);
  expect(byName.get(nameKey('Summon: Leviathan'))).toBe(summon);
});

test('with no names, every card the filters pass is picked', () => {
  const rows = [row('Counterspell'), row('Brainstorm', ['legacy']), row('Opt')];
  const picked = pickCards(rows, rowsByName(rows), [], {
    ...newFilters(null),
    formats: ['modern'],
  });
  expect(picked).toEqual({ ids: ['Counterspell', 'Opt'], unknown: [], leftOut: [] });
});

test('names are picked in the order entered, sorted from the unknown and those filtered out', () => {
  const rows = [row('Brainstorm', ['legacy']), row('Counterspell'), row('Lightning Bolt')];
  const names = ['lightning bolt', 'Pyroblast', 'Brainstorm', 'Counterspell'];
  const picked = pickCards(rows, rowsByName(rows), names, {
    ...newFilters(null),
    formats: ['modern'],
  });
  expect(picked.ids).toEqual(['Lightning Bolt', 'Counterspell']);
  expect(picked.unknown).toEqual(['Pyroblast']);
  expect(picked.leftOut).toEqual(['Brainstorm']);
});

test('with no filters, every named card is picked', () => {
  const rows = [row('Brainstorm', ['legacy']), row('Counterspell')];
  const picked = pickCards(rows, rowsByName(rows), ['Brainstorm'], newFilters(null));
  expect(picked.ids).toEqual(['Brainstorm']);
});

test('a card entered by two of its names is picked once', () => {
  const rows = [row('Fire // Ice')];
  const picked = pickCards(rows, rowsByName(rows), ['Fire', 'Ice'], newFilters(null));
  expect(picked.ids).toEqual(['Fire // Ice']);
});

test('adding skips the cards the list has already', () => {
  const list = { ...newList('Blue'), ids: ['b', 'a'] };
  const result = addIds(list, ['c', 'a', 'd']);
  expect(result.list.ids).toEqual(['b', 'a', 'c', 'd']);
  expect(result.added).toBe(2);
  expect(result.already).toBe(1);
  expect(list.ids).toEqual(['b', 'a']);
});

test('a new list without a name gets the default one', () => {
  expect(newList('  ').name).toBe(DEFAULT_LIST_NAME);
  expect(newList(' Burn ').name).toBe('Burn');
  expect(newList('a').id).not.toBe(newList('a').id);
});

test("a long name is cut at a word's end with an ellipsis", () => {
  expect(listName(' Mono-Red Aggro (sideboard) ')).toBe('Mono-Red Aggro (sideboard)');
  expect(listName('a'.repeat(MAX_NAME_LENGTH))).toBe('a'.repeat(MAX_NAME_LENGTH));
  expect(listName('Modern- or Pauper-legal blue or red noncreature, nonland cards')).toBe(
    'Modern- or Pauper-legal blue or red…',
  );
  // Not ending in a comma before the "…"
  expect(listName('Pauper-legal blue or red noncreatures, mana value 2')).toBe(
    'Pauper-legal blue or red noncreatures…',
  );
  // A word the room ends with, a comma after it, is whole and kept
  expect(listName('Modern- or Pauper-legal blue creatures, mana value 1')).toBe(
    'Modern- or Pauper-legal blue creatures…',
  );
  // So is one with a space just past the room
  expect(listName('Modern- or Pauper-legal white creatures and more')).toBe(
    'Modern- or Pauper-legal white creatures…',
  );
  // One long word: cut where the room ends
  expect(listName('a'.repeat(50))).toBe(`${'a'.repeat(MAX_NAME_LENGTH - 1)}…`);
  // An emoji counts as one letter and is never cut in half
  expect([...listName('🔥'.repeat(50))]).toHaveLength(MAX_NAME_LENGTH);
  expect(newList('Modern- or Pauper-legal blue or red noncreature cards').name).toBe(
    'Modern- or Pauper-legal blue or red…',
  );
});

test('what adding did says only what happened, but always how many were added', () => {
  expect(addedWords(12, 0, 0)).toBe('12 added');
  expect(addedWords(12, 3, 0)).toBe('12 added · 3 already there');
  expect(addedWords(0, 0, 2)).toBe('0 added · 2 not matching the filters');
});

test('removing cards leaves the others in their order', () => {
  const list = { ...newList('Burn'), ids: ['A', 'B', 'C', 'D'] };
  expect(removeCards(list, new Set(['B'])).ids).toEqual(['A', 'C', 'D']);
  expect(removeCards(list, new Set(['D', 'A'])).ids).toEqual(['B', 'C']);
  expect(list.ids).toEqual(['A', 'B', 'C', 'D']);
});

test("a list saved with its cards' data, before lists kept only ids, is passed over", () => {
  expect(isCustomList(newList('Burn'))).toBe(true);
  expect(isCustomList({ id: 'a', name: 'Burn', cards: [{ name: 'Lightning Bolt' }] })).toBe(false);
  expect(isCustomList({ id: 'a', name: 'Burn', ids: [1, 2] })).toBe(false);
});

test("a name another list has is taken, capitals or not, but not the renamed list's own", () => {
  const lists = [{ ...newList('Burn'), id: 'burn' }, newList('Blue')];
  expect(nameTaken(lists, ' burn ')).toBe(true);
  expect(nameTaken(lists, 'Burn 2')).toBe(false);
  expect(nameTaken(lists, 'BURN', 'burn')).toBe(false);
});

test('a name typed is kept trimmed, and a blank or taken one changes nothing', () => {
  const lists = [{ ...newList('Burn'), id: 'burn' }, newList('Blue')];
  expect(newNameFrom('  Red  ', lists, 'burn')).toBe('Red');
  expect(newNameFrom('BURN', lists, 'burn')).toBe('BURN');
  expect(newNameFrom('   ', lists, 'burn')).toBeNull();
  expect(newNameFrom('blue', lists, 'burn')).toBeNull();
});

test("a new list's name is known before the list is made, as its edit screen shows it", () => {
  const first = newList('', []);
  expect(newListName('', [first])).toBe(`${DEFAULT_LIST_NAME} (2)`);
  expect(newList(newListName('', [first]), [first]).name).toBe(`${DEFAULT_LIST_NAME} (2)`);
  expect(newListName((room) => 'c'.repeat(room))).toBe('c'.repeat(MAX_NAME_LENGTH));
});

test('a new list gets a number after a name another list has', () => {
  const first = newList('', []);
  const second = newList('  ', [first]);
  expect(second.name).toBe(`${DEFAULT_LIST_NAME} (2)`);
  expect(newList('my list', [first, second]).name).toBe(`my list (3)`);
  // A long name is cut shorter to leave room for the number
  const long = 'Modern- or Pauper-legal blue or red noncreature cards';
  const cut = newList(long);
  expect(cut.name).toBe('Modern- or Pauper-legal blue or red…');
  expect(newList(long, [cut]).name).toBe('Modern- or Pauper-legal blue or red… (2)');
  // A name made to fit is made for the room the number leaves
  const made = (room: number) => (room >= 40 ? 'a'.repeat(40) : 'b'.repeat(room));
  expect(newList(made).name).toBe('a'.repeat(40));
  expect(newList(made, [newList(made)]).name).toBe(`${'b'.repeat(36)} (2)`);
});

test('a list is A to Z until the player sorts it otherwise', () => {
  expect(listSort(newList('Burn').sort)).toBe('name');
  expect(listSort('newest')).toBe('newest');
  // Most played is a format's: a list's cards come from many
  expect(listSort('played')).toBe('name');
});
