import { useState } from 'react';

import FilterFields, { enoughToLearn, useMatchCount } from '../components/FilterFields';
import { newListId } from '../lib/customLists';
import { describe, type FilterList, newFilters, type SavedList } from '../lib/filterLists';

interface NewFilterListProps {
  /** The formats a list can take its cards from */
  formats: string[];
  /** The format its cards come from at first: the one chosen now, if any */
  startFormat: string | null;
  /** Saves the new list; false when the device couldn't */
  onSave: (list: SavedList) => boolean;
  onOpen: (id: string) => void;
  onBack: () => void;
}

/** Making a list from filters: cards picked by their colors, types and mana value */
export default function NewFilterList({
  formats,
  startFormat,
  onSave,
  onOpen,
  onBack,
}: NewFilterListProps) {
  const [filters, setFilters] = useState(() => newFilters(startFormat ?? formats[0] ?? null));
  const [name, setName] = useState('');
  const count = useMatchCount(filters);
  const [saveFailed, setSaveFailed] = useState(false);

  function make() {
    const list: FilterList = { id: newListId(), name: name.trim() || describe(filters), filters };
    if (!onSave(list)) {
      setSaveFailed(true);
      return;
    }
    onOpen(list.id);
  }

  return (
    <main className="form-screen">
      <header>
        <button className="link" onClick={onBack}>
          ← Back
        </button>
        <h1>New list from filters</h1>
        <p>
          Cards by what they are. Choosing none of the colors, types or mana values takes them all.
        </p>
      </header>

      <label>
        Name
        <input
          value={name}
          placeholder={describe(filters)}
          onChange={(event) => setName(event.target.value)}
        />
      </label>

      <FilterFields formats={formats} filters={filters} onChange={setFilters} count={count} />

      <button className="primary" disabled={!enoughToLearn(count.found)} onClick={make}>
        Make list
      </button>

      {saveFailed && (
        <p role="status">
          <strong>Couldn't save the list:</strong> this device's storage for the app is full.
        </p>
      )}
    </main>
  );
}
