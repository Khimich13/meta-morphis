// A screen's heading, with Back before it as an arrow alone, as in the
// card list's bar: one row instead of two, so the screen's own fields
// start higher.

import { type ReactNode, useRef } from 'react';

import { useOneLine, useSlideWhenLong } from '../lib/oneLine';
import './ScreenTitle.css';

export default function ScreenTitle({
  title,
  suggested = false,
  onBack,
  slides = false,
  field,
  end,
}: {
  title: string;
  /**
   * The title is the app's suggestion, not yet the player's choice: a
   * new list's name made from its filters. Drawn dimmer, like a hint.
   */
  suggested?: boolean;
  /** None on a screen there is no going back from: the first one a new player sees */
  onBack: (() => void) | null;
  /**
   * A long title sliding along the row and back to show it all, at its
   * usual size (see useSlideWhenLong): a name the player typed. Otherwise
   * a long one gets smaller letters (see useOneLine). On one line either
   * way, so a long name never pushes the screen down.
   */
  slides?: boolean;
  /** In the title's place while it is being changed: a field for it */
  field?: ReactNode;
  /** At the row's end: what acts on the screen as a whole, like a menu */
  end?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Sized again when it comes back after the field: a new heading, which
  // starts at the styles' size
  const shown = field === undefined || field === null;
  useOneLine(heading, title, { shown: shown && !slides });
  useSlideWhenLong(heading, title, { shown: shown && slides });
  return (
    <div className="screen-title">
      {onBack !== null && (
        <button className="back" onClick={onBack} aria-label="Back">
          ←
        </button>
      )}
      {field ?? (
        <h1 ref={heading} className={suggested ? 'suggested' : undefined}>
          {/* What slides when the name is too long (see useSlideWhenLong) */}
          <span>{title}</span>
        </h1>
      )}
      {end}
    </div>
  );
}
