import { expect, test } from 'vitest';

import { answerNotes, type Note, lessonEndNotes, levelUpNotes, tapNotes } from './sounds';

/** The main pitch at each moment a pluck starts: its lowest note */
function plucks(notes: Note[]): number[] {
  const starts = [...new Set(notes.map((note) => note.start))].sort((a, b) => a - b);
  return starts.map((start) =>
    Math.min(...notes.filter((note) => note.start === start).map((note) => note.pitch)),
  );
}

test('a right answer is three plucks, each higher', () => {
  const [first, second, third] = plucks(answerNotes(true));
  expect(plucks(answerNotes(true))).toHaveLength(3);
  expect(second).toBeGreaterThan(first);
  expect(third).toBeGreaterThan(second);
});

test('a wrong answer is one pluck, lower than the right ones', () => {
  expect(plucks(answerNotes(false))).toHaveLength(1);
  expect(plucks(answerNotes(false))[0]).toBeLessThan(plucks(answerNotes(true))[0]);
});

test('every sound is short and not too loud', () => {
  for (const note of [...answerNotes(true), ...answerNotes(false)]) {
    expect(note.start + note.duration).toBeLessThanOrEqual(0.45);
    expect(note.volume).toBeLessThanOrEqual(0.6);
  }
});

/** When the last note has faded */
function end(notes: Note[]): number {
  return Math.max(...notes.map((note) => note.start + note.duration));
}

test('a level up climbs on from a right answer, Mastered higher and longer', () => {
  const right = plucks(answerNotes(true));
  const level = plucks(levelUpNotes(false));
  const mastered = plucks(levelUpNotes(true));
  expect(level).toHaveLength(1);
  expect(level[0]).toBeGreaterThan(right[right.length - 1]);
  expect(Math.max(...mastered)).toBeGreaterThan(level[0]);
  expect(end(levelUpNotes(true))).toBeGreaterThan(end(levelUpNotes(false)));
});

test('a perfect lesson and a growing streak each add to the end of a lesson', () => {
  const plain = lessonEndNotes(false, false);
  expect(plucks(plain)).toEqual([...plucks(plain)].sort((a, b) => a - b));
  expect(lessonEndNotes(true, false).length).toBeGreaterThan(plain.length);
  // The streak's chime begins once the tune's last pluck has
  const tuneLast = Math.max(...lessonEndNotes(true, false).map((note) => note.start));
  const withStreak = lessonEndNotes(true, true);
  const streakFirst = Math.min(
    ...withStreak.slice(lessonEndNotes(true, false).length).map((n) => n.start),
  );
  expect(streakFirst).toBeGreaterThan(tuneLast);
});

test('a tap is a tick: shorter and quieter than any other sound', () => {
  const others = [
    answerNotes(true),
    answerNotes(false),
    levelUpNotes(false),
    levelUpNotes(true),
    lessonEndNotes(true, true),
  ];
  for (const tick of tapNotes()) {
    for (const notes of others) {
      expect(tick.duration).toBeLessThan(Math.min(...notes.map((note) => note.duration)));
      // Against each sound's loudest note: a pluck's ring above is quieter
      expect(tick.volume).toBeLessThan(Math.max(...notes.map((note) => note.volume)));
    }
  }
});

test('the longest sound, a perfect lesson that grows the streak, lasts under 2 seconds', () => {
  expect(end(lessonEndNotes(true, true))).toBeLessThan(2);
});
