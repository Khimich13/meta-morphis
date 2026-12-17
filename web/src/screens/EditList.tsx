import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import CardsField from '../components/CardsField';
import FilterFields from '../components/FilterFields';
import ListMenu from '../components/ListMenu';
import NameField from '../components/NameField';
import ScreenTitle from '../components/ScreenTitle';
import { type Card, cardCount } from '../lib/cards';
import {
  addIds,
  cardNamesFrom,
  type CustomList,
  DEFAULT_LIST_NAME,
  listName,
  nameTaken,
  newList,
  newListName,
  pickCards,
  removeCard,
  rowsByName,
} from '../lib/customLists';
import { describe, newFilters, typeLineWordsOf } from '../lib/filters';
import { CARD_LIST_PAGE, type LoadedCards, useCards } from '../lib/loadedCards';
import { nameIndex } from '../lib/nameSuggestions';
import { type Progress } from '../lib/progress';
import { loadSearchFile, type SearchRow, sortFieldsOf } from '../lib/search';
import { type CardSort, FIRST_OWN_SORT, OWN_SORTS, sortBy } from '../lib/sortCards';
import CardList from './CardList';
import './EditList.css';

interface EditListProps {
  /** The player's own lists, where the one edited is found */
  lists: CustomList[];
  /** The list to edit; null for a new one */
  target: string | null;
  /** Cards' data as loaded so far, where the list finds its cards' names */
  loaded: LoadedCards;
  /** For how each card is doing, as the card list shows it */
  progress: Progress;
  /** The formats filters can take cards from */
  formats: string[];
  /** Saves the list, new or changed; false when the device couldn't */
  onSave: (list: CustomList) => Promise<boolean>;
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

/** The card list's cards before its first page has loaded */
const NO_CARDS: readonly Card[] = [];

/**
 * One of the player's own lists, or a new one: renaming it, adding cards
 * by their names, by filters or both, seeing those cards before adding
 * them, taking cards out, deleting it
 */
export default function EditList({
  lists,
  target,
  loaded,
  progress,
  formats,
  onSave,
  onDelete,
  onBack,
}: EditListProps) {
  // The list edited: null until a new one is first saved
  const [listId, setListId] = useState(target);
  const list = lists.find((each) => each.id === listId) ?? null;
  // A new list's name, made with it when the first cards are added;
  // blank until the player gives one
  const [newName, setNewName] = useState('');
  // The name as typed while renaming; null the rest of the time. A new
  // list opens without it: the name it would get shows in the title
  // instead (see suggested), for the player to change if they like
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
  // The full names suggested as a name is typed in the Cards box
  const suggestFrom = useMemo(
    () => (search.rows === null ? null : nameIndex(search.rows)),
    [search.rows],
  );
  // The type line's words to choose from, found in the cards' type lines
  const typeLineWords = useMemo(
    () => (search.rows === null ? null : typeLineWordsOf(search.rows)),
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

  // The name a new list gets when the player gives none, shown in the
  // title until they do, so Add never names it by surprise: after the
  // filters with no names entered, as the list is just what they pass
  // ("Pauper-legal blue instants"), else DEFAULT_LIST_NAME. Made as Add
  // makes it, a number and all when another list has it.
  const suggested =
    list === null
      ? newListName(
          names.length === 0 ? (room) => describe(filters, room) : DEFAULT_LIST_NAME,
          lists,
        )
      : null;
  const title = list?.name ?? (newName || suggested || DEFAULT_LIST_NAME);

  // The cards Add would add, while the card list shows them; null the
  // rest of the time
  const seen = useSeenCards(loaded, search.rows);

  /** Saves a rename or a card taken out; what the last add did no longer holds */
  function change(changed: CustomList) {
    setResult(null);
    void onSave(changed).then((saved) => setChangeFailed(!saved));
  }

  /** Ends renaming; a blank name, or one another list has, leaves the list's as it was */
  function rename(typed: string) {
    setRenaming(null);
    const given = listName(typed);
    if (given === '' || nameTaken(lists, given, listId)) return;
    if (list === null) setNewName(given);
    else if (given !== list.name) change({ ...list, name: given });
  }

  /**
   * The list to add to: this one, or a new one with the name in the
   * title. A name still in the field counts too: a tap on Add ends the
   * field, but Add may act before the screen sees that.
   */
  function addingTo(): CustomList {
    const typed = renaming === null ? '' : listName(renaming);
    return list ?? newList(typed !== '' && !nameTaken(lists, typed) ? typed : title, lists);
  }

  /** Saves the list the cards were added to, and says what was added */
  function save(added: Result) {
    setSaveFailed(false);
    setResult(added);
    // A new list with none of the cards is not made at all
    if (added.list.ids.length === 0) return;
    // A new list is this screen's from now on. It shows at once; if it
    // can't be saved, it is gone again, and this screen is a new list's.
    if (list === null) setListId(added.list.id);
    void onSave(added.list).then((saved) => setSaveFailed(!saved));
  }

  function add() {
    if (picked === null) return;
    const added = addIds(addingTo(), picked.ids);
    save({ ...added, unknown: picked.unknown, leftOut: picked.leftOut.length });
    setText('');
  }

  // Shown in the form's place rather than as a screen of App's, so the
  // names entered, the filters and the rest of the form are still here
  // when the player comes back
  if (seen.ids !== null) {
    return (
      <CardList
        title={`Cards to add to ${title}`}
        decksTo={null}
        cards={seen.cards}
        total={seen.ids.length}
        onMore={seen.showMore}
        sort={seen.sort}
        progress={progress}
        onBack={seen.close}
      />
    );
  }

  return (
    <main className="form-screen edit-list">
      <header>
        <ScreenTitle
          title={title}
          suggested={list === null && newName === ''}
          onBack={onBack}
          slides
          field={
            renaming === null ? null : (
              <NameField
                value={renaming}
                // A new list's field shows the name it gets if left blank
                placeholder={suggested ?? undefined}
                taken={nameTaken(lists, renaming, listId)}
                onChange={setRenaming}
                onDone={rename}
                // A new list has no name to go back to, so leaving its
                // field any way at all keeps what was typed: a tap on the
                // filters or Add mustn't lose it
                onCancel={list === null ? () => rename(renaming) : () => setRenaming(null)}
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

      <CardsField text={text} names={suggestFrom} byName={byName} inList={ids} onChange={setText} />

      <FilterFields
        formats={formats}
        typeLineWords={typeLineWords}
        rows={search.rows}
        filters={filters}
        onChange={setFilters}
        count={{ found: picked?.ids.length ?? null, failed: search.failed }}
      />
      {/* With names entered, Add works even when none is a card, so the
          result can say which names weren't found */}
      {/* Add as wide as there is room, See them beside it, as on the
          Most played tab */}
      <div className="add-actions">
        <button
          className="primary"
          disabled={picked === null || (picked.ids.length === 0 && names.length === 0)}
          onClick={add}
        >
          {picked !== null && picked.ids.length > 0 ? `Add ${cardCount(picked.ids.length)}` : 'Add'}
        </button>
        <button
          disabled={picked === null || picked.ids.length === 0}
          onClick={() => {
            if (picked !== null) seen.open(picked.ids);
          }}
        >
          See them
        </button>
      </div>

      {result !== null && <AddResult result={result} saveFailed={saveFailed} />}

      {list !== null && (
        <ListCards list={list} names={cardNames} failed={search.failed} onSave={change} />
      )}
    </main>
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

/**
 * The cards Add would add, a page at a time as the card list scrolls,
 * as App shows a list's cards. The form's scroll position is kept: the
 * card list opens at its top, and Back brings the form back where it was.
 */
function useSeenCards(loaded: LoadedCards, rows: SearchRow[] | null) {
  const [ids, setIds] = useState<readonly string[] | null>(null);
  // The order they are shown in, offered as for a list of the player's:
  // A to Z at first, then as last chosen while the screen is open. Not
  // saved: they are no list yet.
  const [sort, setSort] = useState<CardSort>(FIRST_OWN_SORT);
  // Sorted by their rows in the search file, which every card picked has
  const rowsById = useMemo(
    () => (rows === null ? null : new Map(rows.map((row) => [row[0], row]))),
    [rows],
  );
  const sorted = useMemo(() => {
    if (ids === null || rowsById === null) return ids;
    return sortBy(ids, sort, (id) => {
      const row = rowsById.get(id);
      return row === undefined ? null : sortFieldsOf(row);
    });
  }, [ids, sort, rowsById]);
  // How many of them the card list asks for, from the first
  const [length, setLength] = useState(CARD_LIST_PAGE);
  const pageIds = useMemo(() => sorted?.slice(0, length) ?? null, [sorted, length]);
  // The cards shown stay while more load
  const cards = useCards(pageIds, loaded, true).cards ?? NO_CARDS;
  const showMore = useCallback(
    () => setLength((before) => Math.max(before, cards.length + CARD_LIST_PAGE)),
    [cards.length],
  );

  // How far the form was scrolled when the card list opened. Before the
  // screen is drawn: the top as it opens, then back to it.
  const scrolled = useRef(0);
  useLayoutEffect(() => {
    window.scrollTo(0, ids === null ? scrolled.current : 0);
  }, [ids]);

  return {
    ids,
    cards,
    showMore,
    sort: {
      chosen: sort,
      choices: OWN_SORTS,
      // Sorted another way, the list shows from its first page again
      onChoose: (chosen: CardSort) => {
        setSort(chosen);
        setLength(CARD_LIST_PAGE);
      },
    },
    open: (seen: readonly string[]) => {
      scrolled.current = window.scrollY;
      setLength(CARD_LIST_PAGE);
      setIds(seen);
    },
    close: () => setIds(null),
  };
}

function AddResult({ result, saveFailed }: { result: Result; saveFailed: boolean }) {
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
          {saved && ` · the list has ${cardCount(list.ids.length)}`}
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
