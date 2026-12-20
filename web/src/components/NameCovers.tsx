// The covers over a card's name, for the question that shows the full
// card: on the card in the lesson (CoveredCard.tsx), and on its large
// view, which a turn of the phone opens for a card printed sideways (see
// TurningLargeView in OpenOnTurn.tsx).

import type { CSSProperties } from 'react';

import './NameCovers.css';

/**
 * Where a card's name is covered, as [left, top, width, height] shares of
 * the card: in its title bar - in both on a flip card whose names give
 * each other away - and in the text box
 */
export interface NameCover {
  bars: CoveredBar[];
  inText: number[][];
}

/**
 * A title bar's covered part. `painted` is the bar painted over the name,
 * as a picture to lay over it, or null until it is painted - or if it
 * can't be.
 */
export interface CoveredBar {
  place: number[];
  painted: string | null;
}

/**
 * How many pixels are taken off the top and the bottom of a cover in the
 * text box, so it sits a little thinner over the line's letters
 */
const TEXT_COVER_TRIM = 1;

/**
 * The covers, laid over a card's picture: the title bar's painted, or a
 * plain bar until then; a plain bar wherever else the name is printed in
 * the text box, so it is plain to see that a word was taken out there.
 * Their parent must be the card's own size.
 */
export default function NameCovers({ cover }: { cover: NameCover }) {
  return (
    <>
      {cover.bars.map(({ place, painted }, i) => (
        <div
          key={`bar-${i}`}
          className={painted ? 'name-cover painted' : 'name-cover'}
          aria-hidden="true"
          style={coverStyle(place, 0)}
        >
          {painted && <img src={painted} alt="" />}
        </div>
      ))}
      {cover.inText.map((place, i) => (
        <div
          key={`text-${i}`}
          className="name-cover in-text"
          aria-hidden="true"
          style={coverStyle(place, TEXT_COVER_TRIM)}
        />
      ))}
    </>
  );
}

/** A cover's place on the card, `trim` pixels thinner at its top and bottom */
function coverStyle([left, top, width, height]: number[], trim: number): CSSProperties {
  return {
    left: `${left * 100}%`,
    top: `calc(${top * 100}% + ${trim}px)`,
    width: `${width * 100}%`,
    height: `calc(${height * 100}% - ${2 * trim}px)`,
  };
}
