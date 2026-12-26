// The rows of a dropdown with many choices, a box at their top narrowing
// them as the player types: the type line's words (TypeLineFields). The
// choices already made come first, ticked, then those that would still
// leave cards with the other filters, each with how many; one that would
// leave none shows only as its letters are typed, dimmed, so the player
// sees why it isn't offered.

import { useState } from 'react';

import { type GroupPlace } from '../lib/filters';
import './FindRows.css';

export default function FindRows<T>({
  chosen,
  offered,
  none,
  find,
  label,
  count,
  places,
  onTap,
  placeholder,
  boxLabel,
  loading,
  noCards,
  notFound,
}: {
  /** Ticked, in the order shown */
  chosen: readonly T[];
  /** Each would leave cards with the other filters, in the order shown */
  offered: readonly T[];
  /** Each would leave no cards: shown only as typed */
  none: readonly T[];
  /** Those of `all` that what is typed finds, in the order of `all`; all of them while the box is empty */
  find: (all: readonly T[], typed: string) => T[];
  /** A row's words, which tell it from the others */
  label: (item: T) => string;
  /** How many cards an offered row would leave */
  count: (item: T) => number;
  /** Each row's place in its group, of the rows shown one after another,
   * for the bracket that joins them; left out when rows have no groups */
  places?: (shown: readonly T[]) => GroupPlace[];
  onTap: (item: T) => void;
  /** The box's hint: "Find a word" */
  placeholder: string;
  /** What the box is for, as a screen reader says it */
  boxLabel: string;
  /** The rows and counts aren't there yet */
  loading: boolean;
  /** What to say when what is chosen leaves no cards with the other filters; null when it leaves some */
  noCards: string | null;
  /** What to say when what is typed finds nothing: "No word of a type line starts with “gob”" */
  notFound: (typed: string) => string;
}) {
  // Starts empty each time the list opens, as the dropdown makes these
  // rows anew then
  const [typed, setTyped] = useState('');
  const shownChosen = find(chosen, typed);
  const shownOffered = find(offered, typed);
  const shownNone = typed.trim() === '' ? [] : find(none, typed);
  const nothing = shownChosen.length + shownOffered.length + shownNone.length === 0;

  /** Rows with the class of each one's place in its group, if any */
  function withPlaces(shown: readonly T[]) {
    const found = places?.(shown);
    return shown.map((each, at) => {
      const place = found?.[at] ?? null;
      return { each, grouped: place === null ? '' : `grouped ${place}` };
    });
  }

  function tap(tapped: T, wasChosen: boolean) {
    // Once a row is picked, the box is ready for the next one's letters
    if (!wasChosen) setTyped('');
    onTap(tapped);
  }

  return (
    <>
      <div className="find-rows-box">
        <input
          type="search"
          value={typed}
          placeholder={placeholder}
          aria-label={boxLabel}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      {loading && <p className="dropdown-hint">Loading…</p>}
      {/* The other filters changed since these were chosen */}
      {!loading && noCards !== null && <p className="dropdown-hint">{noCards}</p>}
      {!loading && nothing && typed.trim() !== '' && (
        <p className="dropdown-hint">{notFound(typed.trim())}</p>
      )}
      {withPlaces(shownChosen).map(({ each, grouped }) => (
        <button
          key={label(each)}
          aria-pressed="true"
          className={`chosen ${grouped}`}
          onClick={() => tap(each, true)}
        >
          <span className="mark" aria-hidden="true">
            ✓
          </span>
          {label(each)}
        </button>
      ))}
      {withPlaces(shownOffered).map(({ each, grouped }) => (
        <button
          key={label(each)}
          aria-pressed="false"
          className={grouped}
          onClick={() => tap(each, false)}
        >
          <span className="mark" aria-hidden="true" />
          {label(each)}
          <span className="row-count">{count(each).toLocaleString()}</span>
        </button>
      ))}
      {withPlaces(shownNone).map(({ each, grouped }) => (
        <button key={label(each)} aria-pressed="false" className={grouped} disabled>
          <span className="mark" aria-hidden="true" />
          {label(each)}
          <span className="row-count">no cards</span>
        </button>
      ))}
    </>
  );
}
