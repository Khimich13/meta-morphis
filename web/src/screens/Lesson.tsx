import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import Artwork, { ArtTarget } from '../components/Artwork';
import CardPicture from '../components/CardPicture';
import CoveredCard from '../components/CoveredCard';
import Feedback, { type Before, pipChange } from '../components/Feedback';
import LessonProgress from '../components/LessonProgress';
import OptionButton, { AnswerLabel } from '../components/OptionButton';
import { type Card, CARD_RATIO, partOf } from '../lib/cards';
import { prefersLessMotion } from '../lib/motion';
import {
  cardStanding,
  localDay,
  type Progress,
  recordAnswer,
  type Standing,
  streak,
} from '../lib/progress';
import {
  afterAnswer,
  isCorrect,
  isFinished,
  isFirstTry,
  type Question,
  segments,
  startLesson,
} from '../lib/quiz';
import { KINDS, type Option } from '../lib/questionKinds';
import {
  answerNotes,
  LEVEL_UP_DELAY,
  lessonEndNotes,
  levelUpNotes,
  playNotes,
} from '../lib/sounds';
import './Lesson.css';

interface LessonProps {
  /**
   * The cards it may ask about, in the order new ones are learned (see
   * chooseLessonCards in quiz.ts). They must stay the same until a
   * lesson ends; another lesson takes those given when it starts.
   */
  cards: readonly Card[];
  /** Where wrong answers come from beyond `cards`, see makeQuestion in quiz.ts */
  moreCards: readonly (readonly Card[])[];
  /** Decides which cards the lesson asks about */
  progress: Progress;
  /** Called with the first answer to each card - repeats are not reported */
  onAnswer: (card: Card, correct: boolean) => void;
  /** Called when another lesson starts after one has finished */
  onLessonStart: () => void;
  /** Called once when the last question has been answered */
  onLessonFinished: () => void;
  /** Called when the player leaves the lesson, finished or not */
  onDone: () => void;
  /** Whether the lesson makes sounds, see lib/sounds.ts */
  soundsOn: boolean;
}

export default function Lesson({
  cards,
  moreCards,
  progress,
  onAnswer,
  onLessonStart,
  onLessonFinished,
  onDone,
  soundsOn,
}: LessonProps) {
  // The rules for what comes next are in quiz.ts
  const [lesson, setLesson] = useState(() =>
    startLesson(cards, progress, localDay(), Math.random, moreCards),
  );
  // The answer chosen for the question on screen, or null while choosing
  const [picked, setPicked] = useState<Option | null>(null);
  // The card's record before this answer, to show how the answer changed it
  const [before, setBefore] = useState<Before | null>(null);
  // Whether the lesson just finished was the day's first, which makes the
  // streak grow: Lesson complete says so
  const [streakGrew, setStreakGrew] = useState(false);
  // Set at the first tap on an answer, before the screen changes: the
  // buttons stay on screen until the animation swaps them out, and a
  // second tap meanwhile must not answer again
  const answered = useRef(false);
  // The box the full card shows in after an answer, and the card's width
  // in it, so the feedback below can be just as wide
  const pictureBox = useRef<HTMLDivElement>(null);
  const cardWidth = useCardWidth(pictureBox, picked !== null);

  function pick(option: Option) {
    if (answered.current) return;
    answered.current = true;
    const question = lesson.queue[0];
    const correct = isCorrect(question, option);
    const record = progress.cards[question.card.oracle_id];
    // A repeat in the lesson never counts: the card was answered today
    const counted = isFirstTry(lesson, question.card) && record?.last !== localDay();
    const answer = () => {
      setPicked(option);
      setBefore({ record, counted });
      // Saved progress counts the first answer to each card only: a right
      // answer on a repeat comes straight after seeing the answer
      if (isFirstTry(lesson, question.card)) {
        onAnswer(question.card, isCorrect(question, option));
      }
    };
    if (soundsOn) {
      // At once, before any animation: the sound answers the tap itself
      playNotes(answerNotes(correct));
      // And as the feedback paints the card's new pip: the record as the
      // answer leaves it, worked out here since saving it comes later
      const after = counted
        ? recordAnswer(progress, question.card.oracle_id, correct, localDay()).cards[
            question.card.oracle_id
          ]
        : record;
      if (pipChange({ record, counted }, after, correct) === 'up') {
        playNotes(levelUpNotes(cardStanding(after) === 'mastered'), LEVEL_UP_DELAY);
      }
    }
    if (prefersLessMotion()) {
      answer();
      return;
    }
    // Once the card is there, it settles with a small pulse after a right
    // answer, and shakes its head after a wrong one
    const afterwards = correct ? pulseCard : shakeCard;
    if (!('startViewTransition' in document)) {
      flushSync(answer);
      afterwards();
      return;
    }
    // The artwork flies into the full card's art box, a view transition
    // (see Lesson.css). The browser captures the screen before and after
    // the change and morphs between the two. .answer-animating marks the
    // page meanwhile, see Lesson.css.
    const page = document.documentElement;
    page.classList.add('answer-animating');
    const transition = document.startViewTransition(async () => {
      flushSync(answer);
      await cardPictureReady();
    });
    transition.finished
      .catch(() => {
        // The animation failed: the answer is shown anyway, by flushSync
      })
      .finally(() => {
        page.classList.remove('answer-animating');
        afterwards();
      });
  }

  function next() {
    // Continue only appears after an answer, so this is just a safeguard
    if (picked === null) return;
    const after = afterAnswer(
      lesson,
      isCorrect(lesson.queue[0], picked),
      cards,
      Math.random,
      moreCards,
    );
    if (isFinished(after)) {
      // No lesson finished today yet: this one makes the streak grow
      const grew = !progress.lessonDays.includes(localDay());
      setStreakGrew(grew);
      if (soundsOn) playNotes(lessonEndNotes(after.score === after.total, grew));
      onLessonFinished();
    }
    setLesson(after);
    setPicked(null);
    answered.current = false;
  }

  function restart() {
    onLessonStart();
    setLesson(startLesson(cards, progress, localDay(), Math.random, moreCards));
    setPicked(null);
    answered.current = false;
  }

  if (isFinished(lesson)) {
    return (
      <section className="lesson">
        <div className="lesson-done">
          <h2>Lesson complete</h2>
          <p className="score">
            {lesson.score} / {lesson.total}
          </p>
          <p>right on the first try</p>
          {/* The saved progress has this lesson's day by now */}
          {streakGrew && (
            <p className="streak-grew">🔥 {streak(progress, localDay())}-day streak</p>
          )}
        </div>
        <div className="lesson-actions">
          <button className="primary" onClick={restart}>
            Another lesson
          </button>
          <button onClick={onDone}>Back</button>
        </div>
      </section>
    );
  }

  const question = lesson.queue[0];
  const card = question.card;
  // What the question shows and asks, see questionKinds.ts
  const kind = KINDS[question.kind];
  const repeat = !isFirstTry(lesson, card);
  // Read from the saved progress, so after an answer it includes it
  const record = progress.cards[card.oracle_id];
  // Whether the question on screen was answered right; null while choosing
  const answer = picked === null ? null : isCorrect(question, picked);
  // The side, half or spell asked about: its artwork, picture and so on
  const asked = partOf(card, question.part);
  // Cards answered right, including this one as soon as it is
  const done = lesson.done + (answer === true ? 1 : 0);
  const bar = segments(lesson, answer);

  return (
    <section className="lesson">
      <header className="lesson-bar">
        <button className="leave" onClick={onDone} aria-label="Leave the lesson">
          {/* Drawn, not the ✕ character: the system font doesn't have it,
              so it came from a fallback font that sat it higher or lower
              than the card number, differently on each device */}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6 18 18M18 6 6 18" />
          </svg>
        </button>
        <LessonProgress bar={bar} done={done} />
        {/* Which card is on screen - on a repeat, the missed card's own number */}
        <span className="position">
          {bar.findIndex((segment) => segment.current) + 1}/{lesson.total}
        </span>
      </header>

      {picked === null ? (
        <>
          {/* The question and what it asks about, together, so the line
              can span exactly the card's width (see Lesson.css) */}
          <div
            className={`question-body ${question.kind}-question${kind.shows === 'coveredCard' ? ' covered-question' : ''}`}
          >
            {/* The question over the left edge, its label over the right */}
            <div className="question-line">
              <h2 className="question">{kind.prompt(card, question.part)}</h2>
              <QuestionLabel repeat={repeat} standing={cardStanding(record)} />
            </div>
            <Shown question={question} />
          </div>
          <ul className="options">
            {question.options.map((option) => (
              // The answers to a question about the cost are all the same card
              <li key={`${option.card.oracle_id}-${option.name}`}>
                <OptionButton onPick={() => pick(option)}>
                  <AnswerLabel question={question} option={option} />
                </OptionButton>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          {/* After a question about the full card, the covered card turns
              into this one (see Lesson.css), uncovering what it asked for */}
          <div
            ref={pictureBox}
            className={kind.shows === 'coveredCard' ? 'picture after-picture' : 'picture'}
          >
            {/* One side at a time, which a double-faced card can turn over:
                first the side asked about, and a flip card the way up it
                was asked. The full card shows its own artist and
                copyright. */}
            <CardPicture
              key={card.oracle_id}
              card={card}
              speaker
              openOnTurn
              startOnBack={asked.back || asked.turned}
            />
            {/* Where the artwork lands after an answer: the side's art box */}
            {kind.shows === 'artwork' && <ArtTarget part={asked} />}
          </div>
          <Feedback
            question={question}
            picked={picked}
            before={before}
            record={record}
            cardWidth={cardWidth}
            onContinue={next}
          />
        </>
      )}
    </section>
  );
}

/**
 * What the question shows above its answers, as its kind says (see Shows
 * in questionKinds.ts). Each is its own for each question, so nothing of
 * one, such as a cut or a cover's paint, ever shows on another.
 */
function Shown({ question }: { question: Question }) {
  const { card, part } = question;
  const kind = KINDS[question.kind];
  switch (kind.shows) {
    case 'coveredCard':
      return (
        <CoveredCard
          key={`${card.oracle_id}-${question.kind}-${part}`}
          card={card}
          part={part}
          hides={kind.cover}
        />
      );
    case 'artwork':
      return <Artwork key={`${card.oracle_id}-${part}`} part={partOf(card, part)} />;
  }
}

/**
 * After a right answer: the full card grows a little and back, as if
 * settling into place. It only grows; the picture itself is untouched.
 */
function pulseCard() {
  document
    .querySelector('.picture .card-picture')
    ?.animate([{ scale: '1' }, { scale: '1.03' }, { scale: '1' }], {
      duration: 260,
      easing: 'ease-in-out',
    });
}

/**
 * After a wrong answer: the full card shakes briefly from side to side,
 * like a head saying no. It only moves; the picture itself is untouched.
 */
function shakeCard() {
  document
    .querySelector('.picture .card-picture')
    ?.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-9px)' },
        { transform: 'translateX(8px)' },
        { transform: 'translateX(-6px)' },
        { transform: 'translateX(4px)' },
        { transform: 'translateX(-2px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
}

/**
 * Waits until the full card's picture can be drawn, so the animation
 * doesn't capture a blank card - but at most 300ms, so a slow download
 * never holds it up
 */
function cardPictureReady(): Promise<unknown> {
  const picture = document.querySelector<HTMLImageElement>('.picture img');
  if (picture === null) return Promise.resolve();
  return Promise.race([
    picture.decode().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 300)),
  ]);
}

/** A label beside the question: a card missed earlier in the lesson, or a
 *  card never seen before. It names the card's state, not an action, so it
 *  doesn't read as a button. */
function QuestionLabel({ repeat, standing }: { repeat: boolean; standing: Standing }) {
  if (repeat) return <p className="label again">Missed</p>;
  if (standing === 'new') return <p className="label new">New</p>;
  return null;
}

/**
 * The width of the full card shown in this box after an answer, in pixels,
 * kept up to date as the screen changes. Null until measured. The card's
 * own CSS (.picture > .card-picture) sizes it from the box the same way:
 * the full width, or less when the height runs out first.
 */
function useCardWidth(box: RefObject<HTMLDivElement | null>, shown: boolean): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!shown || element === null) return;
    const observer = new ResizeObserver(([entry]) => {
      const room = entry.contentRect;
      setWidth(Math.min(room.width, room.height * CARD_RATIO));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, shown]);
  return width;
}
