import { expect, test } from 'vitest';

import { type Card } from './cards';
import { type CardsFile } from './customLists';
import { LoadedCards } from './loadedCards';
import { type SearchFile, type SearchRow } from './search';
import { sortBy } from './sortCards';

/** A card with nothing to it but its oracle id: all that finding it reads */
function card(oracleId: string): Card {
  return { oracle_id: oracleId } as Card;
}

/** Every-card files, by the first two characters of their cards' ids, and the files loaded */
function files(byKey: Record<string, string[]>) {
  const loaded: string[] = [];
  const load = (key: string): Promise<CardsFile> => {
    loaded.push(key);
    const ids = byKey[key];
    return ids === undefined
      ? Promise.reject(new Error('offline'))
      : Promise.resolve({ cards: ids.map(card) });
  };
  return { loaded, load };
}

const ids = (cards: readonly Card[] | null) => cards?.map((each) => each.oracle_id) ?? null;

test('cards are found in the files their ids start with, in the order asked', async () => {
  const { loaded, load } = files({ '0a': ['0a-bolt', '0a-opt'], '1b': ['1b-spell'] });
  const store = new LoadedCards(load);
  const asked = ['1b-spell', '0a-bolt', '1b-gone', '0a-opt'];
  expect(store.atHand(asked)).toBeNull();
  await store.load(asked);
  expect(loaded.sort()).toEqual(['0a', '1b']);
  // An id no file has is left out
  expect(ids(store.atHand(asked))).toEqual(['1b-spell', '0a-bolt', '0a-opt']);
});

test('a card is loaded once', async () => {
  const { loaded, load } = files({ '0a': ['0a-bolt', '0a-opt'], '1b': ['1b-spell'] });
  const store = new LoadedCards(load);
  await store.load(['0a-bolt']);
  await store.load(['0a-bolt', '1b-spell']);
  expect(loaded).toEqual(['0a', '1b']);
  // Only the cards asked for are kept, not the rest of their file
  expect(store.atHand(['0a-opt'])).toBeNull();
});

test('two asking for one file at once load it once', async () => {
  const { loaded, load } = files({ '0a': ['0a-bolt', '0a-opt'] });
  const store = new LoadedCards(load);
  await Promise.all([store.load(['0a-bolt']), store.load(['0a-opt'])]);
  expect(loaded).toEqual(['0a']);
  expect(ids(store.atHand(['0a-opt', '0a-bolt']))).toEqual(['0a-opt', '0a-bolt']);
});

test("a file that can't load leaves out only its cards, asked for again next time", async () => {
  const { loaded, load } = files({ '0a': ['0a-bolt'] });
  const store = new LoadedCards(load);
  await store.load(['0a-bolt', 'ff-spell']);
  expect(store.atHand(['0a-bolt', 'ff-spell'])).toBeNull();
  expect(ids(store.found(['0a-bolt', 'ff-spell']))).toEqual(['0a-bolt']);
  await store.load(['0a-bolt', 'ff-spell']);
  expect(loaded).toEqual(['0a', 'ff', 'ff']);
});

test("a format's cards are at hand without loading", () => {
  const { loaded, load } = files({});
  const store = new LoadedCards(load);
  store.put([card('0a-bolt'), card('1b-spell')]);
  expect(ids(store.atHand(['1b-spell', '0a-bolt']))).toEqual(['1b-spell', '0a-bolt']);
  expect(loaded).toEqual([]);
});

/** A search file with these cards' rows, all named by their ids, and how often it was loaded */
function searchFile(rowIds: string[]) {
  const loads = { count: 0 };
  const rows: SearchRow[] = rowIds.map((id) => [
    id,
    id,
    'R',
    1,
    'Instant',
    [],
    null,
    null,
    {},
    [],
    [],
    [],
  ]);
  const load = (): Promise<SearchFile> => {
    loads.count++;
    return Promise.resolve({ sets: [], cards: rows });
  };
  return { loads, load };
}

test('cards not loaded whole are sorted by their search file rows, loaded once', async () => {
  const search = searchFile(['b-bolt', 'a-opt']);
  const store = new LoadedCards(files({}).load, search.load);
  store.put([{ ...card('c-spell'), name: 'c-spell' }]);
  const asked = ['c-spell', 'b-bolt', 'a-opt', 'z-gone'];
  expect(store.canSort(asked)).toBe(false);
  await store.loadSortFields(asked);
  expect(store.canSort(asked)).toBe(true);
  // A card the search file hasn't has nothing to sort by
  expect(sortBy(asked, 'name', (id) => store.sortFields(id))).toEqual([
    'a-opt',
    'b-bolt',
    'c-spell',
    'z-gone',
  ]);
  await store.loadSortFields(asked);
  expect(search.loads.count).toBe(1);
});

test("a format's cards are sorted without the search file", async () => {
  const search = searchFile([]);
  const store = new LoadedCards(files({}).load, search.load);
  store.put([card('a-bolt')]);
  expect(store.canSort(['a-bolt'])).toBe(true);
  await store.loadSortFields(['a-bolt']);
  expect(search.loads.count).toBe(0);
});
