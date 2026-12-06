import { expect, test } from 'vitest';

import { type Card } from './cards';
import {
  addCards,
  addIds,
  cardNamesFrom,
  cardsByName,
  cardsNamed,
  type CardsFile,
  DEFAULT_LIST_NAME,
  indexByName,
  isCustomList,
  nameKey,
  newList,
  removeCard,
} from './customLists';

/** A card with nothing to it but what matching names looks at */
function card(name: string, extra: Partial<Card> = {}): Card {
  return {
    oracle_id: name,
    name,
    images: [],
    large_images: [],
    art_box: null,
    name_box: null,
    name_text_boxes: [],
    art: '',
    artist: '',
    art_from: null,
    horizontal: [],
    back: null,
    spell: null,
    halves: null,
    type: 'card',
    cost: null,
    power_toughness: null,
    creature_type: null,
    colors: '',
    mana_value: 1,
    type_line: 'Instant',
    legal_in: [],
    first_printed: null,
    edhrec_rank: null,
    played: {},
    ...extra,
  };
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

test('names compare without case, accents, curly apostrophes or spacing', () => {
  expect(nameKey('Lórien  Revealed')).toBe(nameKey('lorien revealed'));
  expect(nameKey('Urza’s Saga')).toBe(nameKey("Urza's Saga"));
  expect(nameKey('Wear/Tear')).toBe(nameKey('Wear // Tear'));
});

test('a card is found by its full name or by either half', () => {
  const borrower = card('Brazen Borrower // Petty Theft');
  const byName = cardsByName([borrower]);
  expect(byName.get(nameKey('Brazen Borrower // Petty Theft'))).toBe(borrower);
  expect(byName.get(nameKey('brazen borrower'))).toBe(borrower);
  expect(byName.get(nameKey('Petty Theft'))).toBe(borrower);
});

test("a card's full name wins over another card's half", () => {
  const fire = card('Fire');
  const split = card('Fire // Ice');
  expect(cardsByName([split, fire]).get(nameKey('Fire'))).toBe(fire);
});

test("the index finds a card's file by its full name or by either half", () => {
  const index = indexByName({
    '0a': ['Brazen Borrower // Petty Theft'],
    '1b': ['Lórien Revealed'],
  });
  expect(index.get(nameKey('Brazen Borrower // Petty Theft'))).toBe('0a');
  expect(index.get(nameKey('petty theft'))).toBe('0a');
  expect(index.get(nameKey('Lorien Revealed'))).toBe('1b');
  expect(index.get(nameKey('Pyroblast'))).toBeUndefined();
});

test("in the index too, a card's full name wins over another card's half", () => {
  const index = indexByName({ '0a': ['Fire // Ice'], ff: ['Fire'] });
  expect(index.get(nameKey('Fire'))).toBe('ff');
  expect(index.get(nameKey('Ice'))).toBe('0a');
});

test('only the files of the names entered are loaded, each once', async () => {
  const files: Record<string, CardsFile> = {
    '0a': { cards: [card('Counterspell'), card('Brazen Borrower // Petty Theft')] },
    '1b': { cards: [card('Lightning Bolt')] },
    ff: { cards: [card('Pyroblast')] },
  };
  const index = indexByName(
    Object.fromEntries(Object.entries(files).map(([key, f]) => [key, f.cards.map((c) => c.name)])),
  );
  const loaded: string[] = [];
  const known = await cardsNamed(
    ['Counterspell', 'Petty Theft', 'Bolt', 'lightning bolt'],
    index,
    (key) => {
      loaded.push(key);
      return Promise.resolve(files[key]);
    },
  );
  expect(loaded.sort()).toEqual(['0a', '1b']);
  expect(known.get(nameKey('petty theft'))?.name).toBe('Brazen Borrower // Petty Theft');
  expect(known.get(nameKey('Lightning Bolt'))?.name).toBe('Lightning Bolt');
  expect(known.has(nameKey('Pyroblast'))).toBe(false);
});

test('a file that fails to load fails the whole lookup', async () => {
  const index = indexByName({ '0a': ['Counterspell'] });
  await expect(
    cardsNamed(['Counterspell'], index, () => Promise.reject(new Error('offline'))),
  ).rejects.toThrow('offline');
});

test('adding sorts the names into added, already there and unknown', () => {
  const bolt = card('Lightning Bolt');
  const spell = card('Counterspell');
  const known = cardsByName([bolt, spell]);
  const list = { ...newList('Burn'), ids: [bolt.oracle_id] };
  const result = addCards(list, ['Counterspell', 'lightning bolt', 'Pyroblast'], known);
  expect(result.list.ids).toEqual([bolt.oracle_id, spell.oracle_id]);
  expect(result.added).toEqual(['Counterspell']);
  expect(result.already).toEqual(['lightning bolt']);
  expect(result.unknown).toEqual(['Pyroblast']);
  // The list it was given stays as it was
  expect(list.ids).toEqual([bolt.oracle_id]);
});

test('a card entered by two of its names is added once', () => {
  const fireIce = card('Fire // Ice');
  const result = addCards(newList('Burn'), ['Fire', 'Ice'], cardsByName([fireIce]));
  expect(result.list.ids).toEqual([fireIce.oracle_id]);
  expect(result.added).toEqual(['Fire']);
  expect(result.already).toEqual(['Ice']);
});

test('adding by filters skips the cards the list has already', () => {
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

test('removing a card leaves the others in their order', () => {
  const list = { ...newList('Burn'), ids: ['A', 'B', 'C'] };
  expect(removeCard(list, 'B').ids).toEqual(['A', 'C']);
  expect(list.ids).toEqual(['A', 'B', 'C']);
});

test("a list saved with its cards' data, before lists kept only ids, is passed over", () => {
  expect(isCustomList(newList('Burn'))).toBe(true);
  expect(isCustomList({ id: 'a', name: 'Burn', cards: [card('Lightning Bolt')] })).toBe(false);
  expect(isCustomList({ id: 'a', name: 'Burn', ids: [1, 2] })).toBe(false);
});
