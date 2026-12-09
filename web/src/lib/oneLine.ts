// A heading kept on one line however long its words: the screens' titles
// and the card list's bar, whose names the player types or the choices
// build ("Modern's 100 most played blue or red noncreature cards").

import { type RefObject, useLayoutEffect } from 'react';

// Where words too long for their row fade out: the last this much of it
const FADE = 'linear-gradient(to right, #000 calc(100% - 2em), transparent)';

/**
 * Makes the heading's letters smaller when it is too long for its row,
 * just enough to fit on one line; never larger than the styles make
 * them. Measured on the device, not worked out from the screen's width:
 * phones' fonts differ in width, and an iPhone's is wider than most.
 * Measured again whenever the row's width changes, as when the phone
 * turns, for other words, and when it is `shown` again after something
 * else stood in its place (a new heading, at the styles' size).
 *
 * When it `fades`, the letters get no smaller than the page's own text,
 * and words still too long then fade out at the row's end: a name to read
 * rather than tiny letters, and no "…", which beside a list's ⋯ looks
 * like a second one. Otherwise they get as small as it takes.
 */
export function useOneLine(
  ref: RefObject<HTMLElement | null>,
  text: string,
  { fades = false, shown = true }: { fades?: boolean; shown?: boolean } = {},
) {
  // Before the screen is drawn, so the heading never shows too big first
  useLayoutEffect(() => {
    const heading = ref.current;
    const row = heading?.parentElement;
    if (!shown || !heading || !row) return;
    // The words' width on their one line (white-space: nowrap in the
    // heading's styles), to the fraction of a pixel: scrollWidth would
    // round it, and an overflow of less than a pixel would cut off the end
    const words = document.createRange();
    words.selectNodeContents(heading);
    const tooLong = () =>
      words.getBoundingClientRect().width > heading.getBoundingClientRect().width;
    const fade = (on: boolean) => {
      heading.style.setProperty('-webkit-mask-image', on ? FADE : '');
      heading.style.setProperty('mask-image', on ? FADE : '');
      // Faded rather than ended with the styles' "…"
      heading.style.textOverflow = on ? 'clip' : '';
    };
    const fit = () => {
      // From the styles' size each time: a wider row may fit it whole again
      heading.style.fontSize = '';
      fade(false);
      if (!tooLong()) return;
      const full = parseFloat(getComputedStyle(heading).fontSize);
      const room = heading.getBoundingClientRect().width;
      const needed = words.getBoundingClientRect().width;
      // The page's text size, on whole half pixels as the steps below
      const text = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const smallest = fades ? Math.min(full, Math.ceil(text * 2) / 2) : 0.5;
      // Letters' widths grow with their size, but not always exactly:
      // then half a pixel smaller at a time until the words fit
      let size = Math.max(smallest, Math.floor(((full * room) / needed) * 2) / 2);
      heading.style.fontSize = `${size}px`;
      while (tooLong() && size > smallest) {
        size -= 0.5;
        heading.style.fontSize = `${size}px`;
      }
      if (fades && tooLong()) fade(true);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [ref, text, fades, shown]);
}
