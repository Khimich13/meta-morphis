import { type Card, formatLabel, shortDay } from '../lib/cards';
import { WHOLE_LIST_MOST } from '../lib/nextLessons';
import { dueCount, localDay, masteredCount, type Progress, streak } from '../lib/progress';
import { OPTION_COUNT } from '../lib/questionKinds';
import './Home.css';

interface HomeProps {
  /** What is being learned: "Pauper's 50 most played cards", or the name of the player's own list */
  title: string;
  /** Only with one of the player's own lists open: null for a filter list, which can't take cards */
  onAddCards: (() => void) | null;
  /** Only with one of the player's own lists open */
  onEditList: (() => void) | null;
  /** null while the card list is still loading */
  cards: Card[] | null;
  /** The card list could not be loaded */
  failed: boolean;
  /** A format that did load, to go back to after a failure */
  fallback: string | null;
  onChooseFallback: (format: string) => void;
  /** The day of the newest decks a format's list was counted from, if known */
  decksTo: string | null;
  progress: Progress;
  /**
   * How many card pictures are saved for offline use, out of how many:
   * every card's, or only those the next lessons ask, for a list too big
   * to save whole (see nextLessons.ts)
   */
  pictures: { saved: number; total: number };
  onStartLesson: () => void;
  onSeeCards: () => void;
  onChangeFormat: () => void;
  /** Whether answers make a sound, and how to switch that */
  soundsOn: boolean;
  onToggleSounds: () => void;
}

export default function Home({
  title,
  onAddCards,
  onEditList,
  cards,
  failed,
  fallback,
  onChooseFallback,
  decksTo,
  progress,
  pictures,
  onStartLesson,
  onSeeCards,
  soundsOn,
  onToggleSounds,
  onChangeFormat,
}: HomeProps) {
  return (
    <main className="home">
      <header className="home-title">
        <h1>MetaMorphis</h1>
        <p>{title}</p>
        <p>
          <DecksTo day={decksTo} />
          <button className="link" onClick={onChangeFormat}>
            Change
          </button>
        </p>
      </header>

      {failed ? (
        <LoadFailed label={title} fallback={fallback} onChoose={onChooseFallback} />
      ) : cards === null ? (
        <p className="home-middle">Loading…</p>
      ) : (
        <>
          <Stats cards={cards} progress={progress} />
          <div className="home-actions">
            {/* A question needs as many cards as it has answers to choose from */}
            {cards.length < OPTION_COUNT ? (
              <p>A lesson needs at least {OPTION_COUNT} cards.</p>
            ) : (
              <button className="primary" onClick={onStartLesson}>
                Start lesson
              </button>
            )}
            <button className="link" onClick={onSeeCards}>
              See all cards
            </button>
            {onAddCards !== null && (
              <button className="link" onClick={onAddCards}>
                Add cards
              </button>
            )}
            {onEditList !== null && (
              <button className="link" onClick={onEditList}>
                Edit list
              </button>
            )}
            <button className="link" aria-pressed={soundsOn} onClick={onToggleSounds}>
              {soundsOn ? '🔊 Sounds on' : '🔇 Sounds off'}
            </button>
            {pictures.total > 0 && (
              <p className="offline-status">
                {pictures.saved < pictures.total
                  ? `Saving pictures for offline use: ${pictures.saved} of ${pictures.total}`
                  : cards.length > WHOLE_LIST_MOST
                    ? 'Next lessons ready offline'
                    : 'Ready to use offline'}
              </p>
            )}
          </div>
        </>
      )}

      <Notice />
    </main>
  );
}

function Stats({ cards, progress }: { cards: Card[]; progress: Progress }) {
  const today = localDay();
  const days = streak(progress, today);
  // Only cards in today's list count: one that left the list keeps its
  // saved numbers but is no longer shown
  const ids = cards.map((card) => card.oracle_id);
  const seen = cards.filter((card) => card.oracle_id in progress.cards).length;
  const mastered = masteredCount(progress, ids);
  const due = dueCount(progress, ids, today);
  // A list of the player's own can be emptied: then the bar stays empty
  const share = (count: number) => (cards.length === 0 ? 0 : (count / cards.length) * 100);

  return (
    <div className="home-middle">
      <div className="streak">
        <span aria-hidden="true">🔥</span>
        <strong>{days}</strong>
        <span>day streak</span>
      </div>
      <div className="seen">
        {/* Mastered cards in full green, the other seen ones in pale green */}
        <div
          className="progress-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={cards.length}
          aria-valuenow={mastered}
          aria-valuetext={`${mastered} of ${cards.length} cards mastered, ${seen} seen`}
          aria-label="Cards mastered"
        >
          <div style={{ width: `${share(mastered)}%` }} />
          <div className="seen-only" style={{ width: `${share(seen - mastered)}%` }} />
        </div>
        <p>
          {seen} of {cards.length} seen · <strong>{mastered} mastered</strong>
        </p>
        <p className="due">
          {due === 0
            ? 'No cards to review today'
            : `${due} ${due === 1 ? 'card' : 'cards'} to review today`}
        </p>
      </div>
    </div>
  );
}

function LoadFailed({
  label,
  fallback,
  onChoose,
}: {
  /** The list that failed: "Pauper's 50 most played cards", or a list of the player's own */
  label: string;
  /** A format that did load */
  fallback: string | null;
  onChoose: (format: string) => void;
}) {
  // The browser's own idea of the connection: false means surely offline
  const offline = !navigator.onLine;
  return (
    <div className="home-middle load-failed" role="status">
      {offline ? (
        <>
          <p>
            <strong>{label} isn't on this device yet.</strong>
          </p>
          <p>Connect to the internet to download it.</p>
        </>
      ) : (
        <p>Couldn't load {label}. Try again later.</p>
      )}
      {fallback !== null && (
        <button className="primary" onClick={() => onChoose(fallback)}>
          Back to {formatLabel(fallback)}
        </button>
      )}
    </div>
  );
}

/**
 * How recent a format's list is: "decks to Nov 19 · ". It stops moving
 * when the decklists stop coming, so it also tells when the list has
 * grown old.
 */
function DecksTo({ day }: { day: string | null }) {
  const shown = shortDay(day);
  if (shown === null) return null;
  return <>decks to {shown} · </>;
}

function Notice() {
  return (
    <footer className="notice">
      {/* Required wording of the Wizards of the Coast Fan Content Policy */}
      <p>
        MetaMorphis is unofficial Fan Content permitted under the Fan Content Policy. Not
        approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the
        Coast. ©Wizards of the Coast LLC.
      </p>
      <p>
        Card data and images come from <a href="https://scryfall.com">Scryfall</a>. The most played
        cards are counted from the decklists{' '}
        <a href="https://www.mtgo.com/decklists">Magic Online</a> publishes, and Commander's follow{' '}
        <a href="https://edhrec.com">EDHREC</a>'s rank of each card. This app is not affiliated with
        any of them.
      </p>
    </footer>
  );
}
