import { useEffect, useMemo, useState } from 'react';

import FilterFields from '../components/FilterFields';
import ScreenTitle from '../components/ScreenTitle';
import { TabPanel, Tabs } from '../components/Tabs';
import { cardCount } from '../lib/cards';
import {
  addCards,
  addIds,
  cardNamesFrom,
  cardsNamed,
  type CustomList,
  DEFAULT_LIST_NAME,
  loadCardIndex,
  newList,
} from '../lib/customLists';
import { describe, matchCount, matchingIds, newFilters } from '../lib/filters';
import { loadSearchFile, type SearchRow } from '../lib/search';
import './AddCards.css';

interface AddCardsProps {
  /** The player's own lists, to add to one of them */
  lists: CustomList[];
  /** The list to add to at first; null for a new one */
  target: string | null;
  /** The formats filters can take cards from */
  formats: string[];
  /** The format the filters start with: the one chosen now, if any */
  startFormat: string | null;
  /** Saves the list, new or changed; false when the device couldn't */
  onSave: (list: CustomList) => boolean;
  onOpen: (id: string) => void;
  onBack: () => void;
}

/** The value of the "Add to" choice that makes a new list */
const NEW = '';

/** The ways to add cards: by their names, or by what they are */
type Way = 'name' | 'filters';

const WAYS: { tab: Way; label: string }[] = [
  { tab: 'name', label: 'By name' },
  { tab: 'filters', label: 'By filters' },
];

/** What an add did, either way */
interface Result {
  list: CustomList;
  added: number;
  /** How many the list had already */
  already: number;
  /** Names entered that are no card the app has */
  unknown: string[];
}

export default function AddCards({
  lists,
  target,
  formats,
  startFormat,
  onSave,
  onOpen,
  onBack,
}: AddCardsProps) {
  const [way, setWay] = useState<Way>('name');
  const [into, setInto] = useState(target ?? NEW);
  const [name, setName] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  // By name: the file of every card, by every name it can be entered by;
  // null while loading
  const [index, setIndex] = useState<Map<string, string> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // While the files of the names entered load
  const [adding, setAdding] = useState(false);
  const [addFailed, setAddFailed] = useState(false);
  const [text, setText] = useState('');

  // By filters: what they are, and the search file's rows to match them
  // in, loaded the first time that tab shows
  const [filters, setFilters] = useState(() => newFilters(startFormat ?? formats[0] ?? null));
  const [filtersShown, setFiltersShown] = useState(false);
  const search = useSearchRows(filtersShown);
  const found = useMemo(
    () => (search.rows === null ? null : matchCount(search.rows, filters)),
    [search.rows, filters],
  );

  // Runs once: the index of every card, to find the names in
  useEffect(() => {
    loadCardIndex()
      .then(setIndex)
      .catch(() => setLoadFailed(true));
  }, []);

  const names = cardNamesFrom(text);

  function show(tab: Way) {
    setWay(tab);
    if (tab === 'filters') setFiltersShown(true);
  }

  /** The list to add to: the one chosen, or a new one with the name given, or else this */
  function addingTo(unnamed: string): CustomList {
    return lists.find((each) => each.id === into) ?? newList(name.trim() || unnamed);
  }

  /** Saves the list the cards were added to, and says what was added */
  function save(added: Result) {
    setSaveFailed(false);
    setResult(added);
    // A new list with none of the cards is not made at all
    if (added.list.ids.length === 0) return;
    if (!onSave(added.list)) {
      setSaveFailed(true);
      return;
    }
    // Adding more goes into the same list
    setInto(added.list.id);
  }

  async function addByName() {
    if (index === null || adding) return;
    setAdding(true);
    setAddFailed(false);
    let known;
    try {
      known = await cardsNamed(names, index);
    } catch {
      setAddFailed(true);
      return;
    } finally {
      setAdding(false);
    }
    const added = addCards(addingTo(DEFAULT_LIST_NAME), names, known);
    save({
      list: added.list,
      added: added.added.length,
      already: added.already.length,
      unknown: added.unknown,
    });
    setText('');
  }

  function addByFilters() {
    if (search.rows === null) return;
    const added = addIds(addingTo(describe(filters)), matchingIds(search.rows, filters));
    save({ ...added, unknown: [] });
  }

  return (
    <main className="form-screen add-cards">
      <header>
        <ScreenTitle title="Add cards" onBack={onBack} />
      </header>

      <Tabs tabs={WAYS} shown={way} onShow={show} />

      <label>
        Add to
        <select value={into} onChange={(event) => setInto(event.target.value)}>
          <option value={NEW}>New list</option>
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>
      </label>

      {into === NEW && (
        <label>
          Name
          <input
            value={name}
            placeholder={way === 'filters' ? describe(filters) : DEFAULT_LIST_NAME}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      )}

      <TabPanel tab="name" shown={way}>
        <p className="hint">One card a line, or paste a whole decklist.</p>
        <label>
          Cards
          <textarea
            value={text}
            rows={8}
            placeholder={'4 Lightning Bolt\n4 Counterspell'}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
          />
        </label>

        {loadFailed ? (
          <p role="status">
            Couldn't load the cards to look the names up in. Check the connection and try again.
          </p>
        ) : (
          <button
            className="primary"
            disabled={index === null || adding || names.length === 0}
            onClick={() => void addByName()}
          >
            {index === null ? 'Loading cards…' : adding ? 'Adding…' : 'Add'}
          </button>
        )}

        {addFailed && (
          <p role="status">Couldn't load the cards to add. Check the connection and try again.</p>
        )}
      </TabPanel>

      <TabPanel tab="filters" shown={way}>
        <p className="hint">
          Every card that matches. Choosing none of the colors, types or mana values takes them all.
        </p>
        <FilterFields
          formats={formats}
          filters={filters}
          onChange={setFilters}
          count={{ found, failed: search.failed }}
        />
        <button className="primary" disabled={!found} onClick={addByFilters}>
          {found ? `Add ${cardCount(found)}` : 'Add'}
        </button>
      </TabPanel>

      {result !== null && (
        <AddResult result={result} saveFailed={saveFailed} onOpen={() => onOpen(result.list.id)} />
      )}
    </main>
  );
}

/**
 * The search file's rows, which filters are matched in: loaded once
 * `wanted` is true, as the filters tab first shows - adding by name has
 * no need of its 1.5 MB
 */
function useSearchRows(wanted: boolean): { rows: SearchRow[] | null; failed: boolean } {
  const [rows, setRows] = useState<SearchRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    // Not after the screen has closed
    let closed = false;
    loadSearchFile()
      .then((file) => {
        if (!closed) setRows(file.cards);
      })
      .catch(() => {
        if (!closed) setFailed(true);
      });
    return () => {
      closed = true;
    };
  }, [wanted]);
  return { rows, failed };
}

function AddResult({
  result,
  saveFailed,
  onOpen,
}: {
  result: Result;
  saveFailed: boolean;
  onOpen: () => void;
}) {
  const { list, added, already, unknown } = result;
  const saved = !saveFailed && list.ids.length > 0;
  return (
    <section className="add-result" role="status">
      {saveFailed ? (
        <p>
          <strong>Couldn't save the list:</strong> this device's storage for the app is full.
        </p>
      ) : (
        <p>
          {added.toLocaleString()} added
          {already > 0 && ` · ${already.toLocaleString()} already there`}
          {saved && ` · ${list.name} has ${cardCount(list.ids.length)}`}
        </p>
      )}
      {unknown.length > 0 && (
        <>
          <p>No card by these names:</p>
          <ul>
            {unknown.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </>
      )}
      {saved && (
        <button className="primary" onClick={onOpen}>
          Open {list.name}
        </button>
      )}
    </section>
  );
}
