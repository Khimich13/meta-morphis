// The result under the full card after an answer. Its styles are with
// the lesson's, in Lesson.css.

import type { CSSProperties, ReactNode } from 'react';

import {
  backWhen,
  type CardProgress,
  cardStanding,
  localDay,
  MASTERED_LEVEL,
  shownLevel,
} from '../lib/progress';
import type { Option } from '../lib/questionKinds';
import { isCorrect, type Question } from '../lib/quiz';
import { AnswerLabel } from './OptionButton';
import StandingLabel, { type PipChange } from './StandingLabel';

/** A card's record before an answer */
export interface Before {
  /** undefined for a card never seen before */
  record: CardProgress | undefined;
  /**
   * False when the card was already answered today, in this lesson or
   * another: only the first answer of a day counts (see recordAnswer)
   */
  counted: boolean;
}

interface FeedbackProps {
  question: Question;
  picked: Option;
  /** The card's record before this answer */
  before: Before | null;
  /** The card's saved record, with this answer counted */
  record: CardProgress | undefined;
  /** The full card's width above, in pixels; null until measured */
  cardWidth: number | null;
  onContinue: () => void;
}

export default function Feedback({
  question,
  picked,
  before,
  record,
  cardWidth,
  onContinue,
}: FeedbackProps) {
  const correct = isCorrect(question, picked);
  const change: PipChange | null = before === null ? null : pipChange(before, record, correct);
  // This answer made the card mastered: the moment to celebrate
  const justMastered = change === 'up' && cardStanding(record) === 'mastered';
  const toGo = MASTERED_LEVEL - shownLevel(record);
  // Already answered today: practice, the pips stay as they were
  const practice = before !== null && !before.counted && record !== undefined;
  let line: ReactNode = '';
  if (!correct)
    line = (
      <>
        You picked <AnswerLabel question={question} option={picked} />
      </>
    );
  else if (justMastered) line = '⭐ Mastered!';
  else if (change === 'up' && toGo > 0)
    line = `${toGo} more ${toGo === 1 ? 'day' : 'days'} to Mastered`;
  else if (practice) line = `Counts once a day: back ${backWhen(record.due, localDay())}`;
  return (
    <div
      className={correct ? 'feedback correct' : 'feedback wrong'}
      // As wide as the card above it (see .feedback in Lesson.css)
      style={
        cardWidth === null ? undefined : ({ '--card-width': `${cardWidth}px` } as CSSProperties)
      }
    >
      {/* role="status" makes screen readers announce the result */}
      <div role="status" className="feedback-body">
        <p className="verdict">
          {correct ? 'Correct' : 'Not quite'}
          {practice && <span className="practice-tag"> · practice</span>}
        </p>
        {/* The card's pips, big, animating how this answer changed them */}
        <StandingLabel record={record} change={change} />
        {/* The card is in full view above, with its name, so the words
            only say what the pips can't. One line, always there, so the
            box is the same size after every answer. */}
        <p className="feedback-line">{line}</p>
      </div>
      <button className="primary" onClick={onContinue} autoFocus>
        Continue
      </button>
    </div>
  );
}

/** How a counted answer changed the pips, to animate them (and to sound, in Lesson.tsx) */
export function pipChange(before: Before, after: CardProgress | undefined, correct: boolean) {
  if (!before.counted) return null;
  const from = shownLevel(before.record);
  const to = shownLevel(after);
  if (to > from) return 'up';
  if (to < from) return 'down';
  // Wrong with no pip to take away: at ○○○, or mastered above level 3
  return correct ? null : 'miss';
}
