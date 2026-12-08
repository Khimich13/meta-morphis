import MetaFields, { type MetaPreview } from '../components/MetaFields';
import ScreenTitle from '../components/ScreenTitle';
import { TabPanel, Tabs } from '../components/Tabs';
import { cardCount } from '../lib/cards';
import { type CustomList } from '../lib/customLists';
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
   * The format and the choice of its most played cards on the Most
   * played tab: at first those learned now; no format on the very first visit
   */
  format: string | null;
  choice: MetaChoice;
  onChange: (format: string | null, choice: MetaChoice) => void;
  onLearn: (format: string, choice: MetaChoice) => void;
  onSee: (preview: MetaPreview) => void;
  /** The player's own lists, and the one open now, if any */
  lists: CustomList[];
  currentList: string | null;
  onChooseList: (id: string) => void;
  /** Add cards, to one of the lists or with null to a new one */
  onAddCards: (id: string | null) => void;
  onEditList: (id: string) => void;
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
  onChange,
  onLearn,
  onSee,
  lists,
  currentList,
  onChooseList,
  onAddCards,
  onEditList,
  onBack,
}: FormatsProps) {
  return (
    <main className="formats">
      <header>
        <ScreenTitle title="Choose what to learn" onBack={onBack} />
      </header>

      <Tabs tabs={TABS} shown={tab} onShow={onTab} />

      {/* The choices made on a tab but not yet learned are still there
          when the player comes back to it */}
      <TabPanel tab="meta" shown={tab}>
        {failed ? (
          <p>Could not load the list of formats. Check the connection and reload.</p>
        ) : formats === null ? (
          <p>Loading…</p>
        ) : (
          <MetaFields
            formats={formats}
            format={format}
            choice={choice}
            onChange={onChange}
            onLearn={onLearn}
            onSee={onSee}
          />
        )}
      </TabPanel>

      <TabPanel tab="lists" shown={tab}>
        <ul>
          {lists.map((list) => (
            // The list to learn, then what changes it: kept here rather
            // than on Home, so any list can change without opening it
            <li key={list.id} className="own-list">
              <button
                className={list.id === currentList ? 'primary' : ''}
                aria-current={list.id === currentList}
                onClick={() => onChooseList(list.id)}
              >
                {list.name} · {cardCount(list.ids.length)}
              </button>
              <button
                className="link"
                aria-label={`Add cards to ${list.name}`}
                onClick={() => onAddCards(list.id)}
              >
                Add cards
              </button>
              <button
                className="link"
                aria-label={`Edit ${list.name}`}
                onClick={() => onEditList(list.id)}
              >
                Edit
              </button>
            </li>
          ))}
          <li>
            <button className="link" onClick={() => onAddCards(null)}>
              + New list
            </button>
          </li>
        </ul>
      </TabPanel>
    </main>
  );
}
