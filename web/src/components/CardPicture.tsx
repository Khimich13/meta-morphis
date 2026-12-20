import { type CSSProperties, type RefObject, useRef, useState } from 'react';

import {
  type Card,
  hasMeldBack,
  isHorizontal,
  readingTurn,
  SIDEWAYS_ART_BOX,
  turnedAround,
  turnsOver,
  visibleName,
} from '../lib/cards';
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
  /**
   * Shows the back side first, or a flip card turned around: a lesson's
   * answer card, asked by its back or its half printed upside down
   */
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
 * it over to the back and back again. On a flip card, the button turns
 * the card around, to read its half printed upside down: `showingBack`
 * is then that half the right way up.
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
  choosing = null,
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
  /**
   * While cards are being chosen from the list: whether this one is, and
   * what a tap on it does instead of showing it larger
   */
  choosing?: { chosen: boolean; onToggle: () => void } | null;
}) {
  if (choosing !== null) {
    return (
      <div ref={ref} className={pictureClass(card)} style={buttonCorner(card, showingBack)}>
        <button
          className="enlarge choosing"
          aria-label={card.name}
          aria-pressed={choosing.chosen}
          onClick={choosing.onToggle}
        >
          <CardSides card={card} showingBack={showingBack} lazy={lazy} />
        </button>
        {/* In the flip button's place, so the whole card is one thing to
            tap. Taps on it go through to the card. */}
        <span className="card-button choice" aria-hidden="true">
          {choosing.chosen && '✓'}
        </span>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={pictureClass(card)}
      style={{
        ...buttonCorner(card, showingBack),
        visibility: hidden ? 'hidden' : undefined,
      }}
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

/**
 * How the card turns, if it does: only a double-faced card gets the 3D
 * settings, and only a flip card turns around - see CardPicture.css
 */
export function pictureClass(card: Card): string {
  if (card.images.length > 1) return 'card-picture two-sided';
  return card.flip ? 'card-picture turns-around' : 'card-picture';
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
 * edge rather than in its middle. The back of a double-faced card goes by
 * its own box, as its artwork can sit elsewhere: Jurassic Park's runs out
 * to the card's edges behind Welcome to . . ., a saga with its artwork on
 * the right half, and a battle's back is upright, its front sideways. A
 * back without a box goes by the front's. The buttons slide with the card
 * as it turns (CardPicture.css). A side printed sideways gets them in the
 * corner that is the artwork's top right when turned to read - on a split
 * card, its second half's, which sits elsewhere in each frame - as does a
 * meld card's back, turned the other way: there it is the card's bottom
 * right corner (see meldBackCorner). A card without a box goes by
 * MODERN_ART_BOX. On a flip card turned around, the corner is the
 * artwork's top right one as it is seen.
 */
export function buttonCorner(card: Card, showingBack: boolean): CSSProperties {
  // The buttons' left edge, for one in a left corner, or their right
  // edge, for one in a right corner, moved back by a button's width
  // (CardPicture.css): both from the card's left, so they slide from one
  // corner to the other as the card turns, a battle's too
  let top: number, edge: number, inRightCorner: boolean;
  if (showingBack && hasMeldBack(card)) return meldBackCorner(card.meld_half === 'bottom');
  if (isHorizontal(card, showingBack)) {
    // The box's top left corner: the artwork's top right one, turned
    const [left, boxTop] = card.halves?.[1].art_box ?? SIDEWAYS_ART_BOX;
    [top, edge, inRightCorner] = [boxTop, left + 0.02, false];
  } else {
    const backBox = showingBack ? card.back?.art_box : null;
    const box = backBox ?? card.art_box ?? MODERN_ART_BOX;
    const [left, boxTop, width] = card.flip && showingBack ? turnedAround(box) : box;
    inRightCorner = left + width >= 0.6;
    [top, edge] = [boxTop, inRightCorner ? left + width - 0.02 : left + 0.02];
  }
  // CSS variables, which React's style types don't list
  return {
    '--button-top': `${(top + 0.015) * 100}%`,
    '--button-left': `${edge * 100}%`,
    '--button-shift': inRightCorner ? '-100%' : '0%',
    '--button-rise': '0%',
    '--flip-step': '1',
  } as Record<string, string> as CSSProperties;
}

/**
 * Where the melded card's artwork is on its picture (Brisela, Voice of
 * Nightmares): MELD_RESULT_ART_BOX in meta_morphis/card_layout.py, as
 * left, top, width, height shares of the card. Urza, Planeswalker's
 * starts a little higher, so its buttons sit a little further inside.
 */
const MELD_RESULT_ART_BOX = [0.05, 0.114, 0.912, 0.439];

/**
 * The buttons on a meld card's back, half of the melded card's picture
 * printed turned a quarter clockwise (see .meld-back in CardPicture.css):
 * in the corner that is the top right of the half's artwork once turned
 * back to read, as on a battle's front, which turns the other way. That
 * corner is the card's bottom right, so the speaker's bottom edge goes
 * there and the flip button above it: read, the flip button is left of
 * the speaker, as on a battle. The top half's artwork starts a little
 * below the melded card's title bar; on the bottom half, the artwork's
 * last strip is at the top, above the type line, so the buttons sit at
 * the card's edge, in that strip.
 */
function meldBackCorner(bottomHalf: boolean): CSSProperties {
  const [left, boxTop, width] = MELD_RESULT_ART_BOX;
  // The melded card's top edge runs down the back's right side, and its
  // right edge along the back's bottom; each half is half the melded
  // card's height across the back
  const topHalfTop = boxTop / 0.5;
  const right = bottomHalf ? 1 : 1 - topHalfTop;
  const bottom = left + width;
  // A little inside the corner, as in buttonCorner
  return {
    '--button-top': `${(bottom - 0.015) * 100}%`,
    '--button-left': `${(right - 0.02) * 100}%`,
    '--button-shift': '-100%',
    '--button-rise': '-100%',
    '--flip-step': '-1',
  } as Record<string, string> as CSSProperties;
}

/**
 * The card's sides stacked, turned to the one showing. A flip card has
 * one, turned around to show its half printed upside down.
 */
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
    <div
      className={
        showingBack ? `card-sides ${card.flip ? 'turned-around' : 'flipped'}` : 'card-sides'
      }
    >
      {/* crossOrigin lets the saved copy of the picture be used */}
      <img
        className="card-side"
        src={front}
        alt={name}
        loading={lazy ? 'lazy' : undefined}
        // Turned into pixels in the background, so scrolling never waits for it
        decoding="async"
        crossOrigin="anonymous"
        aria-hidden={showingBack && !card.flip}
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

/** Nothing for a card that has nothing to turn to (see turnsOver) */
export function FlipButton({
  card,
  showingBack,
  onFlip,
}: {
  card: Card;
  showingBack: boolean;
  onFlip: () => void;
}) {
  if (!turnsOver(card)) return null;
  const side = showingBack ? 'front' : 'back';
  return (
    <button
      className="card-button flip"
      aria-label={card.flip ? 'Turn around to read the other half' : `Flip to see the ${side}`}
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
