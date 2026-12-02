import { useState } from 'react';

import FilterFields, { enoughToLearn, useMatchCount } from '../components/FilterFields';
import { type CustomList, removeCard } from '../lib/customLists';
import {
  describe,
  type FilterList,
  type Filters,
  isFilterList,
  type SavedList,
} from '../lib/filterLists';
import './EditList.css';

interface EditListProps {
  list: SavedList;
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
export default function EditList({ list, formats, onSave, onDelete, onBack }: EditListProps) {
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
        <button className="link" onClick={onBack}>
          ← Back
        </button>
        <h1>Edit list</h1>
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
        <ListCards list={list} onSave={save} />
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
function ListCards({ list, onSave }: { list: CustomList; onSave: (list: CustomList) => void }) {
  const count = list.cards.length;
  return (
    <section>
      <h2>
        {count} {count === 1 ? 'card' : 'cards'}
      </h2>
      <ul>
        {list.cards.map((card) => (
          <li key={card.oracle_id}>
            <span>{card.name}</span>
            <button
              aria-label={`Remove ${card.name}`}
              onClick={() => onSave(removeCard(list, card.oracle_id))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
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
