import { BackUp } from '../components/BackupButtons';
import { remindToBackUp } from '../lib/backup';
import { formatLabel, shortDay } from '../lib/cards';
import { inIosBrowserTab } from '../lib/homeScreen';
import { WHOLE_LIST_MOST } from '../lib/nextLessons';
import {
  daysBetween,
  dueCount,
  localDay,
  masteredCount,
  type Progress,
  streak,
} from '../lib/progress';
import { OPTION_COUNT } from '../lib/questionKinds';
import './Home.css';

interface HomeProps {
  /** What is being learned: "Pauper's 50 most played cards", or the name of the player's own list */
  title: string;
  /** The oracle ids of the list's cards; null while they are still loading */
  cardIds: readonly string[] | null;
  /** The card list could not be loaded */
  failed: boolean;
  /** The format of the most played cards to go back to after a failure, if any */
  fallback: string | null;
  onChooseFallback: () => void;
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
  onSettings: () => void;
  /** The day of the last backup made on this device, or null if none */
  lastBackup: string | null;
  onBackedUp: () => void;
}

export default function Home({
  title,
  cardIds,
  failed,
  fallback,
  onChooseFallback,
  decksTo,
  progress,
  pictures,
  onStartLesson,
  onSeeCards,
  onChangeFormat,
  onSettings,
  lastBackup,
  onBackedUp,
}: HomeProps) {
  return (
    <main className="home">
      <header className="home-title">
        <h1>MetaMorphis</h1>
        <p className="home-list-name">{title}</p>
        <p>
          <DecksTo day={decksTo} />
          <button className="link" onClick={onChangeFormat}>
            Change
          </button>
        </p>
      </header>

      {failed ? (
        <LoadFailed label={title} fallback={fallback} onChoose={onChooseFallback} />
      ) : cardIds === null ? (
        <p className="home-middle">Loading…</p>
      ) : (
        <>
          <Stats ids={cardIds} progress={progress} />
          <div className="home-actions">
            {/* A question needs as many cards as it has answers to choose from */}
            {cardIds.length < OPTION_COUNT ? (
              <p>A lesson needs at least {OPTION_COUNT} cards.</p>
            ) : (
              <button className="primary" onClick={onStartLesson}>
                Start lesson
              </button>
            )}
            <button className="link" onClick={onSeeCards}>
              See all cards
            </button>
            <button className="link" onClick={onSettings}>
              Settings
            </button>
            {/* Back up right here, one tap, once there is something to lose */}
            {remindToBackUp(progress, lastBackup) && (
              <BackUp
                label={
                  lastBackup === null
                    ? 'No backup yet'
                    : `Last backup: ${daysBetween(lastBackup, localDay())} days ago`
                }
                onBackedUp={onBackedUp}
              />
            )}
            {pictures.total > 0 && (
              <p className="offline-status">
                {pictures.saved < pictures.total
                  ? `Saving pictures for offline use: ${pictures.saved} of ${pictures.total}`
                  : cardIds.length > WHOLE_LIST_MOST
                    ? 'Next lessons ready offline'
                    : 'Ready to use offline'}
              </p>
            )}
          </div>
        </>
      )}

      {inIosBrowserTab() && <HomeScreenSteps />}
      <Notice />
    </main>
  );
}

/**
 * How to add the app to the Home Screen, so Safari can't delete the
 * progress (see homeScreen.ts). One line, opening to the steps. It has no
 * way to close: a player still in a browser tab is still at risk.
 */
function HomeScreenSteps() {
  return (
    <details
      className="home-screen-steps"
      onToggle={(event) => {
        // On a short screen the steps open below its bottom edge
        if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' });
      }}
    >
      <summary>Add MetaMorphis to your Home Screen to keep your progress safe</summary>
      <p>Safari can delete what this site saves after a week away. The Home Screen app keeps it.</p>
      <ol>
        {/* In Safari's compact layout (iOS 26 and later) Share is under ⋯ */}
        <li>Tap Share in the browser's toolbar. Don't see it? Tap ⋯ first.</li>
        <li>Scroll down and tap Add to Home Screen.</li>
        <li>Keep Open as Web App on, and tap Add.</li>
        <li>Open MetaMorphis from your Home Screen.</li>
      </ol>
      {/* The app's storage is its own: the backup carries the progress over */}
      <p>
        The app starts fresh. To bring what you learned here, tap Settings above, then Back up. In
        the app, tap Restore a backup on its first screen.
      </p>
    </details>
  );
}

function Stats({ ids, progress }: { ids: readonly string[]; progress: Progress }) {
  const today = localDay();
  const days = streak(progress, today);
  // Only cards in today's list count: one that left the list keeps its
  // saved numbers but is no longer shown
  const seen = ids.filter((id) => id in progress.cards).length;
  const mastered = masteredCount(progress, ids);
  const due = dueCount(progress, ids, today);
  // A list of the player's own can be emptied: then the bar stays empty
  const share = (count: number) => (ids.length === 0 ? 0 : (count / ids.length) * 100);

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
          aria-valuemax={ids.length}
          aria-valuenow={mastered}
          aria-valuetext={`${mastered} of ${ids.length} cards mastered, ${seen} seen`}
          aria-label="Cards mastered"
        >
          <div style={{ width: `${share(mastered)}%` }} />
          <div className="seen-only" style={{ width: `${share(seen - mastered)}%` }} />
        </div>
        <p>
          {seen} of {ids.length} seen · <strong>{mastered} mastered</strong>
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
  /** The format of the most played cards to go back to */
  fallback: string | null;
  onChoose: () => void;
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
        <button className="primary" onClick={onChoose}>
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
        Card data and images come from <SiteLink href="https://scryfall.com">Scryfall</SiteLink>.
        The most played cards are counted from the decklists{' '}
        <SiteLink href="https://www.mtgo.com/decklists">Magic Online</SiteLink> publishes, and
        cEDH's from the tournament decklists provided by{' '}
        <SiteLink href="https://topdeck.gg">TopDeck.gg</SiteLink>; Commander's follow{' '}
        <SiteLink href="https://edhrec.com">EDHREC</SiteLink>'s rank of each card. This app is not
        affiliated with any of them.
      </p>
    </footer>
  );
}

/**
 * A link to another site, opened on its own: in a new tab in a browser,
 * and in the iPhone's home-screen app in a Safari sheet over the app,
 * closed with Done. A plain link took the app's own page to the site
 * instead, and Back reloaded the app with its height wrong, room left
 * empty at the bottom and Home scrolling (#64).
 */
function SiteLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
