// Words kept on one line however long: the screens' titles in smaller
// letters, and a list's name, which the player types or the choices build
// ("Modern's 100 most played blue or red noncreature cards"), sliding
// along its room and back: in a screen's title, the card list's bar and
// its row on Your lists.

import { type RefObject, useLayoutEffect } from 'react';

import { prefersLessMotion } from './motion';

// Where words too long for their room fade out when they can't slide:
// the last this much of it
const FADE = 'linear-gradient(to right, #000 calc(100% - 2em), transparent)';

// A name too long for its room slides along it and back, slowly enough to
// read: still at its start long enough to read that first, a shorter
// stop at its end, then back
const SPEED = 40; // px a second
const START_STOP = 2000; // ms
const END_STOP = 1500; // ms
// A slide of a few pixels as slow as a longer one: at that speed it would
// be a twitch
const SHORTEST_SLIDE = 1000; // ms

/**
 * Makes the heading's letters smaller when it is too long for its row,
 * just enough to fit on one line; never larger than the styles make
 * them. Measured on the device, not worked out from the screen's width:
 * phones' fonts differ in width, and an iPhone's is wider than most.
 * Measured again whenever the row's width changes, as when the phone
 * turns, for other words, and when it is `shown` again after something
 * else stood in its place (a new heading, at the styles' size).
 */
export function useOneLine(
  ref: RefObject<HTMLElement | null>,
  text: string,
  { shown = true }: { shown?: boolean } = {},
) {
  // Before the screen is drawn, so the heading never shows too big first
  useLayoutEffect(() => {
    const heading = ref.current;
    const row = heading?.parentElement;
    if (!shown || !heading || !row) return;
    const words = wordsOf(heading);
    const tooLong = () =>
      words.getBoundingClientRect().width > heading.getBoundingClientRect().width;
    const fit = () => {
      // From the styles' size each time: a wider row may fit it whole again
      heading.style.fontSize = '';
      if (!tooLong()) return;
      const full = parseFloat(getComputedStyle(heading).fontSize);
      const room = heading.getBoundingClientRect().width;
      const needed = words.getBoundingClientRect().width;
      // Letters' widths grow with their size, but not always exactly:
      // then half a pixel smaller at a time until the words fit
      let size = Math.max(0.5, Math.floor(((full * room) / needed) * 2) / 2);
      heading.style.fontSize = `${size}px`;
      while (tooLong() && size > 0.5) {
        size -= 0.5;
        heading.style.fontSize = `${size}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [ref, text, shown]);
}

/**
 * Slides a name along the element it shows in (`ref`) and back, over and
 * over, when it is too long for it, so the whole name can be read; its
 * letters stay the styles' size. When the device asks for less motion, it
 * stays put and fades out at its end instead: no "…", which beside a
 * list's ⋯ looks like a second one.
 *
 * The name's words are in one element of their own (a span), the part
 * that slides, inside the one they show through: as wide as the screen
 * leaves it, one line, cutting off the rest (white-space: nowrap and
 * overflow: hidden in its styles). Measured again whenever its width
 * changes, as when the phone turns, for other words, and when it is
 * `shown` again after something else stood in its place.
 */
export function useSlideWhenLong(
  ref: RefObject<HTMLElement | null>,
  text: string,
  { shown = true }: { shown?: boolean } = {},
) {
  // Before the screen is drawn, so a long name never shows cut off by "…" first
  useLayoutEffect(() => {
    const box = ref.current;
    const line = box?.firstElementChild;
    if (!shown || !box || !(line instanceof HTMLElement)) return;
    const words = wordsOf(box);
    let stopSliding = () => {};
    let width = -1;
    const fit = () => {
      // Only for a new width: the words turning into a block to slide may
      // change its height by a fraction, which would start the slide over
      const now = box.getBoundingClientRect().width;
      if (now === width) return;
      width = now;
      stopSliding();
      stopSliding = () => {};
      const distance = words.getBoundingClientRect().width - now;
      if (distance <= 0) return;
      if (prefersLessMotion()) {
        fade(box, FADE);
        stopSliding = () => fade(box, null);
      } else stopSliding = slide(box, line, distance);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => {
      observer.disconnect();
      stopSliding();
    };
  }, [ref, text, shown]);
}

/**
 * The words' width on their one line, to the fraction of a pixel:
 * scrollWidth would round it, and an overflow of less than a pixel would
 * cut off the end
 */
function wordsOf(element: HTMLElement): Range {
  const words = document.createRange();
  words.selectNodeContents(element);
  return words;
}

/** Fades out the element's words by the `mask`, or none with null */
function fade(element: HTMLElement, mask: string | null) {
  element.style.setProperty('-webkit-mask-image', mask ?? '');
  element.style.setProperty('mask-image', mask ?? '');
  // Faded rather than ended with the styles' "…"
  element.style.textOverflow = mask === null ? '' : 'clip';
}

/**
 * Slides the `line` of words left by `distance` and back, over and over,
 * stopping at each end; gives the way to stop it, which puts the words
 * back at their start. Each edge of the `box` they show through fades out
 * while words are hidden past it: at the start only the end fades, at the
 * end only the start, both in between. The fade grows as the words slide
 * under it rather than appearing at once over the first letters.
 *
 * Drawn frame by frame rather than as a CSS animation, so the fades
 * follow where the words are exactly; nothing runs while they stand still.
 */
function slide(box: HTMLElement, line: HTMLElement, distance: number): () => void {
  // The fades as wide as the end's alone (FADE) where there is room
  const edge = 2 * parseFloat(getComputedStyle(box).fontSize);
  const travel = Math.max(SHORTEST_SLIDE, (distance / SPEED) * 1000);
  let timer = 0;
  let frame = 0;
  // Moved as a whole (an inline span can't be): translated, so it slides
  // smoothly by fractions of a pixel
  line.style.display = 'inline-block';
  const place = (moved: number) => {
    line.style.transform = `translateX(${-moved}px)`;
    const start = Math.min(edge, moved);
    const end = Math.min(edge, distance - moved);
    fade(
      box,
      `linear-gradient(to right, transparent, #000 ${start}px, #000 calc(100% - ${end}px), transparent)`,
    );
  };
  // Gently away and gently to a stop
  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
  const go = (from: number, to: number, then: () => void) => {
    let began: number | null = null;
    const step = (now: number) => {
      began ??= now;
      const t = Math.min(1, (now - began) / travel);
      place(from + (to - from) * ease(t));
      if (t < 1) frame = requestAnimationFrame(step);
      else then();
    };
    frame = requestAnimationFrame(step);
  };
  const stop = (at: number, time: number, then: () => void) => {
    place(at);
    timer = window.setTimeout(then, time);
  };
  const forth = () => stop(0, START_STOP, () => go(0, distance, back));
  const back = () => stop(distance, END_STOP, () => go(distance, 0, forth));
  forth();
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    line.style.display = '';
    line.style.transform = '';
    fade(box, null);
  };
}
