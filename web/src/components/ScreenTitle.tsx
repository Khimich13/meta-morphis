// A screen's heading, with Back before it as an arrow alone, as in the
// card list's bar: one row instead of two, so the screen's own fields
// start higher.

import { type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';

import './ScreenTitle.css';

export default function ScreenTitle({
  title,
  onBack,
  cut = false,
  field,
  end,
}: {
  title: string;
  /** None on a screen there is no going back from: the first one a new player sees */
  onBack: (() => void) | null;
  /**
   * A long title cut off with "…" rather than in smaller letters: a name
   * the player typed, which can be any length
   */
  cut?: boolean;
  /** In the title's place while it is being changed: a field for it */
  field?: ReactNode;
  /** At the row's end: what acts on the screen as a whole, like a menu */
  end?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useOneLine(heading, title, !cut);
  return (
    <div className="screen-title">
      {onBack !== null && (
        <button className="back" onClick={onBack} aria-label="Back">
          ←
        </button>
      )}
      {field ?? <h1 ref={heading}>{title}</h1>}
      {end}
    </div>
  );
}

/**
 * Makes the heading's letters smaller when it is too long for its row,
 * just enough to fit on one line; never larger than the styles make
 * them. Measured on the device, not worked out from the screen's width:
 * phones' fonts differ in width, and an iPhone's is wider than most.
 * Measured again whenever the row's width changes, as when the phone
 * turns, and for other words. Not at all unless `wanted`.
 */
function useOneLine(ref: RefObject<HTMLHeadingElement | null>, text: string, wanted: boolean) {
  // Before the screen is drawn, so the heading never shows too big first
  useLayoutEffect(() => {
    const heading = ref.current;
    const row = heading?.parentElement;
    if (!wanted || !heading || !row) return;
    // The words' width on their one line (see ScreenTitle.css), to the
    // fraction of a pixel: scrollWidth would round it, and an overflow
    // of less than a pixel would cut off the end
    const words = document.createRange();
    words.selectNodeContents(heading);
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
      let size = Math.floor(((full * room) / needed) * 2) / 2;
      heading.style.fontSize = `${size}px`;
      while (tooLong() && size > 1) {
        size -= 0.5;
        heading.style.fontSize = `${size}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [ref, text, wanted]);
}
