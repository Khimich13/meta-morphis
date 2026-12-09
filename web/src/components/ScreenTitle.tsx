// A screen's heading, with Back before it as an arrow alone, as in the
// card list's bar: one row instead of two, so the screen's own fields
// start higher.

import { type ReactNode, useRef } from 'react';

import { useOneLine } from '../lib/oneLine';
import './ScreenTitle.css';

export default function ScreenTitle({
  title,
  onBack,
  fades = false,
  field,
  end,
}: {
  title: string;
  /** None on a screen there is no going back from: the first one a new player sees */
  onBack: (() => void) | null;
  /**
   * A long title in smaller letters only down to the page's text size,
   * then fading out at its end (see useOneLine): a name the player typed.
   * Still on one line, so a long name never pushes the screen down.
   */
  fades?: boolean;
  /** In the title's place while it is being changed: a field for it */
  field?: ReactNode;
  /** At the row's end: what acts on the screen as a whole, like a menu */
  end?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Sized again when it comes back after the field: a new heading, which
  // starts at the styles' size
  const shown = field === undefined || field === null;
  useOneLine(heading, title, { fades, shown });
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
