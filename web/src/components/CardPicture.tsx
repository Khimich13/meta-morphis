import { type CSSProperties, type RefObject, useRef, useState } from 'react';

import { type Card, isHorizontal, readingTurn, SIDEWAYS_ART_BOX, visibleName } from '../lib/cards';
import { useLargeView } from '../lib/largeView';
import { canSpeak, sayName } from '../lib/speech';
import './CardPicture.css';
import { standsIn, TurningLargeView, useOpenOnTurn } from './OpenOnTurn';

interface CardPictureProps {
  card: Card;
  /** Load the picture only when it scrolls into view (long lists) */
  lazy?: boolean;
  /** Shows the button that reads the name aloud, as the large view does */
  speaker?: boolean;
  /**
   * A side printed sideways, or an aftermath card, opens in the large
   * view when a phone turns sideways, to read it the right way up: a
   * lesson's answer card
   */
  openOnTurn?: boolean;
  /** Shows the back side first: a lesson's answer card, asked by its back */
  startOnBack?: boolean;
}

/**
 * A card's full picture with its own large view: tapping it shows the
 * card as large as the screen allows, where it can also zoom. A lesson's
 * answer card. The card list, whose one large view moves between cards,
 * uses PlainCardPicture instead.
 */
export default function CardPicture({
  card,
  lazy = false,
  speaker = false,
  openOnTurn = false,
  startOnBack = false,
}: CardPictureProps) {
  const [showingBack, setShowingBack] = useState(startOnBack);
  const flip = () => setShowingBack(!showingBack);
  const large = useLargeView();
  const picture = useRef<HTMLDivElement>(null);
  const turn = useOpenOnTurn(openOnTurn && readingTurn(card, showingBack) !== null, picture, large);

  return (
    <>
      <PlainCardPicture
        ref={picture}
        card={card}
        lazy={lazy}
        showingBack={showingBack}
        onFlip={flip}
        onEnlarge={turn.openByTap}
        // Two fingers on the card open the large view too, to pinch there
        onTwoFingers={turn.openByTap}
        speaker={speaker}
        hidden={standsIn(turn, large)}
      />
      <TurningLargeView
        card={card}
        showingBack={showingBack}
        onFlip={flip}
        large={large}
        turn={turn}
      />
    </>
  );
}

/**
 * A card's full picture, which asks its parent to show it larger, and
 * to turn it over: the parent keeps track of the side showing.
 * A double-faced card gets a round button over its artwork that turns
 * it over to the back and back again.
 *
 * Card pictures are shown as they are: never stretched or dimmed. The
 * button sits over the artwork, never over the artist name or the
 * copyright at the bottom of the card, which Scryfall asks to keep visible.
 */
export function PlainCardPicture({
  ref,
  card,
  lazy = false,
  showingBack,
  onFlip,
  onEnlarge,
  onTwoFingers,
  speaker = false,
  hidden = false,
}: {
  ref?: RefObject<HTMLDivElement | null>;
  card: Card;
  lazy?: boolean;
  showingBack: boolean;
  onFlip: () => void;
  onEnlarge: () => void;
  /** Two fingers touching the card; in the card list, they pinch the list instead */
  onTwoFingers?: () => void;
  speaker?: boolean;
  /** Hidden but still taking its place */
  hidden?: boolean;
}) {
  return (
    <div
      ref={ref}
      className={pictureClass(card)}
      style={{ ...buttonCorner(card, showingBack), visibility: hidden ? 'hidden' : undefined }}
    >
      <button
        className="enlarge"
        aria-label={`Enlarge ${card.name}`}
        onClick={onEnlarge}
        onTouchStart={(event) => {
          if (event.touches.length === 2) onTwoFingers?.();
        }}
      >
        <CardSides card={card} showingBack={showingBack} lazy={lazy} />
      </button>
      {speaker && <SayOnCard name={visibleName(card, showingBack)} />}
      <FlipButton card={card} showingBack={showingBack} onFlip={onFlip} />
    </div>
  );
}

/** Only a double-faced card gets the 3D settings - see CardPicture.css */
export function pictureClass(card: Card): string {
  return card.images.length > 1 ? 'card-picture two-sided' : 'card-picture';
}

/**
 * The art box the buttons go by on an upright card the export gives none:
 * the modern frame's (ART_BOXES["2015"] in meta_morphis/card_layout.py).
 * Such a card is shown in a special or joke printing whose frame changes
 * from set to set: extended art, a promo, Unfinity's showcase frame, a
 * borderless planeswalker. Nearly all have their artwork's top right
 * corner about there; 30% down, where the buttons went before, was the
 * middle of their artwork.
 */
const MODERN_ART_BOX = [0.079, 0.114, 0.84, 0.44];

/**
 * Where the buttons over a card go: the top right corner of its artwork,
 * a little inside it, from the card's art box (see art_box in
 * meta_morphis/card_layout.py). Artwork on the left half of the card (classes
 * and cases) gets them in its top left corner instead, at the card's
 * edge rather than in its middle. Both sides of a double-faced card use
 * the front's box, so the buttons stay put when it turns, but a battle,
 * whose back goes by its own as its front is printed sideways. A side printed
 * sideways gets them in the corner that is the artwork's top right when
 * turned to read. A card without a box goes by MODERN_ART_BOX.
 */
export function buttonCorner(card: Card, showingBack: boolean): CSSProperties {
  // CSS variables, which React's style types don't list
  if (isHorizontal(card, showingBack)) {
    // The box's top left corner: the artwork's top right one, turned
    const [left, top] = SIDEWAYS_ART_BOX;
    return {
      '--button-top': `${(top + 0.015) * 100}%`,
      '--button-left': `${(left + 0.02) * 100}%`,
      '--button-right': 'auto',
    } as Record<string, string> as CSSProperties;
  }
  // A battle's back is upright, its front printed sideways: the back
  // goes by its own box
  const backBox = showingBack && card.horizontal[0] ? card.back?.art_box : null;
  const [left, top, width] = backBox ?? card.art_box ?? MODERN_ART_BOX;
  const corner: Record<string, string> = { '--button-top': `${(top + 0.015) * 100}%` };
  if (left + width < 0.6) {
    corner['--button-left'] = `${(left + 0.02) * 100}%`;
    corner['--button-right'] = 'auto';
  } else {
    corner['--button-right'] = `${(1 - left - width + 0.02) * 100}%`;
  }
  return corner as CSSProperties;
}

/** The card's sides stacked, turned to the one showing */
export function CardSides({
  card,
  showingBack,
  lazy,
  pictures = card.images,
  nameHidden = false,
}: {
  card: Card;
  showingBack: boolean;
  lazy: boolean;
  /** Other pictures of the same sides, e.g. larger ones */
  pictures?: string[];
  /** For a question: the alt text must not give the answer away */
  nameHidden?: boolean;
}) {
  const [front, back] = pictures;
  const name = nameHidden ? 'Card with its name hidden' : card.name;
  return (
    <div className={showingBack ? 'card-sides flipped' : 'card-sides'}>
      {/* crossOrigin lets the saved copy of the picture be used */}
      <img
        className="card-side"
        src={front}
        alt={name}
        loading={lazy ? 'lazy' : undefined}
        // Turned into pixels in the background, so scrolling never waits for it
        decoding="async"
        crossOrigin="anonymous"
        aria-hidden={showingBack}
      />
      {back !== undefined && card.meld_half !== null && (
        // A meld card's back: half of the melded card's picture, turned
        // as the back prints it (see .meld-back in CardPicture.css)
        <div className={`card-side card-back meld-back ${card.meld_half}`}>
          <img
            src={back}
            alt={`${name}, back`}
            loading={lazy ? 'lazy' : undefined}
            decoding="async"
            crossOrigin="anonymous"
            aria-hidden={!showingBack}
          />
        </div>
      )}
      {back !== undefined && card.meld_half === null && (
        <img
          className="card-side card-back"
          src={back}
          alt={`${name}, back`}
          loading={lazy ? 'lazy' : undefined}
          decoding="async"
          crossOrigin="anonymous"
          aria-hidden={!showingBack}
        />
      )}
    </div>
  );
}

/** Nothing for a single-faced card */
export function FlipButton({
  card,
  showingBack,
  onFlip,
}: {
  card: Card;
  showingBack: boolean;
  onFlip: () => void;
}) {
  if (card.images.length < 2) return null;
  return (
    <button
      className="card-button flip"
      aria-label={showingBack ? 'Flip to see the front' : 'Flip to see the back'}
      onClick={onFlip}
    >
      ↻
    </button>
  );
}

/**
 * Reads the card's name aloud; in the large view and on a lesson's answer
 * card, where there is room for it. Nothing in a browser that can't speak.
 */
export function SayOnCard({ name }: { name: string }) {
  if (!canSpeak()) return null;
  return (
    <button
      className="card-button say-on-card"
      aria-label={`Say ${name}`}
      onClick={() => sayName(name)}
    >
      {/* A drawn speaker rather than an emoji, so it takes the button's
          see-through color like the flip symbol does */}
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M3 9v6h4l5 5V4L7 9H3z" />
        <path
          d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
