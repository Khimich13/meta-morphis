// The lesson's answer buttons and what they say, which the feedback after
// a wrong answer says too. Their styles are with the lesson's, in
// Lesson.css.

import { type ReactNode, useLayoutEffect, useRef } from 'react';

import { KINDS, type Option } from '../lib/questionKinds';
import type { Question } from '../lib/quiz';
import ManaCost from './ManaCost';

/**
 * An answer button, its name or cost always on one line: one too long
 * for the button gets text just small enough to fit. Measured before the
 * button is first shown, and again whenever its width changes, as when
 * the phone turns.
 */
export default function OptionButton({
  children,
  onPick,
}: {
  children: ReactNode;
  onPick: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const text = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const box = button.current;
    const span = text.current;
    if (!box || !span) return;
    let width = -1;
    const fit = () => {
      // Only a new width can change the fit; the text's own size changes
      // the button's height, which must not measure it again
      if (box.clientWidth === width) return;
      width = box.clientWidth;
      // The size is the button's own, not the span's: a smaller span alone
      // would sit low, on the line of the full-size text
      box.style.fontSize = '';
      const style = getComputedStyle(box);
      const room = width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const needed = span.getBoundingClientRect().width;
      if (needed > room) box.style.fontSize = `${Math.floor((room / needed) * 1000) / 1000}em`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return (
    // data-own-sound: no tap tick, the answer's own sound plays (lib/sounds.ts)
    <button ref={button} onClick={onPick} data-own-sound>
      <span ref={text}>{children}</span>
    </button>
  );
}

/** What an answer shows: a card's name, a cost's symbols, or a power and toughness */
export function AnswerLabel({ question, option }: { question: Question; option: Option }) {
  return KINDS[question.kind].symbols ? <ManaCost cost={option.name} /> : option.name;
}
