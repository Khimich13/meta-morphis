// The progress bar in the lesson's top bar. Its styles are with the
// lesson's, in Lesson.css.

import type { Segment } from '../lib/quiz';

const SEGMENT_NAMES = {
  todo: 'not answered yet',
  right: 'right on the first try',
  wrong: 'missed',
  fixed: 'right on a second try',
};

/**
 * The lesson's progress: one segment per card, green when answered right
 * on the first try, red while missed, amber once right on a repeat, gray
 * when not reached yet. The card on screen has a taller, outlined one.
 */
export default function LessonProgress({ bar, done }: { bar: Segment[]; done: number }) {
  const position = bar.findIndex((segment) => segment.current) + 1;
  const missed = bar.filter((segment) => segment.state === 'wrong').length;
  const summary =
    (position > 0 ? `Card ${position} of ${bar.length}` : `${done} of ${bar.length} done`) +
    (missed > 0 ? `, ${missed} missed` : '');
  return (
    <div
      className="lesson-progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={bar.length}
      aria-valuenow={done}
      aria-valuetext={summary}
    >
      {bar.map((segment, i) => (
        <span
          key={i}
          className={`segment ${segment.state}${segment.current ? ' current' : ''}`}
          title={`Card ${i + 1}: ${SEGMENT_NAMES[segment.state]}`}
        />
      ))}
    </div>
  );
}
