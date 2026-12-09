import { useEffect, useMemo, useRef, useState } from 'react';

import FilterFields from '../components/FilterFields';
import ListMenu from '../components/ListMenu';
import ScreenTitle from '../components/ScreenTitle';
import { cardCount } from '../lib/cards';
import {
  addIds,
  cardNamesFrom,
  type CustomList,
  DEFAULT_LIST_NAME,
  newList,
  pickCards,
  removeCard,
  rowsByName,
} from '../lib/customLists';
import { describe, newFilters } from '../lib/filters';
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
  /** Saves the list, new or changed; false when the device couldn't */
  onSave: (list: CustomList) => boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}

/** What an add did */
interface Result {
  list: CustomList;
  added: number;
  /** How many the list had already */
  already: number;
  /** Names entered that are no card the app has */
  unknown: string[];
  /** How many names entered the filters left out */
  leftOut: number;
}

/** A new list's cards, before it has any */
const NO_IDS: readonly string[] = [];

/**
 * One of the player's own lists, or a new one: renaming it, adding cards
 * by their names, by filters or both, taking cards out, deleting it
 */
export default function EditList({
  lists,
  target,
  loaded,
  formats,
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

  const [result, setResult] = useState<Result | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  // The cards to add: the names entered, narrowed by the filters, or
  // every card the filters pass when there are none. No format is chosen
  // at first, so a pasted decklist comes in whole.
  const [text, setText] = useState('');
  const [filters, setFilters] = useState(() => newFilters(null));

  // The list's cards' names from their data when every one's is at hand,
  // as a list of up to 200 cards has it once Home has opened it; else
  // from the search file, which has every card's name, rather than load
  // thousands of cards' data
  const ids = list?.ids ?? NO_IDS;
  const atHand = useMemo(() => loaded.atHand(ids), [ids, loaded]);

  // The search file: every card's name and what the filters look at
  const search = useSearchRows();
  const byName = useMemo(
    () => (search.rows === null ? null : rowsByName(search.rows)),
    [search.rows],
  );
  const names = useMemo(() => cardNamesFrom(text), [text]);
  // What Add would add, counted again as the player types or filters
  const picked = useMemo(
    () =>
      search.rows === null || byName === null
        ? null
        : pickCards(search.rows, byName, names, filters),
    [search.rows, byName, names, filters],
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

  const title = list?.name ?? (newName || 'New list');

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

  function add() {
    if (picked === null) return;
    // A new list made from filters alone is named after them
    const added = addIds(
      addingTo(names.length === 0 ? describe(filters) : DEFAULT_LIST_NAME),
      picked.ids,
    );
    save({ ...added, unknown: picked.unknown, leftOut: picked.leftOut.length });
    setText('');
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

      <p className="hint">
        One card a line, or paste a whole decklist. Leave it empty to add every card the filters
        match.
      </p>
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

      <p className="hint">
        The filters narrow the cards entered. Choosing none of the formats, colors, types or mana
        values takes them all.
      </p>
      <FilterFields
        formats={formats}
        filters={filters}
        onChange={setFilters}
        count={{ found: picked?.ids.length ?? null, failed: search.failed }}
      />
      {/* With names entered, Add works even when none is a card, so the
          result can say which names weren't found */}
      <button
        className="primary"
        disabled={picked === null || (picked.ids.length === 0 && names.length === 0)}
        onClick={add}
      >
        {picked !== null && picked.ids.length > 0 ? `Add ${cardCount(picked.ids.length)}` : 'Add'}
      </button>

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
 * The search file's rows, for the names entered to be found in, filters
 * to match in and the names of a big list's cards: loaded as the screen
 * opens, and kept while it is open
 */
function useSearchRows(): { rows: SearchRow[] | null; failed: boolean } {
  const [rows, setRows] = useState<SearchRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Runs once
  useEffect(() => {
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
  }, []);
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
  const { list, added, already, unknown, leftOut } = result;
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
          {leftOut > 0 && ` · ${leftOut.toLocaleString()} not matching the filters`}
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
