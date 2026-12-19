// A field for a list's new name, in the place of the name itself: in the
// list's card list, in its row on Your lists, and in the title of the
// form that makes a new one.

import { useEffect, useId, useRef } from 'react';

import { MAX_NAME_LENGTH } from '../lib/customLists';
import './NameField.css';

/** How far a finger can move, in page pixels, and still be a tap */
const TAP_MOVE = 10;

/**
 * Done when the keyboard goes away by itself: its Done key, the ✓ above
 * it on iPhones, Enter on a computer. Called off, the old name kept, by a
 * tap anywhere outside the field or Escape; not by scrolling. The page can't tell the ✓
 * from other ways the field loses the keyboard, but it sees a tap on the
 * page: one comes first when the field loses it to a tap.
 *
 * Leaving the app or locking the phone is neither: the field stays, with
 * the name as typed and nothing saved, for when the player is back.
 *
 * A name another list has is said in the field itself, at its end, as it
 * is typed. Done does nothing then, so the keyboard stays to change it;
 * the ✓ takes the keyboard away all the same, and each screen's onDone
 * keeps the old name.
 *
 * Each screen sizes it (the name-field class) to the name it stands in for.
 */
export default function NameField({
  value,
  placeholder = 'List name',
  taken,
  onChange,
  onDone,
  onCancel,
}: {
  value: string;
  /** What shows while the field is blank */
  placeholder?: string;
  /** Another list has the name typed (see nameTaken) */
  taken: boolean;
  onChange: (typed: string) => void;
  onDone: (typed: string) => void;
  onCancel: () => void;
}) {
  // Escape or a tap outside takes the field away, and a field taken away
  // while it has the keyboard may lose it as well: that is no rename
  const cancelled = useRef(false);
  const warning = useId();
  const box = useRef<HTMLDivElement>(null);
  // A finger down outside the field, until it is known to be a tap or a scroll
  const touch = useRef<{ id: number; x: number; y: number } | null>(null);

  // A tap outside the field calls it off: on an iPhone a tap on a blank
  // part of the page doesn't take the keyboard away at all. A finger is
  // a tap once it lifts having barely moved; one the browser takes for
  // scrolling is sent pointercancel instead, or moves (on a page too short
  // to scroll). A mouse button calls it off as it goes down, as the field
  // loses the keyboard then.
  useEffect(() => {
    function stop() {
      cancelled.current = true;
      onCancel();
    }
    function down(event: PointerEvent) {
      if (event.target instanceof Node && box.current?.contains(event.target)) return;
      if (event.pointerType === 'mouse') stop();
      else touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
    function up(event: PointerEvent) {
      const start = touch.current;
      if (start?.id !== event.pointerId) return;
      touch.current = null;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_MOVE) stop();
    }
    function scrolled(event: PointerEvent) {
      if (touch.current?.id === event.pointerId) touch.current = null;
    }
    // In the capture phase, before whatever was tapped acts on it
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', scrolled, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', scrolled, true);
    };
  }, [onCancel]);

  return (
    // The box drawn around both the name and the warning, as one field
    <div ref={box} className={`name-field${taken ? ' taken' : ''}`}>
      <input
        aria-label="List name"
        placeholder={placeholder}
        value={value}
        aria-invalid={taken}
        aria-describedby={taken ? warning : undefined}
        // Typing stops at the longest name a list keeps (see listName)
        maxLength={MAX_NAME_LENGTH}
        // Straight to typing, the old name chosen so it is easy to replace
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        enterKeyHint="done"
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => {
          // Not while a finger is down outside: if it is a tap, it calls
          // the rename off as it lifts
          if (cancelled.current || touch.current !== null || pageLeft(event.currentTarget)) {
            return;
          }
          onDone(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !taken) event.currentTarget.blur();
          if (event.key === 'Escape') {
            cancelled.current = true;
            onCancel();
          }
        }}
      />
      {taken && (
        // Short, to fit beside the name; read out in full
        <span
          id={warning}
          className="name-taken"
          role="alert"
          aria-label="You already have a list with this name"
        >
          Name taken
        </span>
      )}
    </div>
  );
}

/**
 * Whether the field lost the keyboard because the whole page did: the
 * player left the app or locked the phone. The ✓ above an iPhone's
 * keyboard leaves the page focused, with no field in it. When the page
 * loses focus the field it had stays the page's active one.
 */
function pageLeft(field: HTMLInputElement): boolean {
  return (
    document.visibilityState === 'hidden' ||
    !document.hasFocus() ||
    document.activeElement === field
  );
}
