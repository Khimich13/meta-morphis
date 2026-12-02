/**
 * The device asks for less motion (an accessibility setting): views open
 * and close at once, and nothing slides, grows or fades. Read again each
 * time, so a change in the settings counts from the next tap.
 */
export function prefersLessMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
