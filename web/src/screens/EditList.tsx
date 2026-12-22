import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import CardsField from '../components/CardsField';
import FilterFields from '../components/FilterFields';
import ListMenu from '../components/ListMenu';
import NameField from '../components/NameField';
import ScreenTitle from '../components/ScreenTitle';
import { type Card, cardCount } from '../lib/cards';
import {
  addedWords,
  addIds,
  cardNamesFrom,
  type CustomList,
  DEFAULT_LIST_NAME,
  type JustAdded,
  nameTaken,
  newList,
  newListName,
  newNameFrom,
  pickCards,
  rowsByName,
} from '../lib/customLists';
import { describe, newFilters, typeLineWordsOf } from '../lib/filters';
import { CARD_LIST_PAGE, type LoadedCards, useCards } from '../lib/loadedCards';
import { nameIndex } from '../lib/nameSuggestions';
import { type Progress } from '../lib/progress';
import {
  loadSearchFile,
  type SearchFile,
  type SearchRow,
  type SearchSet,
  sortFieldsOf,
} from '../lib/search';
import { type CardSort, FIRST_OWN_SORT, OWN_SORTS, sortBy } from '../lib/sortCards';
import CardList from './CardList';
import './EditList.css';

interface EditListProps {
  /** The player's own lists, where the one added to is found */
  lists: CustomList[];
  /** The list to add to; null for a new one */
  target: string | null;
  /** Cards' data as loaded so far, for seeing the cards to add */
  loaded: LoadedCards;
  /** For how each card is doing, as the card list shows it */
  progress: Progress;
  /** The formats filters can take cards from */
  formats: string[];
  /** Saves the list, new or changed; false when the device couldn't */
  onSave: (list: CustomList) => Promise<boolean>;
  /** Cards went in: on to the list's cards */
  onAdded: (added: JustAdded) => void;
  /** Left without adding; the list's id, or null for a new one not made */
  onBack: (id: string | null) => void;
}

/** What the form's adds have done so far: how many cards went in, were in the list already, or didn't pass the filters */
interface Done {
  added: number;
  already: number;
  leftOut: number;
}

/** What an add did, when the form stays open to say it */
interface Result {
  /** In words (see addedWords) */
  what: string;
  /** Names entered that are no card the app has */
  unknown: string[];
  /** The device had no room for it: nothing was added */
  saveFailed: boolean;
}

/** A new list's cards, before it has any */
const NO_IDS: readonly string[] = [];

/** The card list's cards before its first page has loaded */
const NO_CARDS: readonly Card[] = [];

/**
 * Adds cards to one of the player's own lists, or makes a new one: by
 * their names, by filters or both, seeing those cards before adding them.
 * Then the list's cards show, where the rest about it is changed (see
 * CardList); the form stays only for names that are no card, to fix them.
 */
export default function EditList({
  lists,
  target,
  loaded,
  progress,
  formats,
  onSave,
  onAdded,
  onBack,
}: EditListProps) {
  // The list added to: null until a new one is first saved
  const [listId, setListId] = useState(target);
  const list = lists.find((each) => each.id === listId) ?? null;
  // A new list's name, made with it when the first cards are added;
  // blank until the player gives one
  const [newName, setNewName] = useState('');
  // The name as typed while renaming; null the rest of the time. A new
  // list opens without it: the name it would get shows in the title
  // instead (see suggested), for the player to change if they like
  const [renaming, setRenaming] = useState<string | null>(null);

  const [result, setResult] = useState<Result | null>(null);
  // The list's cards as the form opened, and what its adds have done since,
  // null before the first. Names that are no card take a second add: the
  // list's cards say what both did, and undo both.
  const [before] = useState(() => list?.ids ?? null);
  const [done, setDone] = useState<Done | null>(null);
  // While the cards are being saved, so a second tap on Add does nothing
  const [saving, setSaving] = useState(false);

  // The cards to add: the names entered, narrowed by the filters, or
  // every card the filters pass when there are none. No format is chosen
  // at first, so a pasted decklist comes in whole.
  const [text, setText] = useState('');
  const [filters, setFilters] = useState(() => newFilters(null));

  // The search file: every card's name and what the filters look at, and the sets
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
  const name = list?.name ?? (newName || suggested || DEFAULT_LIST_NAME);

  // The cards Add would add, while the card list shows them; null the
  // rest of the time
  const seen = useSeenCards(loaded, search.rows);

  /** Ends naming a new list; a blank name, or one another list has, leaves it as it was */
  function rename(typed: string) {
    setRenaming(null);
    setNewName((before) => newNameFrom(typed, lists) ?? before);
  }

  /**
   * The list to add to: this one, or a new one with the name in the
   * title. A name still in the field counts too: a tap on Add ends the
   * field, but Add may act before the screen sees that.
   */
  function addingTo(): CustomList {
    const typed = renaming === null ? null : newNameFrom(renaming, lists);
    return list ?? newList(typed ?? name, lists);
  }

  /** On to the list's cards, saying what was added */
  function leave(id: string, { added, already, leftOut }: Done) {
    onAdded({ id, what: addedWords(added, already, leftOut), before });
  }

  async function add() {
    if (picked === null || saving) return;
    const { list: to, added, already } = addIds(addingTo(), picked.ids);
    const leftOut = picked.leftOut.length;
    const what = addedWords(added, already, leftOut);
    const { unknown } = picked;
    // None of the names was a card to add: nothing to save, and a new
    // list is not made at all
    if (picked.ids.length === 0) {
      setResult({ what, unknown, saveFailed: false });
      return;
    }
    // A new list is this screen's from now on; if it can't be saved, it
    // is gone again, and this screen is a new list's
    setListId(to.id);
    setSaving(true);
    const saved = added === 0 || (await onSave(to));
    setSaving(false);
    if (saved) {
      const doneNow = {
        added: (done?.added ?? 0) + added,
        already: (done?.already ?? 0) + already,
        leftOut: (done?.leftOut ?? 0) + leftOut,
      };
      if (unknown.length === 0) {
        leave(to.id, doneNow);
        return;
      }
      setDone(doneNow);
      // The names still to fix stay in the box, the others are in the list
      setText(unknown.join('\n'));
    }
    setResult({ what, unknown, saveFailed: !saved });
  }

  // Shown in the form's place rather than as a screen of App's, so the
  // names entered, the filters and the rest of the form are still here
  // when the player comes back
  if (seen.ids !== null) {
    return (
      <CardList
        title={`Cards to add to ${name}`}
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
          title={list === null ? name : `Add to ${name}`}
          suggested={list === null && newName === ''}
          onBack={() => {
            if (list !== null && done !== null) leave(list.id, done);
            else onBack(list?.id ?? null);
          }}
          slides
          field={
            list !== null || renaming === null ? null : (
              <NameField
                value={renaming}
                // The name it gets if left blank
                placeholder={suggested ?? undefined}
                taken={nameTaken(lists, renaming)}
                onChange={setRenaming}
                onDone={rename}
                // A new list has no name to go back to, so leaving its
                // field any way at all keeps what was typed: a tap on the
                // filters or Add mustn't lose it
                onCancel={() => rename(renaming)}
              />
            )
          }
          end={
            // A list made already is renamed and deleted where its cards are
            list === null && renaming === null ? (
              <ListMenu name={name} onRename={() => setRenaming(newName)} />
            ) : null
          }
        />
      </header>

      <CardsField
        text={text}
        names={suggestFrom}
        byName={byName}
        inList={list?.ids ?? NO_IDS}
        onChange={setText}
      />

      <FilterFields
        formats={formats}
        sets={search.sets}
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
          disabled={saving || picked === null || (picked.ids.length === 0 && names.length === 0)}
          onClick={() => void add()}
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

      {result !== null && <AddResult {...result} />}
    </main>
  );
}

/**
 * The search file's rows, for the names entered to be found in and the
 * filters to match in, and its sets, for the filter by set: loaded as the
 * screen opens, and kept while it is open
 */
function useSearchRows(): {
  rows: SearchRow[] | null;
  sets: SearchSet[] | null;
  failed: boolean;
} {
  const [file, setFile] = useState<SearchFile | null>(null);
  const [failed, setFailed] = useState(false);
  // Runs once
  useEffect(() => {
    // Not after the screen has closed
    let closed = false;
    loadSearchFile()
      .then((loaded) => {
        if (!closed) setFile(loaded);
      })
      .catch(() => {
        if (!closed) setFailed(true);
      });
    return () => {
      closed = true;
    };
  }, []);
  return { rows: file?.cards ?? null, sets: file?.sets ?? null, failed };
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

function AddResult({ what, unknown, saveFailed }: Result) {
  return (
    <section className="add-result" role="status">
      {saveFailed ? (
        <p>
          <strong>Couldn't save the list:</strong> this device's storage for the app is full.
        </p>
      ) : (
        <p>{what}</p>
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
