import { useEffect, useMemo, useState } from 'react';

import FilterFields, { enoughToLearn, useMatchCount } from '../components/FilterFields';
import ScreenTitle from '../components/ScreenTitle';
import { type CustomList, removeCard } from '../lib/customLists';
import {
  describe,
  type FilterList,
  type Filters,
  isFilterList,
  type SavedList,
} from '../lib/filterLists';
import { type LoadedCards } from '../lib/loadedCards';
import { loadSearchFile } from '../lib/search';
import './EditList.css';

interface EditListProps {
  list: SavedList;
  /** Cards' data as loaded so far, where a list of cards finds its cards' names */
  loaded: LoadedCards;
  /** The formats a filter list can take its cards from */
  formats: string[];
  /** Saves the changed list; false when the device couldn't */
  onSave: (list: SavedList) => boolean;
  onDelete: () => void;
  onBack: () => void;
}

/**
 * Renaming one of the player's own lists, taking cards out of a list of
 * cards or changing a filter list's filters, or deleting it
 */
export default function EditList({
  list,
  loaded,
  formats,
  onSave,
  onDelete,
  onBack,
}: EditListProps) {
  // As typed: the list keeps its last name that wasn't blank
  const [name, setName] = useState(list.name);
  const [saveFailed, setSaveFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  function save(changed: SavedList): boolean {
    const saved = onSave(changed);
    setSaveFailed(!saved);
    return saved;
  }

  function rename(typed: string) {
    setName(typed);
    if (typed.trim() !== '') save({ ...list, name: typed.trim() });
  }

  return (
    <main className="form-screen edit-list">
      <header>
        <ScreenTitle title="Edit list" onBack={onBack} />
      </header>

      <label>
        Name
        <input value={name} onChange={(event) => rename(event.target.value)} />
      </label>

      {saveFailed && (
        <p role="status">
          <strong>Couldn't save the change:</strong> this device's storage for the app is full.
        </p>
      )}

      {isFilterList(list) ? (
        <ListFilters
          list={list}
          formats={formats}
          // Back to Home, where the list's new cards load. A name made
          // from its filters, which the player never changed, follows them.
          onSave={(filters) => {
            const named = list.name === describe(list.filters) ? describe(filters) : list.name;
            if (save({ ...list, name: named, filters })) onBack();
          }}
        />
      ) : (
        <ListCards list={list} loaded={loaded} onSave={save} />
      )}

      {/* Asked once more right here, rather than in a pop-up */}
      {deleting ? (
        <div className="delete-confirm" role="group" aria-label="Delete the list">
          <p>Delete {list.name}? What you learned about its cards is kept.</p>
          <button className="danger" onClick={onDelete}>
            Delete
          </button>
          <button onClick={() => setDeleting(false)}>Cancel</button>
        </div>
      ) : (
        <button className="danger-outline" onClick={() => setDeleting(true)}>
          Delete list
        </button>
      )}
    </main>
  );
}

/** A list of cards' cards, each with a button that takes it out */
function ListCards({
  list,
  loaded,
  onSave,
}: {
  list: CustomList;
  loaded: LoadedCards;
  onSave: (list: CustomList) => void;
}) {
  const { names, failed } = useCardNames(list.ids, loaded);
  const count = list.ids.length;
  return (
    <section>
      <h2>
        {count} {count === 1 ? 'card' : 'cards'}
      </h2>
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

/**
 * The names of the list's cards, by oracle id; null while they load.
 * From the cards' data when every card's is at hand, as a list of up to
 * 200 cards has it once Home has opened it; else from the search file,
 * which has every card's name, rather than load thousands of cards'
 * data.
 */
function useCardNames(
  ids: readonly string[],
  loaded: LoadedCards,
): { names: ReadonlyMap<string, string> | null; failed: boolean } {
  const atHand = useMemo(() => loaded.atHand(ids), [ids, loaded]);
  const [searched, setSearched] = useState<ReadonlyMap<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  const search = atHand === null;
  useEffect(() => {
    if (!search) return;
    // Not after the screen has closed
    let closed = false;
    loadSearchFile()
      .then((file) => {
        if (!closed) setSearched(new Map(file.cards.map(([id, name]) => [id, name])));
      })
      .catch(() => {
        if (!closed) setFailed(true);
      });
    return () => {
      closed = true;
    };
  }, [search]);
  const names = useMemo(
    () => (atHand === null ? searched : new Map(atHand.map((card) => [card.oracle_id, card.name]))),
    [atHand, searched],
  );
  return { names, failed };
}

/**
 * A filter list's filters. Saved by a button, not as each is tapped:
 * each save works out the list's cards again and starts saving their
 * pictures for offline use.
 */
function ListFilters({
  list,
  formats,
  onSave,
}: {
  list: FilterList;
  formats: string[];
  onSave: (filters: Filters) => void;
}) {
  const [filters, setFilters] = useState(list.filters);
  const count = useMatchCount(filters);
  const changed = JSON.stringify(filters) !== JSON.stringify(list.filters);
  return (
    <>
      <FilterFields formats={formats} filters={filters} onChange={setFilters} count={count} />
      <button
        className="primary"
        disabled={!changed || !enoughToLearn(count.found)}
        onClick={() => onSave(filters)}
      >
        Save filters
      </button>
    </>
  );
}
