// Turning the phone sideways opens the large view of a card printed
// sideways in a lesson: the answer card (CardPicture.tsx) and a
// question's covered card (CoveredCard.tsx). Turning it back upright
// closes the view. The card's easing into the view and back out is in
// EaseNewSize.tsx.

import { lazy, type RefObject, Suspense, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';

import type { Card } from '../lib/cards';
import { useLandscape, useLandscapeAllowed } from '../lib/landscape';
import type { useLargeView } from '../lib/largeView';
import { prefersLessMotion } from '../lib/motion';
import LargeView from './LargeView';
import type { NameCover } from './NameCovers';

// The large view's card, with the zoom library: loaded the first time a
// large view opens, so the rest of the app starts without it. Once
// loaded, it is also kept here and used directly: lazy shows its
// fallback for a moment the first time it draws, even when the code is
// already there, and a view opened as the phone turns (useOpenOnTurn)
// must show the card with the turn.
let loadedLargeCard: typeof import('./LargeCard').default | null = null;
function loadLargeCard() {
  return import('./LargeCard').then((module) => {
    loadedLargeCard = module.default;
    return module;
  });
}
const LazyLargeCard = lazy(loadLargeCard);

/**
 * Where a card was on the screen just before the phone turned: its
 * middle, and its own width, without any quarter turn. In the page's
 * coordinates as they are on the screen; the screen's top left corner
 * stays put as the phone turns.
 */
export interface TurnedFrom {
  x: number;
  y: number;
  width: number;
}

/**
 * A view that turning the phone opened, which turning it back upright
 * closes: the card eases back into its place on the page underneath,
 * then the view closes
 */
export interface TurnBack {
  /**
   * The card begins to ease into the view after the turn that opened it:
   * the page dims with it (see .arrived in LargeView.css)
   */
  onArrived: () => void;
  /** Where the card on the page is now, upright, to ease into */
  place: () => TurnedFrom | null;
  /** The easing back starts: the card on the page hides */
  onStart: () => void;
  /** The card is back in its place: the page shows, and the view closes */
  onDone: () => void;
}

/**
 * While `enabled`, the large view follows the phone: turned sideways, it
 * opens, showing a side printed sideways the right way up; turned back
 * upright, it closes again - unless a tap had opened it before the turn,
 * and then it stays open. The card eases from its place on the page
 * (`picture`) into the view, as a card in the large view does when the
 * phone turns, and back into its place there before the view closes (see
 * EaseNewSize.tsx). Sideways, the view can't be closed by hand (see
 * uprightToClose in LargeView.tsx): the screen around the card is built
 * for an upright phone, and the page may turn sideways only for the
 * view. Only on touch screens: a computer's window is often wider than
 * tall anyway.
 *
 * Turned back upright, the view stays dark while its card eases back,
 * and only once the card is in its place, after the phone's own turn,
 * does the page fade in around it, before the view closes. As an iPhone
 * turns, it fills the edges of its turning frame with the page's
 * background color a moment late: fading while the phone turned, the
 * edges were darker than the page.
 *
 * Gives where the card was when the turn opened the view, if it did, and
 * how turning back closes the view; how far the card is on its way back;
 * whether it has begun to ease into the view, which dims the page; how to
 * open the view by tapping, which forgets the turn; and whether the view
 * follows the phone.
 */
export function useOpenOnTurn(
  enabled: boolean,
  picture: RefObject<HTMLDivElement | null>,
  { isOpen, open, closeAtOnce }: { isOpen: boolean; open: () => void; closeAtOnce: () => void },
): {
  turnedFrom: TurnedFrom | undefined;
  turnBack: TurnBack | undefined;
  goingBack: GoingBack;
  arrived: boolean;
  openByTap: () => void;
  followsPhone: boolean;
} {
  const [turnedFrom, setTurnedFrom] = useState<TurnedFrom | undefined>(undefined);
  const [goingBack, setGoingBack] = useState<GoingBack>(false);
  // Whether the card has begun to ease into the view the turn opened,
  // which dims the page with it (see .arrived in LargeView.css)
  const [arrived, setArrived] = useState(false);
  // The same every time: the large view keeps the one it opened with
  const turnBack = useMemo<TurnBack>(
    () => ({
      place: () => placeOf(picture.current),
      // Before the frame is drawn, so the card on the page hides as its
      // copy starts out from the view
      onStart: () => flushSync(() => setGoingBack('easing')),
      onDone: () => setGoingBack('landed'),
      onArrived: () => setArrived(true),
    }),
    [picture],
  );
  // Back in its place: the page fades in around the card (.leaving in
  // LargeView.css), then the view closes
  useEffect(() => {
    if (goingBack !== 'landed' || !isOpen) return;
    const fading = prefersLessMotion() ? 0 : FADE_IN_TIME;
    // At once: the page has already brightened
    const timer = setTimeout(closeAtOnce, fading);
    return () => clearTimeout(timer);
  }, [goingBack, isOpen, closeAtOnce]);
  const active = enabled && matchMedia('(pointer: coarse)').matches;
  const landscape = useLandscape();
  useLandscapeAllowed(active && (!landscape || isOpen));

  useEffect(() => {
    if (!active || isOpen) return;
    // The large view's code, loaded ahead, so the view opens with the turn
    void loadLargeCard();
    // Sideways by the page's own layout. Not by the window's size: as an
    // iPhone turns, the page is laid out sideways a frame before the
    // window's size follows, and the card, measured in that frame as if
    // upright, was in its sideways place.
    const root = document.documentElement;
    const sideways = () => root.clientWidth > root.clientHeight;
    // The card's place is measured while upright: once the phone has
    // turned, the page is laid out anew
    const measure = () => (sideways() ? null : placeOf(picture.current));
    let place = measure();
    // Watching the page's own box hears a turn before the new layout's
    // first frame is drawn, so the view opens in that frame (see
    // usePageSize in LargeView.tsx). On an iPhone, the window's resize
    // event can come frames later, after the turn has begun.
    const observer = new ResizeObserver(() => {
      if (!sideways()) {
        place = measure();
        return;
      }
      if (place === null) return;
      const from = place;
      flushSync(() => {
        setTurnedFrom(from);
        setGoingBack(false);
        setArrived(false);
        open();
      });
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [active, isOpen, open, picture]);

  const openByTap = () => {
    setTurnedFrom(undefined);
    setGoingBack(false);
    open();
  };
  return {
    turnedFrom,
    // Only a view the turn opened closes by turning back
    turnBack: turnedFrom === undefined ? undefined : turnBack,
    goingBack,
    arrived,
    openByTap,
    followsPhone: active,
  };
}

/**
 * A view's card on its way back into the page, as the phone turns
 * upright (see useOpenOnTurn): not, easing back, or there
 */
type GoingBack = false | 'easing' | 'landed';

/** How long the page takes to fade in around it; keep in step with .leaving in LargeView.css */
const FADE_IN_TIME = 300;

/** Where a card's picture is on the screen, see TurnedFrom */
function placeOf(element: HTMLElement | null): TurnedFrom | null {
  if (element === null) return null;
  const box = element.getBoundingClientRect();
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    // Its own width, not changed by the pulse or shake after an answer
    width: element.offsetWidth,
  };
}

type LargeViewState = ReturnType<typeof useLargeView>;
type Turn = ReturnType<typeof useOpenOnTurn>;

/**
 * While the large view's card eases back into the card's place on the
 * page, the view's copy of it stands in for it (see TurnBack): the card
 * there stays hidden
 */
export function standsIn(turn: Turn, large: LargeViewState): boolean {
  return turn.goingBack !== false && large.isOpen;
}

/**
 * The large view of a card on the page that a turn of the phone may open
 * (see useOpenOnTurn), while it is open. `cover` hides the card's name in
 * it, for a question (see NameCovers).
 */
export function TurningLargeView({
  card,
  showingBack,
  onFlip,
  large,
  turn,
  cover,
}: {
  card: Card;
  showingBack: boolean;
  onFlip: () => void;
  large: LargeViewState;
  turn: Turn;
  cover?: NameCover;
}) {
  const LargeCard = loadedLargeCard ?? LazyLargeCard;
  if (!large.isOpen) return null;
  return (
    <LargeView
      onClose={large.close}
      closing={large.closing}
      uprightToClose={turn.followsPhone}
      // For the page's and the view's rules (see Lesson.css and LargeView.css)
      className={[
        turn.turnedFrom && 'opened-by-turn dims-late',
        turn.arrived && turn.goingBack !== 'landed' && 'arrived',
        turn.goingBack === 'landed' && 'leaving',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Suspense fallback={<div className="card-placeholder" />}>
        <LargeCard
          card={card}
          showingBack={showingBack}
          onFlip={onFlip}
          turnedFrom={turn.turnedFrom}
          turnBack={turn.turnBack}
          cover={cover}
        />
      </Suspense>
    </LargeView>
  );
}
