import {
  type CSSProperties,
  lazy,
  memo,
  type ReactNode,
  type RefObject,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { PlainCardPicture } from '../components/CardPicture';
import ChangeNotSaved from '../components/ChangeNotSaved';
import LargeView from '../components/LargeView';
import ListMenu from '../components/ListMenu';
import NameField from '../components/NameField';
import SortMenu, { type SortChoice } from '../components/SortMenu';
import StandingLabel from '../components/StandingLabel';
import { type Card, shortDay } from '../lib/cards';
import {
  type CustomList,
  type JustAdded,
  nameTaken,
  newNameFrom,
  removeCards,
} from '../lib/customLists';
import { isLandscape, useLandscape, useLandscapeAllowed } from '../lib/landscape';
import { useLargeView } from '../lib/largeView';
import { prefersLessMotion } from '../lib/motion';
import { useSlideWhenLong } from '../lib/oneLine';
import { useColumnLimits, usePinchColumns } from '../lib/pinch';
import type { Progress } from '../lib/progress';
import { SORT_NAMES } from '../lib/sortCards';
import { loadColumns, saveColumns } from '../lib/storage';
import { type Direction, step } from '../lib/swipe';
import { topCard } from '../lib/topCard';
import './CardList.css';

// The large view's card, with the zoom library: loaded the first time the
// large view opens, so the list starts without it
const LargeCard = lazy(() => import('../components/LargeCard'));

/** One of the player's lists, for the card list to change */
export interface OwnList {
  list: CustomList;
  /** What was just added to it; null when nothing was */
  added: JustAdded | null;
  /** All of the player's lists, whose names it can't take */
  lists: readonly CustomList[];
  /** Saves the list, changed; false when the device couldn't */
  onSave: (list: CustomList) => Promise<boolean>;
  /** Opens the form that adds cards to it */
  onAdd: () => void;
  onDelete: () => void;
}

interface CardListProps {
  /** What the list is: "Pauper's 50 most played cards", or the name of the player's own list */
  title: string;
  /** The day of the newest decks a format's list was counted from, if known */
  decksTo: string | null;
  /** The list's first cards, in the order shown: as many as have joined the list so far */
  cards: readonly Card[];
  /** How many cards the whole list has */
  total: number;
  /** Asks for more of the list's cards, as its end comes near */
  onMore: () => void;
  /** The order the cards are shown in, and the others it can be; null: no way to sort them */
  sort: SortChoice | null;
  /** The player's list whose cards these are, to change it here; null for cards that are no list of theirs */
  own?: OwnList | null;
  progress: Progress;
  onBack: () => void;
}

/**
 * How many cards either side of the one in view hold their picture in the
 * large view. A row holding all its cards' full-size pictures ran short
 * of graphics memory while scrolling fast on a phone, and the browser
 * dropped and redrew the cards, which showed as flicker. While skimming
 * fast, the slots further away show a card shape until the cards come near.
 */
const NEARBY = 2;

/** How soon after a tap calls off renaming its click comes, at most, in ms */
const CLICK_TIME = 500;

export default function CardList({
  title,
  decksTo,
  cards,
  total,
  onMore,
  sort,
  own = null,
  progress,
  onBack,
}: CardListProps) {
  // Under the title, how recent the list is, as on the start screen, and
  // the order it is in: "Decks to Dec 14 · A to Z"
  const day = shortDay(decksTo);
  // In its place, what was just added, with Undo, until something else is
  // done to the list
  const [added, setAdded] = useState(own?.added ?? null);
  const under = [day === null ? null : `Decks to ${day}`, sort && SORT_NAMES[sort.chosen]]
    .filter((part) => part !== null)
    .join(' · ');

  // The double-faced cards showing their back, by oracle_id. Kept here so
  // the large view shows the same side as the small picture.
  const [backs, setBacks] = useState<Set<string>>(new Set());
  // The same function every time, like open below, so the grid is drawn
  // again only when its cards change
  const flip = useCallback((card: Card) => {
    setBacks((before) => {
      const after = new Set(before);
      if (after.has(card.oracle_id)) after.delete(card.oracle_id);
      else after.add(card.oracle_id);
      return after;
    });
  }, []);

  // The list sorted another way starts again from its top
  const sortFromTop: SortChoice | null = sort && {
    ...sort,
    onChoose: (chosen) => {
      window.scrollTo(0, 0);
      setAdded(null);
      sort.onChoose(chosen);
    },
  };

  // The name of the player's list as typed while renaming it; null the
  // rest of the time
  const [renaming, setRenaming] = useState<string | null>(null);
  // When a tap outside the name's field last called renaming off. Nearly
  // all the screen is cards, so it is mostly on one, and would open it.
  const calledOff = useRef(-Infinity);
  // While choosing cards to take out of the player's list, those chosen,
  // by oracle_id; null the rest of the time
  const [chosenCards, setChosenCards] = useState<ReadonlySet<string> | null>(null);
  const toggleCard = useCallback((card: Card) => {
    setChosenCards((before) => {
      const after = new Set(before);
      if (!after.delete(card.oracle_id)) after.add(card.oracle_id);
      return after;
    });
  }, []);
  // A rename or cards taken out that the device couldn't save
  const [changeFailed, setChangeFailed] = useState(false);

  /** Saves the player's list, changed */
  function change(changed: CustomList) {
    setAdded(null);
    void own?.onSave(changed).then((saved) => setChangeFailed(!saved));
  }

  /**
   * The list as it was before cards were just added. One that adding them
   * made goes away again.
   */
  function undoAdd({ before }: JustAdded) {
    if (own === null) return;
    if (before === null) own.onDelete();
    else change({ ...own.list, ids: before });
  }

  /** Ends renaming; a blank name, or one another list has, leaves the list's as it was */
  function rename(typed: string) {
    setRenaming(null);
    if (own === null) return;
    const given = newNameFrom(typed, own.lists, own.list.id);
    if (given !== null && given !== own.list.name) change({ ...own.list, name: given });
  }

  // One large view for the whole list: a sideways row of every card,
  // which the browser scrolls with the finger and settles on one card
  const large = useLargeView();
  const [index, setIndex] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  // Whether the row has begun to grow in, which then dims the page
  // with it (see .dims-late in LargeView.css). With no motion, it shows
  // at once.
  const [arrived, setArrived] = useState(false);
  const openLarge = large.open;
  const open = useCallback(
    (position: number) => {
      if (performance.now() - calledOff.current < CLICK_TIME) return;
      setIndex(position);
      setArrived(prefersLessMotion());
      openLarge();
    },
    [openLarge],
  );

  // The list can turn sideways with the phone, keeping the card at the
  // top of the screen in view
  useLandscapeAllowed();
  const landscape = useLandscape();
  const grid = useRef<HTMLUListElement>(null);
  useKeepPlaceOnResize(grid, large.isOpen);
  const bar = useRef<HTMLElement>(null);
  useBarHeight(bar);
  // The name on one line, so the bar hides no more of the cards for a
  // long one: sliding along the bar and back
  const heading = useRef<HTMLHeadingElement>(null);
  useSlideWhenLong(heading, title, { shown: renaming === null && chosenCards === null });

  // Cards per row, chosen by pinching, for upright and for sideways; null:
  // as many as fit
  const [chosen, setChosen] = useState(() => ({
    upright: loadColumns(false),
    sideways: loadColumns(true),
  }));
  // Never fewer than show a whole card on the screen, nor more than are
  // worth having for this many cards: a choice made on another screen,
  // or for a longer list, may be past them. It stays saved for the next.
  const { fewest, most } = useColumnLimits(grid, cards.length);
  const choice = landscape ? chosen.sideways : chosen.upright;
  const columns = choice === null ? null : Math.min(Math.max(choice, fewest), most);
  const chooseColumns = useCallback((count: number) => {
    const sideways = isLandscape();
    setChosen((before) =>
      sideways ? { ...before, sideways: count } : { ...before, upright: count },
    );
    void saveColumns(count, sideways);
  }, []);
  // Spreading the fingers opens no card while a tap doesn't either
  usePinchColumns(grid, columns, chooseColumns, (position) => {
    if (chosenCards === null) open(position);
  });

  const shown = large.isOpen && !large.closing;
  useScrollHeld(grid, shown, index);

  // More of a long list's cards join the grid as its end comes within a
  // screen of view, and the large view's row as it nears its last card
  const more = cards.length < total;
  const end = useRef<HTMLDivElement>(null);
  useShowMoreNearEnd(end, more && !large.isOpen, cards.length, onMore);
  useEffect(() => {
    if (large.isOpen && more && index >= cards.length - 1 - NEARBY) onMore();
  }, [large.isOpen, more, index, cards.length, onMore]);

  // Closing the large view: the list shows the card last looked at
  // there, which may be far from the one opened. As it starts to close,
  // so the list is in place as the view fades out. A page held at the top
  // shows it as it is let go (see useScrollHeld).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !shown && grid.current !== null && !scrollHeld()) {
      showInList(grid.current, index);
    }
    wasOpen.current = shown;
  }, [shown, index]);

  // The arrow keys and the buttons for a mouse: scroll to the neighbor
  function move(direction: Direction) {
    const element = row.current;
    const target = step(index, direction, cards.length);
    if (element === null || target === index) return;
    element.scrollTo({
      left: target * element.clientWidth,
      behavior: prefersLessMotion() ? 'auto' : 'smooth',
    });
  }

  return (
    <main className="card-list">
      <header className="card-list-bar" ref={bar}>
        {own !== null && chosenCards !== null ? (
          <RemoveBar
            count={chosenCards.size}
            onCancel={() => setChosenCards(null)}
            onRemove={() => {
              setChosenCards(null);
              change(removeCards(own.list, chosenCards));
            }}
          />
        ) : (
          <>
            <button className="back" onClick={onBack} aria-label="Back">
              ←
            </button>
            {own !== null && renaming !== null ? (
              <NameField
                value={renaming}
                taken={nameTaken(own.lists, renaming, own.list.id)}
                onChange={setRenaming}
                onDone={rename}
                onCancel={() => {
                  calledOff.current = performance.now();
                  setRenaming(null);
                }}
              />
            ) : (
              <>
                <div>
                  <h1 ref={heading}>
                    {/* What slides when the name is too long (see useSlideWhenLong) */}
                    <span>{title}</span>
                  </h1>
                  {own !== null && added !== null ? (
                    <p className="added" role="status">
                      {added.what}
                      {/* Not when every card was there already */}
                      {added.before?.length !== own.list.ids.length && (
                        <>
                          {' · '}
                          <button onClick={() => undoAdd(added)}>Undo</button>
                        </>
                      )}
                    </p>
                  ) : (
                    under !== '' && <p>{under}</p>
                  )}
                </div>
                {own !== null ? (
                  <ListMenu
                    name={own.list.name}
                    sort={total > 0 ? sortFromTop : null}
                    onAdd={own.onAdd}
                    onRemove={total > 0 ? () => setChosenCards(new Set()) : null}
                    onRename={() => setRenaming(own.list.name)}
                    onDelete={own.onDelete}
                  />
                ) : (
                  sortFromTop !== null && <SortMenu {...sortFromTop} />
                )}
              </>
            )}
          </>
        )}
        {/* In the bar, to be seen however far the list is scrolled */}
        {changeFailed && <ChangeNotSaved />}
      </header>
      {/* The grid stays, empty, as what watches it starts with the screen */}
      {own !== null && total === 0 && (
        <div className="card-list-empty">
          <p>No cards in this list.</p>
          <button className="primary" onClick={own.onAdd}>
            Add cards
          </button>
        </div>
      )}
      <CardGrid
        gridRef={grid}
        cards={cards}
        progress={progress}
        backs={backs}
        columns={columns}
        onFlip={flip}
        onEnlarge={open}
        chosen={chosenCards}
        onToggle={toggleCard}
      />
      {more && <div className="card-list-end" ref={end} />}
      {large.isOpen && (
        <LargeView
          onClose={large.close}
          closing={large.closing}
          onMove={move}
          className={arrived ? 'dims-late arrived' : 'dims-late'}
          hasPrevious={index > 0}
          hasNext={index < cards.length - 1}
        >
          <p className="position" aria-live="polite">
            {index + 1} / {total}
          </p>
          <CardRow
            rowRef={row}
            startAt={index}
            onSettle={setIndex}
            onGrowStart={() => setArrived(true)}
            count={cards.length}
          >
            {cards.map((card, position) => (
              <div className="card-slide" key={card.oracle_id}>
                {/* Only the cards near the one in view hold a picture; the
                    others show a card shape of the same size */}
                {Math.abs(position - index) <= NEARBY ? (
                  <Suspense fallback={<div className="card-placeholder" />}>
                    <LargeCard
                      card={card}
                      showingBack={backs.has(card.oracle_id)}
                      onFlip={() => flip(card)}
                    />
                  </Suspense>
                ) : (
                  <div className="card-placeholder" />
                )}
              </div>
            ))}
          </CardRow>
        </LargeView>
      )}
    </main>
  );
}

/** The bar while choosing cards to take out of the list, in the place of its name and buttons */
function RemoveBar({
  count,
  onCancel,
  onRemove,
}: {
  /** How many are chosen */
  count: number;
  onCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <button className="cancel" onClick={onCancel}>
        Cancel
      </button>
      <div>
        <h1>Remove cards</h1>
        <p aria-live="polite">
          {count === 0 ? 'Tap to choose' : `${count.toLocaleString()} chosen`}
        </p>
      </div>
      <button className="danger" disabled={count === 0} onClick={onRemove}>
        Remove
      </button>
    </>
  );
}

/**
 * The list's grid of small cards. memo skips drawing it again when its
 * props are the same as last time: swiping in the large view changes only
 * which card is shown there, and would otherwise draw every card here too.
 */
const CardGrid = memo(function CardGrid({
  gridRef,
  cards,
  progress,
  backs,
  columns,
  onFlip,
  onEnlarge,
  chosen,
  onToggle,
}: {
  gridRef: RefObject<HTMLUListElement | null>;
  cards: readonly Card[];
  progress: Progress;
  backs: Set<string>;
  /** Cards per row; null: as many as fit */
  columns: number | null;
  onFlip: (card: Card) => void;
  onEnlarge: (position: number) => void;
  /** Those chosen, by oracle_id, while a tap chooses cards; null while it enlarges them */
  chosen: ReadonlySet<string> | null;
  onToggle: (card: Card) => void;
}) {
  return (
    <ul
      ref={gridRef}
      className={columns === null ? 'card-grid' : 'card-grid chosen'}
      style={columns === null ? undefined : ({ '--columns': columns } as CSSProperties)}
    >
      {cards.map((card, position) => (
        <li key={card.oracle_id}>
          {/* How the card is doing, above it */}
          <div className="card-progress">
            <StandingLabel record={progress.cards[card.oracle_id]} />
          </div>
          <PlainCardPicture
            card={card}
            lazy
            showingBack={backs.has(card.oracle_id)}
            onFlip={() => onFlip(card)}
            onEnlarge={() => onEnlarge(position)}
            choosing={
              chosen === null
                ? null
                : { chosen: chosen.has(card.oracle_id), onToggle: () => onToggle(card) }
            }
          />
        </li>
      ))}
    </ul>
  );
});

/**
 * Calls onMore when the end of the grid comes within a screen's height
 * below the screen. Watched again each time cards join, so a page that
 * still doesn't reach that far, as with many small cards to a row, asks
 * for another at once.
 */
function useShowMoreNearEnd(
  end: RefObject<HTMLElement | null>,
  watching: boolean,
  count: number,
  onMore: () => void,
) {
  useEffect(() => {
    const element = end.current;
    if (!watching || element === null) return;
    // It reports at once whether the end is near, then each time that changes
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onMore();
      },
      { rootMargin: '0px 0px 100% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [end, watching, count, onMore]);
}

/**
 * The class on the page's root while useScrollHeld holds it at the top:
 * the list moved up by as much as the page was scrolled (--held-scroll)
 */
const SCROLL_HELD = 'scroll-held';
/** And once the page has settled at the top: the app's box cut to the screen's height */
const SCROLL_CUT = 'scroll-cut';

function scrollHeld(): boolean {
  return document.documentElement.classList.contains(SCROLL_HELD);
}

/**
 * How long the page is given to settle between its scroll to the top and
 * its box being cut, and between the cut undone and its scroll back, in ms
 */
const SETTLE_TIME = 500;

/**
 * Where to scroll the page, let go, to show the card at `position` in the
 * grid, as scrollIntoView with block: 'nearest' would: the list as it
 * shows now, scrolled to `list`, or moved as little as shows the card
 * whole, below the bar.
 */
function placeToShow(grid: HTMLElement, position: number, list: number): number {
  const item = grid.children[position];
  const main = grid.closest('main');
  if (!(item instanceof HTMLElement) || main === null) return list;
  const box = item.getBoundingClientRect();
  const height = document.documentElement.clientHeight;
  // The card's place on the page, which shows from `list` on the screen
  const top = box.top + list - (parseFloat(getComputedStyle(item).scrollMarginTop) || 0);
  const bottom = box.bottom + list;
  let to = list;
  if (top < list) to = top;
  else if (bottom > list + height) to = bottom - height;
  // No further than the page reaches, let go, and never above its top. The
  // top is checked last: a page shorter than the screen reaches less than
  // 0, which moved the list down by as much until the page was let go.
  return Math.round(Math.max(Math.min(to, main.offsetTop + main.offsetHeight - height), 0));
}

/** The page held at the top, or being let go (see useScrollHeld) */
interface Held {
  /** Where the list shows as scrolled to, moved by as much */
  list: number;
  /** The next step's timer */
  timer: number;
  /** Stops listening for a finger that finishes letting go */
  stop: () => void;
}

/**
 * Holds the page at the top while the large view is open, so that a turn
 * of the phone doesn't move the view's card, and lets it go as the view
 * closes, showing the card last looked at there (`position`).
 *
 * As an iPhone turns, it scrolls the page: by the status bar's height,
 * and in a long list by far more, likely as the cards' rows change. The
 * turning card's copy is in the page (see EaseNewSize.tsx), so it moved
 * with that scroll for a frame before it was put back. Put on the screen
 * instead, out of the page, it was cut off at the new screen's edge as the
 * phone turned. A page at the top with nothing to scroll isn't scrolled;
 * one at the top with more below still was.
 *
 * Held in two steps (see .scroll-held and .scroll-cut in CardList.css):
 * scrolled to the top as the view opens, with the list moved up by as much
 * so it stays put; then, once the page has settled there, the app's box
 * cut to the screen's height, so the page has nothing more to scroll. Let
 * go the other way round: the cut undone as the view starts closing, the
 * list moved to show the card last looked at, and the page scrolled back
 * once settled, after the view has faded out; a finger on the screen
 * meanwhile finishes it at once, so the page can be scrolled.
 *
 * Cut while the page was still scrolled down, the browser put it at the
 * top itself, and from about 600px down, the view's close button, then
 * its card too, blinked for a frame. Cut two frames after the page's own
 * scroll to the top, the list behind the view flickered instead; half a
 * second after, nothing did (iPhone, iOS 18 and 27, December 2026; each
 * step tried alone with a test panel). A phone turned in that half second
 * still moves the card.
 */
function useScrollHeld(grid: RefObject<HTMLElement | null>, holding: boolean, position: number) {
  const shownAt = useRef(position);
  useEffect(() => {
    shownAt.current = position;
  }, [position]);
  const held = useRef<Held | null>(null);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!holding || element === null) return;
    const root = document.documentElement;
    let state = held.current;
    if (state === null) {
      const list = window.scrollY;
      root.style.setProperty('--held-scroll', `${list}px`);
      root.classList.add(SCROLL_HELD);
      window.scrollTo(0, 0);
      state = { list, timer: 0, stop: () => {} };
      held.current = state;
    } else {
      // Opened again while being let go: still at the top, the list moved
      clearTimeout(state.timer);
      state.stop();
    }
    state.timer = window.setTimeout(() => root.classList.add(SCROLL_CUT), SETTLE_TIME);
    return () => {
      const current = held.current;
      if (current === null) return;
      clearTimeout(current.timer);
      root.classList.remove(SCROLL_CUT);
      current.list = placeToShow(element, shownAt.current, current.list);
      root.style.setProperty('--held-scroll', `${current.list}px`);
      const finish = () => {
        clearTimeout(current.timer);
        current.stop();
        held.current = null;
        root.classList.remove(SCROLL_HELD);
        root.style.removeProperty('--held-scroll');
        window.scrollTo(0, current.list);
      };
      current.timer = window.setTimeout(finish, SETTLE_TIME);
      addEventListener('touchstart', finish, { passive: true });
      addEventListener('wheel', finish, { passive: true });
      current.stop = () => {
        removeEventListener('touchstart', finish);
        removeEventListener('wheel', finish);
      };
    };
  }, [grid, holding]);
  // Leaving the list: nothing held over to the next screen
  useEffect(
    () => () => {
      const current = held.current;
      if (current === null) return;
      clearTimeout(current.timer);
      current.stop();
      held.current = null;
      const root = document.documentElement;
      root.classList.remove(SCROLL_HELD, SCROLL_CUT);
      root.style.removeProperty('--held-scroll');
    },
    [],
  );
}

/** How long after a change of size the browser may still be laying the page out, in ms */
const RESIZE_LAYOUT_TIME = 500;

/**
 * Keeps the card at the top of the screen in view when the phone turns,
 * or the window changes size. The list's new width rearranges the rows,
 * and the same scroll position would show other cards. While the browser
 * lays the page out, in steps, the card is brought back after each step.
 *
 * Not while the large view is open: closing it brings its last card into
 * view anyway. And as the phone turns, the large view's card moves as a
 * copy in the page (see EaseNewSize.tsx), which a long scroll
 * made here carried off the screen for a moment: on an iPhone, the scroll
 * reaches the screen a frame or two after the copy is drawn.
 */
function useKeepPlaceOnResize(grid: RefObject<HTMLElement | null>, largeViewOpen: boolean) {
  const paused = useRef(largeViewOpen);
  useEffect(() => {
    paused.current = largeViewOpen;
  }, [largeViewOpen]);
  useEffect(() => {
    let resizedAt = -Infinity;
    let size = '';
    // True while a new window size is being laid out. An iPhone lays out
    // and scrolls the turned page before its resize event, so the size is
    // checked here too, not only when that event comes.
    const resizing = () => {
      const now = `${window.innerWidth}x${window.innerHeight}`;
      if (now !== size) {
        if (size !== '') resizedAt = performance.now();
        size = now;
      }
      return performance.now() - resizedAt < RESIZE_LAYOUT_TIME;
    };
    // The card at the top of the screen; null at the top of the page
    let top: Element | null = null;

    const remember = () => {
      // Not while a new size is being laid out, nor while the large view
      // holds the page at the top (see useScrollHeld): those scrolls
      // aren't the player's
      if (grid.current === null || resizing() || scrollHeld()) return;
      if (window.scrollY < 1) {
        top = null;
        return;
      }
      const first = topCard(grid.current.children);
      // Still the card remembered, if it is in the top row: with more cards
      // per row, as on a phone turned sideways, it may share that row with
      // the cards before it, and turning back should bring back that card
      const sameRow =
        top !== null &&
        first !== null &&
        Math.abs(top.getBoundingClientRect().top - first.getBoundingClientRect().top) < 1;
      if (!sameRow) top = first;
    };
    let measuring = false;
    const onScroll = () => {
      if (measuring) return;
      measuring = true;
      requestAnimationFrame(() => {
        measuring = false;
        remember();
      });
    };
    // Each time the list takes a new size while the new window size is
    // laid out: first its new width, then its new number of cards per row,
    // which React applies a moment later
    const bringBack = () => {
      if (!resizing() || paused.current) return;
      if (top === null) window.scrollTo(0, 0);
      else top.scrollIntoView({ block: 'start' });
    };

    remember();
    window.addEventListener('scroll', onScroll, { passive: true });
    const observer = new ResizeObserver(bringBack);
    if (grid.current !== null) observer.observe(grid.current);
    return () => {
      window.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [grid]);
}

/**
 * Keeps --bar-height on the screen set to the height of its bar, which
 * stays at the top while the cards scroll under it. Its name and how
 * recent the list is take a line each, in the device's font, so the
 * height isn't known ahead. The cards use it to
 * be scrolled into view below the bar, not under it (see .card-grid li
 * in CardList.css).
 */
function useBarHeight(bar: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = bar.current;
    const screen = element?.parentElement;
    if (!element || !screen) return;
    const observer = new ResizeObserver(() => {
      screen.style.setProperty('--bar-height', `${element.offsetHeight}px`);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [bar]);
}

/** Scrolls the list just enough to show the card at this position */
function showInList(grid: HTMLElement, position: number) {
  grid.children[position]?.scrollIntoView({ block: 'nearest' });
}

/**
 * The sideways row of cards in the large view. The browser scrolls it with
 * the finger, a trackpad or the code above, and scroll snapping (see
 * components/LargeView.css) brings it to rest exactly on one card;
 * onSettle reports which. At either end, the phone's own edge effect shows
 * there is no more. When the row changes width, as when the phone turns,
 * it stays on the same card.
 */
function CardRow({
  rowRef,
  startAt,
  onSettle,
  onGrowStart,
  count,
  children,
}: {
  rowRef: RefObject<HTMLDivElement | null>;
  startAt: number;
  onSettle: (position: number) => void;
  /** It begins to grow in, as the view opens (card-grow in LargeView.css) */
  onGrowStart: () => void;
  count: number;
  children: ReactNode;
}) {
  // The card in view, and the row's width when it was last measured
  const shown = useRef(startAt);
  const width = useRef(0);

  // Runs once, when the large view opens: start at the tapped card
  useEffect(() => {
    const element = rowRef.current;
    if (element === null) return;
    // The large view has opened its dialog by now, so the row has a size
    width.current = element.clientWidth;
    element.scrollLeft = startAt * element.clientWidth;
    markShown(element, startAt);
    // Only the starting position: later changes come from scrolling
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on purpose
  }, []);

  // A new width - the phone turned, or the window was resized
  useEffect(() => {
    const element = rowRef.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => keepCard(element, width, shown));
    observer.observe(element);
    return () => observer.disconnect();
  }, [rowRef]);

  return (
    <div
      className="card-row"
      ref={rowRef}
      onAnimationStart={(event) => {
        // Not an animation of something inside it, as a card turning over
        if (event.target === event.currentTarget) onGrowStart();
      }}
      onScroll={(event) => {
        const element = event.currentTarget;
        // Scrolled by the change of width, not by the player
        if (keepCard(element, width, shown)) return;
        const position = Math.round(element.scrollLeft / element.clientWidth);
        shown.current = Math.min(Math.max(position, 0), count - 1);
        markShown(element, shown.current);
        onSettle(shown.current);
      }}
    >
      {children}
    </div>
  );
}

/**
 * Marks which card the row is on, for the large view's cards (see
 * EaseNewSize.tsx): as the phone turns, the row's scroll
 * position may show another card for a moment, before keepCard brings it
 * back. Near the end of the list, the browser first stops it at the last
 * card, since the new width leaves less room to scroll.
 */
function markShown(row: HTMLElement, position: number) {
  row.dataset.shown = String(position);
}

/**
 * After the row changed width, scrolls it back to the card that was in
 * view. Its scroll position is in pixels, so at a new width the same
 * position would land on another card. A hidden row has no width, and
 * nothing to scroll to until it shows again. True if the scroll wasn't the
 * player's.
 */
function keepCard(
  element: HTMLElement,
  width: RefObject<number>,
  shown: RefObject<number>,
): boolean {
  const now = element.clientWidth;
  if (now === width.current) return now === 0;
  width.current = now;
  if (now > 0) element.scrollLeft = shown.current * now;
  return true;
}
