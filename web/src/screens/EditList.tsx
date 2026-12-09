import { useEffect, useMemo, useRef, useState } from 'react';

import FilterFields from '../components/FilterFields';
import ListMenu from '../components/ListMenu';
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
  removeCard,
} from '../lib/customLists';
import { describe, matchCount, matchingIds, newFilters } from '../lib/filters';
import { type LoadedCards } from '../lib/loadedCards';
import { loadSearchFile, type SearchRow } from '../lib/search';
import './EditList.css';

interface EditListProps {
  /** The player's own lists, where the one edited is found */
  lists: CustomList[];
  /** The list to edit; null for a new one */
  target: string | null;
  /** Cards' data as loaded so far, where the list finds its cards' names */
  loaded: LoadedCards;
  /** The formats filters can take cards from */
  formats: string[];
  /** The format the filters start with: the one chosen now, if any */
  startFormat: string | null;
  /** Saves the list, new or changed; false when the device couldn't */
  onSave: (list: CustomList) => boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}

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

/** A new list's cards, before it has any */
const NO_IDS: readonly string[] = [];

/**
 * One of the player's own lists, or a new one: renaming it, adding cards
 * by name or by filters, taking cards out, deleting it
 */
export default function EditList({
  lists,
  target,
  loaded,
  formats,
  startFormat,
  onSave,
  onOpen,
  onDelete,
  onBack,
}: EditListProps) {
  // The list edited: null until a new one is first saved
  const [listId, setListId] = useState(target);
  const list = lists.find((each) => each.id === listId) ?? null;
  // A new list's name, made with it when the first cards are added;
  // blank until the player gives one
  const [newName, setNewName] = useState('');
  // The name as typed while renaming; null the rest of the time
  const [renaming, setRenaming] = useState<string | null>(null);
  // A rename or a card taken out that the device couldn't save
  const [changeFailed, setChangeFailed] = useState(false);

  const [way, setWay] = useState<Way>('name');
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

  // By filters: what they are, matched in the search file's rows
  const [filters, setFilters] = useState(() => newFilters(startFormat));
  const [filtersShown, setFiltersShown] = useState(false);

  // The list's cards' names from their data when every one's is at hand,
  // as a list of up to 200 cards has it once Home has opened it; else
  // from the search file, which has every card's name, rather than load
  // thousands of cards' data
  const ids = list?.ids ?? NO_IDS;
  const atHand = useMemo(() => loaded.atHand(ids), [ids, loaded]);

  // The search file, loaded once filters or the cards' names need it
  const search = useSearchRows(filtersShown || atHand === null);
  const found = useMemo(
    () => (search.rows === null ? null : matchCount(search.rows, filters)),
    [search.rows, filters],
  );
  const cardNames = useMemo(
    () =>
      atHand !== null
        ? new Map(atHand.map((card) => [card.oracle_id, card.name]))
        : search.rows === null
          ? null
          : new Map(search.rows.map(([id, cardName]) => [id, cardName])),
    [atHand, search.rows],
  );

  // Runs once: the index of every card, to find the names in
  useEffect(() => {
    loadCardIndex()
      .then(setIndex)
      .catch(() => setLoadFailed(true));
  }, []);

  const names = cardNamesFrom(text);
  const title = list?.name ?? (newName || 'New list');

  function show(tab: Way) {
    setWay(tab);
    if (tab === 'filters') setFiltersShown(true);
  }

  /** Saves a rename or a card taken out; what the last add did no longer holds */
  function change(changed: CustomList) {
    setResult(null);
    setChangeFailed(!onSave(changed));
  }

  /** Ends renaming; a blank name leaves the list's as it was */
  function rename(typed: string) {
    setRenaming(null);
    const given = typed.trim();
    if (given === '') return;
    if (list === null) setNewName(given);
    else if (given !== list.name) change({ ...list, name: given });
  }

  /** The list to add to: this one, or a new one with the name given, or else this */
  function addingTo(unnamed: string): CustomList {
    return list ?? newList(newName || unnamed);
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
    // A new list is this screen's from now on
    if (list === null) setListId(added.list.id);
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
    <main className="form-screen edit-list">
      <header>
        <ScreenTitle
          title={title}
          onBack={onBack}
          cut
          field={
            renaming === null ? null : (
              <NameField
                value={renaming}
                onChange={setRenaming}
                onDone={rename}
                onCancel={() => setRenaming(null)}
              />
            )
          }
          end={
            renaming === null ? (
              <ListMenu
                name={title}
                onRename={() => setRenaming(list?.name ?? newName)}
                onDelete={list === null ? null : () => onDelete(list.id)}
              />
            ) : null
          }
        />
      </header>

      {changeFailed && (
        <p role="status">
          <strong>Couldn't save the change:</strong> this device's storage for the app is full.
        </p>
      )}

      <h2>Add cards</h2>

      <Tabs tabs={WAYS} shown={way} onShow={show} />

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
          Every card that matches. Choosing none of the formats, colors, types or mana values takes
          them all.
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

      {list !== null && (
        <ListCards list={list} names={cardNames} failed={search.failed} onSave={change} />
      )}
    </main>
  );
}

/**
 * The list's name in the title's place, to rename it: done with the
 * keyboard's Done or a tap anywhere else, called off with Escape
 */
function NameField({
  value,
  onChange,
  onDone,
  onCancel,
}: {
  value: string;
  onChange: (typed: string) => void;
  onDone: (typed: string) => void;
  onCancel: () => void;
}) {
  // Escape takes the field away, and a field taken away while it has the
  // keyboard may lose it as well: that is no rename
  const cancelled = useRef(false);
  return (
    <input
      className="name-field"
      aria-label="List name"
      placeholder="List name"
      value={value}
      // Straight to typing, the old name chosen so it is easy to replace
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      enterKeyHint="done"
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => {
        if (!cancelled.current) onDone(event.currentTarget.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          cancelled.current = true;
          onCancel();
        }
      }}
    />
  );
}

/**
 * The search file's rows, for filters to match in and the names of a big
 * list's cards: loaded once `wanted` is true - adding by name to a small
 * list has no need of its 1.5 MB
 */
function useSearchRows(wanted: boolean): { rows: SearchRow[] | null; failed: boolean } {
  const [rows, setRows] = useState<SearchRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Once loaded, kept while the screen is open, whatever needs it later
  const load = wanted && rows === null;
  useEffect(() => {
    if (!load) return;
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
  }, [load]);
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

/** The list's cards, each with a button that takes it out */
function ListCards({
  list,
  names,
  failed,
  onSave,
}: {
  list: CustomList;
  /** The cards' names by oracle id; null while they load */
  names: ReadonlyMap<string, string> | null;
  failed: boolean;
  onSave: (list: CustomList) => void;
}) {
  return (
    <section className="list-cards">
      <h2>{cardCount(list.ids.length)}</h2>
      {names === null ? (
        <p role="status">
          {failed
            ? "Couldn't load the cards' names. Check the connection and try again."
            : 'Loading…'}
        </p>
      ) : (
        <ul>
          {list.ids.map((id) => {
            const name = names.get(id);
            // A card no longer in the app's data has no name to show
            if (name === undefined) return null;
            return (
              <li key={id}>
                <span>{name}</span>
                <button aria-label={`Remove ${name}`} onClick={() => onSave(removeCard(list, id))}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
