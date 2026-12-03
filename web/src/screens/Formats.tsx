import MetaFields from '../components/MetaFields';
import { isFilterList, type SavedList } from '../lib/filterLists';
import { type MetaChoice } from '../lib/metaLists';
import './Formats.css';

interface FormatsProps {
  /** The formats that have card data; null while still loading */
  formats: string[] | null;
  /** The list of formats could not be loaded */
  failed: boolean;
  /**
   * The format and the choice of its most played cards learned last, or
   * now; no format on the very first visit
   */
  format: string | null;
  choice: MetaChoice;
  onLearn: (format: string, choice: MetaChoice) => void;
  /** The player's own lists, of cards and of filters, and the one open now, if any */
  lists: SavedList[];
  currentList: string | null;
  onChooseList: (id: string) => void;
  onAddCards: () => void;
  onNewFilterList: () => void;
  /** Only when a format is already chosen: back without changing it */
  onBack: (() => void) | null;
}

export default function Formats({
  formats,
  failed,
  format,
  choice,
  onLearn,
  lists,
  currentList,
  onChooseList,
  onAddCards,
  onNewFilterList,
  onBack,
}: FormatsProps) {
  return (
    <main className="formats">
      <header>
        {onBack && (
          <button className="link" onClick={onBack}>
            ← Back
          </button>
        )}
        <h1>Choose what to learn</h1>
        <p>The most played cards of the format you play, or a list of your own.</p>
      </header>

      <h2>Most played</h2>

      {failed ? (
        <p>Could not load the list of formats. Check the connection and reload.</p>
      ) : formats === null ? (
        <p>Loading…</p>
      ) : (
        <MetaFields formats={formats} format={format} choice={choice} onLearn={onLearn} />
      )}

      <h2>Your lists</h2>
      <ul>
        {lists.map((list) => (
          <li key={list.id}>
            <button
              className={list.id === currentList ? 'primary' : ''}
              aria-current={list.id === currentList}
              onClick={() => onChooseList(list.id)}
            >
              {list.name}
              {/* A filter list's cards aren't known until it opens */}
              {!isFilterList(list) &&
                ` · ${list.cards.length} ${list.cards.length === 1 ? 'card' : 'cards'}`}
            </button>
          </li>
        ))}
        <li>
          <button className="link" onClick={onAddCards}>
            + Add cards
          </button>
        </li>
        <li>
          <button className="link" onClick={onNewFilterList}>
            + New list from filters
          </button>
        </li>
      </ul>
    </main>
  );
}
