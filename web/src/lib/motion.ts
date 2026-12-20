/**
 * The device asks for less motion (an accessibility setting): views open
 * and close at once, and nothing slides, grows or fades. Read again each
 * time, so a change in the settings counts from the next tap.
 */
export function prefersLessMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Unrolls a list or menu down from what opened it, as it is first drawn.
 * Its corners are rounded as the CSS has them (its border-radius).
 */
export function unroll(element: HTMLElement, corners: string) {
  if (prefersLessMotion()) return;
  element.animate(
    [
      { clipPath: `inset(0 0 100% 0 round ${corners})`, opacity: 0.6 },
      { clipPath: `inset(0 0 0 0 round ${corners})`, opacity: 1 },
    ],
    { duration: 180, easing: 'ease-out' },
  );
}
