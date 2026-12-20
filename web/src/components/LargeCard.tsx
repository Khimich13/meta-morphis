// The card in a large view, which zooms with the react-zoom-pan-pinch
// library. Its own file so that it and the library load only when a large
// view first opens (see OpenOnTurn.tsx and CardList.tsx), not with the
// rest of the app.

import { type ReactNode, type TouchEvent, useContext, useEffect, useRef, useState } from 'react';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';

import { type Card, hasMeldBack, meldNote, readingTurn, visibleName } from '../lib/cards';
import { useLargePictures } from '../lib/largePictures';
import { buttonCorner, CardSides, FlipButton, pictureClass, SayOnCard } from './CardPicture';
import EaseNewSize from './EaseNewSize';
import { ZoomedContext } from './LargeView';
import NameCovers, { type NameCover } from './NameCovers';
import type { TurnBack, TurnedFrom } from './OpenOnTurn';

/**
 * A card in the large view, with its flip and speaker buttons. It zooms
 * over the whole screen, see Zoomable. With `cover`, a question's card:
 * its name hidden, and no buttons, which would name it.
 */
export default function LargeCard({
  card,
  showingBack,
  onFlip,
  turnedFrom,
  turnBack,
  cover,
}: {
  card: Card;
  showingBack: boolean;
  onFlip: () => void;
  /** Opened by turning the phone: where the card was before the turn */
  turnedFrom?: TurnedFrom;
  /** Opened by turning the phone: turning it back closes the view */
  turnBack?: TurnBack;
  cover?: NameCover;
}) {
  // Zoomed in: the large view pauses moving to other cards, and hides
  // its buttons and the page behind
  const reportZoomed = useContext(ZoomedContext);
  // Printed sideways, or an aftermath card's second half: turned the right
  // way up in landscape, where it can fill the screen's width (see
  // LargeView.css)
  const turn = readingTurn(card, showingBack);
  // What a meld card comes from or makes, which its picture doesn't show.
  // Not on a question's card: the names would point to the answer.
  const meld = cover === undefined ? meldNote(card, showingBack) : null;
  return (
    <>
      <Zoomable
        card={card}
        areaClass="zoom-area"
        contentClass={[
          'zoom-content',
          turn !== null && 'horizontal',
          turn === 'counterclockwise' && 'counterclockwise',
          // Leaves room for the meld note below the card (see LargeView.css)
          meld !== null && 'with-note',
          // Room for the turn hint under the note too, which a meld card's
          // back shows: on its front as well, so the card keeps its size
          // as it turns over
          meld !== null && hasMeldBack(card) && 'with-hint',
        ]
          .filter(Boolean)
          .join(' ')}
        onZoomedChange={reportZoomed}
        turnedFrom={turnedFrom}
        turnBack={turnBack}
      >
        {(pictures) => (
          <div className={pictureClass(card)} style={buttonCorner(card, showingBack)}>
            <CardSides
              card={card}
              showingBack={showingBack}
              lazy={false}
              pictures={pictures}
              nameHidden={cover !== undefined}
            />
            {cover ? (
              <NameCovers cover={cover} />
            ) : (
              <>
                {/* The name of the side showing, not both of a double-faced or
                    flip card */}
                <SayOnCard name={visibleName(card, showingBack)} />
                <FlipButton card={card} showingBack={showingBack} onFlip={onFlip} />
              </>
            )}
          </div>
        )}
      </Zoomable>
      {/* Only on an upright phone, see LargeView.css */}
      {turn !== null && (
        <p className="turn-hint">
          {/* Counterclockwise: an aftermath card's second half, or a meld
              card's back (see readingTurn) */}
          ↻ Turn your phone to read{' '}
          {turn === 'clockwise' ? 'this card' : showingBack ? 'its back' : 'its second half'}
        </p>
      )}
      {meld !== null && (
        // Turned in landscape, as a meld card's back is: beside a wider card
        // (see LargeView.css)
        <p className={turn === null ? 'meld-note' : 'meld-note turned'}>{meld}</p>
      )}
    </>
  );
}

/**
 * A card that zooms, with the react-zoom-pan-pinch library: a double tap
 * goes to 2x and back, a pinch up to 4x, and one finger moves around the
 * zoomed card. At normal size, one finger is left to the page (the large
 * view's row swipes with it). Only `areaClass`'s box shows the zoomed
 * card. `children` draws the card, given its sharper pictures once they
 * have loaded (see lib/largePictures.ts).
 */
function Zoomable({
  card,
  areaClass,
  contentClass,
  onZoomedChange,
  turnedFrom,
  turnBack,
  children,
}: {
  card: Card;
  areaClass: string;
  contentClass: string;
  /** Hears when the card is zoomed in, and back out */
  onZoomedChange: (zoomed: boolean) => void;
  turnedFrom?: TurnedFrom;
  turnBack?: TurnBack;
  children: (pictures: string[] | undefined) => ReactNode;
}) {
  const [zoomedIn, setZoomedIn] = useState(false);
  useEffect(() => {
    onZoomedChange(zoomedIn);
    // Leaving the card ends its zoom
    return () => {
      if (zoomedIn) onZoomedChange(false);
    };
  }, [zoomedIn, onZoomedChange]);
  const large = useLargePictures(card.large_images, zoomedIn);
  // The card's scale when it last set the view's fade
  const lastScale = useRef(1);
  // When and where the last tap while zoomed in ended
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  // Just shown: the end of the double tap or click that opened the large
  // view would otherwise count as one on the card, and zoom in
  const [justShown, setJustShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setJustShown(false), 500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <TransformWrapper
      minScale={1}
      maxScale={4}
      centerOnInit
      // A double tap zooms in to 2x where it is. Zooming back out is done
      // below: the library's own double tap doesn't zoom out on a touch
      // screen.
      doubleClick={{ disabled: zoomedIn || justShown, mode: 'zoomIn', step: 1 }}
      // Back in the middle after zooming out
      centerZoomedOut
      // When the phone turns, the card moves to its new place at once,
      // with the rest of the screen. The library would otherwise glide it
      // there from its old place, showing it off to the side during the
      // turn. Zoomed in, it keeps its own easing (a card dragged past its
      // edge eases back).
      autoAlignment={zoomedIn ? undefined : { animationTime: 0 }}
      panning={{ disabled: !zoomedIn }}
      // The mouse wheel and touchpad keep scrolling and moving between cards
      wheel={{ disabled: true }}
      onTransform={(ref, { scale }) => {
        setZoomedIn(scale > 1.05);
        // The page behind darkens and the buttons fade as the card grows,
        // fully by 2x (see --zoom-fade in LargeView.css). Only when this
        // card's scale changes: the cards beside it, at normal size, are
        // also placed again when the phone turns, and would undo the fade.
        if (scale === lastScale.current) return;
        lastScale.current = scale;
        const fade = Math.min(Math.max(scale - 1, 0), 1);
        ref.instance.wrapperComponent
          ?.closest('dialog')
          ?.style.setProperty('--zoom-fade', String(fade));
      }}
    >
      {({ resetTransform }) => (
        <>
          <EaseNewSize turnedFrom={turnedFrom} turnBack={turnBack} />
          <TransformComponent
            wrapperClass={zoomedIn ? `${areaClass} zoomed` : areaClass}
            contentClass={contentClass}
            wrapperProps={{
              // While zoomed in, a double tap or double click goes back to
              // normal size
              onTouchEnd: (event) => {
                if (!zoomedIn || !isDoubleTap(event, lastTap)) return;
                // Phones follow a tap with a pretend mouse press for older
                // websites, and the library stops any animation on a mouse
                // press: without this, the zoom-out stops at once
                event.preventDefault();
                // Its promise only says when the animation ends: nothing
                // waits for that
                void resetTransform(250);
              },
              onDoubleClick: () => {
                if (zoomedIn) void resetTransform(250);
              },
            }}
          >
            {children(large ?? undefined)}
          </TransformComponent>
        </>
      )}
    </TransformWrapper>
  );
}

/** How soon a second tap must follow the first to make a double tap, in ms */
const DOUBLE_TAP_TIME = 300;

/**
 * True when this tap ends close in time (300ms) and place (40px) to the
 * one before. Taps with more than one finger don't count.
 */
function isDoubleTap(
  event: TouchEvent,
  lastTap: { current: { time: number; x: number; y: number } | null },
): boolean {
  if (event.touches.length > 0 || event.changedTouches.length !== 1) return false;
  const { clientX: x, clientY: y } = event.changedTouches[0];
  const before = lastTap.current;
  const isDouble =
    before !== null &&
    event.timeStamp - before.time < DOUBLE_TAP_TIME &&
    Math.hypot(x - before.x, y - before.y) < 40;
  lastTap.current = isDouble ? null : { time: event.timeStamp, x, y };
  return isDouble;
}
