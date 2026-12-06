import { expect, test } from 'vitest';

import {
  learningOrder,
  LESSONS_AHEAD,
  NEXT_LESSONS_CARDS,
  nextLessonIds,
  WHOLE_LIST_MOST,
} from './nextLessons';
import { addDays, EMPTY_PROGRESS, type Progress } from './progress';
import { chooseLessonCards, LESSON_LENGTH, NEW_PER_LESSON } from './quiz';
import { type Random } from './random';

const TODAY = '2026-12-05';

function list(length: number): string[] {
  return Array.from({ length }, (_, n) => `id-${n}`);
}

/** The cards with these ids, with only what choosing a lesson's cards reads */
function entries(ids: readonly string[]): { oracle_id: string }[] {
  return ids.map((id) => ({ oracle_id: id }));
}

/**
 * Progress with each of these cards seen and due on a day of its own:
 * the first `due` of them before today, the most overdue first, the rest
 * after it, the soonest first. No two on the same day, so no tie is left
 * to chance.
 */
function seen(ids: readonly string[], due: number): Progress {
  const cards: Progress['cards'] = {};
  ids.forEach((id, n) => {
    const day = n < due ? addDays(TODAY, n - due) : addDays(TODAY, n - due + 1);
    cards[id] = { right: 1, wrong: 0, box: 1, due: day };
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
  expect(nextLessonIds(cards, progress, TODAY)).toBe(cards);
});

test('a bigger list has the due cards, the next new ones, then the soonest due', () => {
  const cards = list(300);
  // 20 due, 40 seen and not due yet, the other 240 new
  const progress = seen(cards.slice(0, 60), 20);
  const ready = nextLessonIds(cards, progress, TODAY);
  const newRoom = NEW_PER_LESSON * LESSONS_AHEAD;
  const ahead = NEXT_LESSONS_CARDS - 20 - newRoom;
  expect(ready).toEqual([
    ...cards.slice(0, 20),
    ...cards.slice(20, 20 + ahead),
    ...cards.slice(60, 60 + newRoom),
  ]);
});

test('more cards due than the next lessons ask: the most overdue', () => {
  const cards = list(300);
  const progress = seen(cards.slice(0, 80), 70);
  expect(nextLessonIds(cards, progress, TODAY)).toEqual(cards.slice(0, NEXT_LESSONS_CARDS));
});

test('few cards seen: new ones fill the rest, in the order given', () => {
  const cards = list(300);
  const progress = seen(cards.slice(0, 3), 0);
  expect(nextLessonIds(cards, progress, TODAY)).toEqual(cards.slice(0, NEXT_LESSONS_CARDS));
  expect(nextLessonIds(cards, EMPTY_PROGRESS, TODAY)).toEqual(cards.slice(0, NEXT_LESSONS_CARDS));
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
    const ready = nextLessonIds(cards, progress, TODAY);
    for (let seed = 1; seed <= 20; seed++) {
      const fromReady = chooseLessonCards(entries(ready), progress, TODAY, seeded(seed));
      const fromWhole = chooseLessonCards(entries(cards), progress, TODAY, seeded(seed));
      expect(fromReady).toHaveLength(LESSON_LENGTH);
      expect(fromReady.map((card) => card.oracle_id).sort()).toEqual(
        fromWhole.map((card) => card.oracle_id).sort(),
      );
    }
  }
});

test('the learning order keeps every card, the same for the same seed', () => {
  const cards = list(100);
  const order = learningOrder(cards, 'abc');
  expect([...order].sort()).toEqual([...cards].sort());
  expect(learningOrder(cards, 'abc')).toEqual(order);
  expect(learningOrder([...cards].reverse(), 'abc')).toEqual(order);
  expect(order).not.toEqual(cards);
  expect(learningOrder(cards, 'xyz')).not.toEqual(order);
});

test('a card joining a list leaves the order of the others as it was', () => {
  const cards = list(100);
  const before = learningOrder(cards, 'abc');
  const after = learningOrder([...cards, 'id-new'], 'abc');
  expect(after.filter((id) => id !== 'id-new')).toEqual(before);
});

test('every card is as likely to come first', () => {
  // Over many seeds, each of four cards comes first about a quarter of
  // the time: the order isn't tilted toward some ids
  const cards = list(4);
  const first = new Map<string, number>();
  for (let seed = 0; seed < 4000; seed++) {
    const id = learningOrder(cards, String(seed))[0];
    first.set(id, (first.get(id) ?? 0) + 1);
  }
  for (const id of cards) {
    expect(first.get(id)).toBeGreaterThan(850);
    expect(first.get(id)).toBeLessThan(1150);
  }
});
