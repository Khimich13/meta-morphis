import MetaFields from '../components/MetaFields';
import ScreenTitle from '../components/ScreenTitle';
import { isFilterList, type SavedList } from '../lib/filterLists';
import { type MetaChoice } from '../lib/metaLists';
import './Formats.css';

/** The screen's tabs: a format's most played cards, or the player's own lists */
export type FormatsTab = 'meta' | 'lists';

const TABS: { tab: FormatsTab; label: string }[] = [
  { tab: 'meta', label: 'Most played' },
  { tab: 'lists', label: 'Your lists' },
];

interface FormatsProps {
  /** The tab shown, and how to show the other */
  tab: FormatsTab;
  onTab: (tab: FormatsTab) => void;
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
  tab,
  onTab,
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
        <ScreenTitle title="Choose what to learn" onBack={onBack} />
      </header>

      <div role="tablist" className="formats-tabs">
        {TABS.map((each) => (
          <button
            key={each.tab}
            role="tab"
            id={`${each.tab}-tab`}
            aria-controls={`${each.tab}-panel`}
            aria-selected={each.tab === tab}
            onClick={() => onTab(each.tab)}
          >
            {each.label}
          </button>
        ))}
      </div>

      {/* The tab not shown is hidden, not taken off the page, so the
          choices made on it but not yet learned are still there when
          the player comes back to it */}
      <div role="tabpanel" id="meta-panel" aria-labelledby="meta-tab" hidden={tab !== 'meta'}>
        {failed ? (
          <p>Could not load the list of formats. Check the connection and reload.</p>
        ) : formats === null ? (
          <p>Loading…</p>
        ) : (
          <MetaFields formats={formats} format={format} choice={choice} onLearn={onLearn} />
        )}
      </div>

      <div role="tabpanel" id="lists-panel" aria-labelledby="lists-tab" hidden={tab !== 'lists'}>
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
      </div>
    </main>
  );
}
