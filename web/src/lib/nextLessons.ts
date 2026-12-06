// Which of a list's cards the app gets ready for lessons, with their
// pictures saved for offline use. A list of up to WHOLE_LIST_MOST cards
// is ready whole, as every list was before. A bigger one, which can have
// thousands of cards, has only the cards its next LESSONS_AHEAD lessons
// are likely to ask: the rest would download far too much.
// No React and no browser storage in here, so it can be tested alone.

import { META_SIZES } from './metaLists';
import { type Progress } from './progress';
import { byWhenDue, LESSON_LENGTH, NEW_PER_LESSON } from './quiz';

/**
 * A list of up to this many cards is ready whole: as many as a meta list
 * takes at most, so every meta list saves all its pictures, and its card
 * list shows them offline
 */
export const WHOLE_LIST_MOST = Math.max(...META_SIZES);

/** How many lessons a bigger list has its cards ready for, offline too */
export const LESSONS_AHEAD = 5;

/** How many cards a bigger list has ready: at most as many as LESSONS_AHEAD lessons ask */
export const NEXT_LESSONS_CARDS = LESSONS_AHEAD * LESSON_LENGTH;

/**
 * The cards, by oracle id, in the order new ones are learned: shuffled by
 * the seed, and the same order each time for the same seed. A card that
 * joins a list takes its place among the others without moving them.
 */
export function learningOrder(ids: readonly string[], seed: string): string[] {
  const place = new Map(ids.map((id) => [id, hash(`${seed}:${id}`)]));
  return [...ids].sort((a, b) => place.get(a)! - place.get(b)!);
}

/**
 * The cards the next lessons are likely to ask, by oracle id, in the
 * order given: every card - the very array given - of a list of up to
 * WHOLE_LIST_MOST, and of a bigger one the first NEXT_LESSONS_CARDS of
 *   1. the cards due for review, the most overdue first;
 *   2. the next new cards, as many as LESSONS_AHEAD lessons take when
 *      reviews are waiting;
 *   3. seen cards not due yet, the soonest due first, which a lesson
 *      fills its room with;
 *   4. more new cards, which the first lessons take.
 * As chooseLessonCards picks (see quiz.ts), so a lesson asks the same
 * cards from these as it would from the whole list.
 */
export function nextLessonIds(
  ids: readonly string[],
  progress: Progress,
  today: string,
): readonly string[] {
  if (ids.length <= WHOLE_LIST_MOST) return ids;
  // byWhenDue sorts cards, of which it reads only the oracle id
  const cards = ids.map((id) => ({ oracle_id: id }));
  const { due, ahead, unseen } = byWhenDue(cards, progress, today);
  const newRoom = NEW_PER_LESSON * LESSONS_AHEAD;
  const next = new Set(
    [...due, ...unseen.slice(0, newRoom), ...ahead, ...unseen.slice(newRoom)]
      .slice(0, NEXT_LESSONS_CARDS)
      .map((card) => card.oracle_id),
  );
  return ids.filter((id) => next.has(id));
}

/**
 * A number from the text that looks random: different texts give
 * unrelated numbers, the same text always the same one. FNV-1a, then
 * MurmurHash3's last steps, which mix every letter into every bit.
 */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  // As a number from 0 up, not a negative one
  return value >>> 0;
}
