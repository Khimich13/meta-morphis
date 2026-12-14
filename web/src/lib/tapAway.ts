import { type RefObject, useEffect, useEffectEvent } from 'react';

/**
 * While something hangs open over the screen (a menu, a dropdown's
 * list), a tap anywhere outside `element` or Escape calls `close`. The
 * listeners are added when it opens and taken away when it closes, not
 * on every render: `close` may be a new function each time (ListMenu's
 * is), and the latest one is called.
 */
export function useCloseOnTapAway(
  element: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  const onClose = useEffectEvent(close);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!element.current?.contains(event.target as Node)) onClose();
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
  }, [element, open]);
}
