import { expect, test } from 'vitest';

import {
  learningOrder,
  LESSONS_AHEAD,
  NEXT_LESSONS_CARDS,
  nextLessonCards,
  WHOLE_LIST_MOST,
} from './nextLessons';
import { addDays, EMPTY_PROGRESS, type Progress } from './progress';
import { chooseLessonCards, LESSON_LENGTH, NEW_PER_LESSON } from './quiz';
import { type Random } from './random';

const TODAY = '2026-12-05';

/** Only the oracle id: all that choosing cards for lessons reads */
interface Entry {
  oracle_id: string;
}

function list(length: number): Entry[] {
  return Array.from({ length }, (_, n) => ({ oracle_id: `id-${n}` }));
}

function ids(entries: readonly Entry[]): string[] {
  return entries.map((entry) => entry.oracle_id);
}

/**
 * Progress with each of these cards seen and due on a day of its own:
 * the first `due` of them before today, the most overdue first, the rest
 * after it, the soonest first. No two on the same day, so no tie is left
 * to chance.
 */
function seen(entries: readonly Entry[], due: number): Progress {
  const cards: Progress['cards'] = {};
  entries.forEach((entry, n) => {
    const day = n < due ? addDays(TODAY, n - due) : addDays(TODAY, n - due + 1);
    cards[entry.oracle_id] = { right: 1, wrong: 0, box: 1, due: day };
  });
  return { ...EMPTY_PROGRESS, cards };
}

// Random numbers that are the same on every run for the same seed
function seeded(seed: number): Random {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('a list of up to 200 cards is ready whole', () => {
  const cards = list(WHOLE_LIST_MOST);
  const progress = seen(cards.slice(0, 30), 12);
  expect(nextLessonCards(cards, progress, TODAY)).toBe(cards);
});

test('a bigger list has the due cards, the next new ones, then the soonest due', () => {
  const cards = list(300);
  // 20 due, 40 seen and not due yet, the other 240 new
  const progress = seen(cards.slice(0, 60), 20);
  const ready = nextLessonCards(cards, progress, TODAY);
  const newRoom = NEW_PER_LESSON * LESSONS_AHEAD;
  const ahead = NEXT_LESSONS_CARDS - 20 - newRoom;
  expect(ids(ready)).toEqual(
    ids([...cards.slice(0, 20), ...cards.slice(20, 20 + ahead), ...cards.slice(60, 60 + newRoom)]),
  );
});

test('more cards due than the next lessons ask: the most overdue', () => {
  const cards = list(300);
  const progress = seen(cards.slice(0, 80), 70);
  expect(ids(nextLessonCards(cards, progress, TODAY))).toEqual(
    ids(cards.slice(0, NEXT_LESSONS_CARDS)),
  );
});

test('few cards seen: new ones fill the rest, in the order given', () => {
  const cards = list(300);
  const progress = seen(cards.slice(0, 3), 0);
  expect(ids(nextLessonCards(cards, progress, TODAY))).toEqual(
    ids(cards.slice(0, NEXT_LESSONS_CARDS)),
  );
  expect(ids(nextLessonCards(cards, EMPTY_PROGRESS, TODAY))).toEqual(
    ids(cards.slice(0, NEXT_LESSONS_CARDS)),
  );
});

test("a lesson asks the same cards from a big list's next lessons as from the whole list", () => {
  const cards = list(1000);
  const cases: [seenCount: number, due: number][] = [
    [0, 0],
    [5, 0],
    [35, 5],
    [100, 0],
    [100, 60],
    [400, 8],
  ];
  for (const [seenCount, due] of cases) {
    const progress = seen(cards.slice(0, seenCount), due);
    const ready = nextLessonCards(cards, progress, TODAY);
    for (let seed = 1; seed <= 20; seed++) {
      const fromReady = chooseLessonCards(ready, progress, TODAY, seeded(seed));
      const fromWhole = chooseLessonCards(cards, progress, TODAY, seeded(seed));
      expect(fromReady).toHaveLength(LESSON_LENGTH);
      expect(ids(fromReady).sort()).toEqual(ids(fromWhole).sort());
    }
  }
});

test('the learning order keeps every card, the same for the same seed', () => {
  const cards = list(100);
  const order = learningOrder(cards, 'abc');
  expect([...ids(order)].sort()).toEqual([...ids(cards)].sort());
  expect(ids(learningOrder(cards, 'abc'))).toEqual(ids(order));
  expect(ids(learningOrder([...cards].reverse(), 'abc'))).toEqual(ids(order));
  expect(ids(order)).not.toEqual(ids(cards));
  expect(ids(learningOrder(cards, 'xyz'))).not.toEqual(ids(order));
});

test('a card joining a list leaves the order of the others as it was', () => {
  const cards = list(100);
  const before = ids(learningOrder(cards, 'abc'));
  const after = ids(learningOrder([...cards, { oracle_id: 'id-new' }], 'abc'));
  expect(after.filter((id) => id !== 'id-new')).toEqual(before);
});

test('every card is as likely to come first', () => {
  // Over many seeds, each of four cards comes first about a quarter of
  // the time: the order isn't tilted toward some ids
  const cards = list(4);
  const first = new Map<string, number>();
  for (let seed = 0; seed < 4000; seed++) {
    const id = learningOrder(cards, String(seed))[0].oracle_id;
    first.set(id, (first.get(id) ?? 0) + 1);
  }
  for (const entry of cards) {
    expect(first.get(entry.oracle_id)).toBeGreaterThan(850);
    expect(first.get(entry.oracle_id)).toBeLessThan(1150);
  }
});
