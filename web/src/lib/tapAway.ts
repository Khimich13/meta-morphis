import { type RefObject, useEffect, useEffectEvent } from 'react';

/**
 * While something hangs open over the screen (a menu, a dropdown's
 * list), a tap anywhere outside `element` or Escape calls `close`. The
 * listeners are added when it opens and taken away when it closes, not
 * on every render: `close` may be a new function each time (ListMenu's
 * is), and the latest one is called.
 *
 * With `onlyCloses`, that tap does nothing else: a tap meant to put a
 * menu away would otherwise leave the screen when it lands on Back, or
 * open the card under it. Except on a button that opens something itself
 * (aria-expanded), so one tap goes from a list's menu to another's. A
 * form's dropdowns go without it: there the next tap is mostly on the
 * next field or the form's button, and should count.
 */
export function useCloseOnTapAway(
  element: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
  { onlyCloses = false }: { onlyCloses?: boolean } = {},
) {
  const onClose = useEffectEvent(close);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const tapped = event.target as Element;
      if (element.current?.contains(tapped)) return;
      onClose();
      if (onlyCloses && tapped.closest('[aria-expanded]') === null) ignoreClick();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [element, open, onlyCloses]);
}

/**
 * Keeps the click that ends the tap now going on from reaching anything.
 * When none comes, as the finger scrolls or stays too long, it stops
 * waiting, so a later tap counts.
 */
function ignoreClick() {
  const waiting = new AbortController();
  // In the capture phase, before what was tapped acts on it
  const options = { capture: true, signal: waiting.signal };
  document.addEventListener(
    'click',
    (event) => {
      event.stopPropagation();
      event.preventDefault();
      waiting.abort();
    },
    options,
  );
  document.addEventListener('pointerdown', () => waiting.abort(), options);
  document.addEventListener('pointercancel', () => waiting.abort(), options);
}
