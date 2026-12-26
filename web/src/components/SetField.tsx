// The sets a list's edit screen adds cards from: a card shows when it was
// printed in any of those chosen, reprints too (see SetChoice in
// filters.ts). A dropdown like the type line's, as there are some 340
// sets: a box at the top of its list narrows them by name or code
// ("dusk", "blb"), and it offers only the sets with cards that pass the
// other filters, each with how many: the expansions and core sets first,
// then the others (Commander decks, Masters, Secret Lair...), each newest
// first, as the search file has them. But a set's Commander decks and
// bonus sheet (Strixhaven's Mystical Archive) come right after it, a
// bracket joining them. Each row shows the set's code too.

import { useMemo } from 'react';

import {
  type Filters,
  findSets,
  releasePlaces,
  setCounts,
  setLabel,
  setsSummary,
  toggleSet,
} from '../lib/filters';
import { type SearchRow, type SearchSet } from '../lib/search';
import { Dropdown } from './Dropdown';
import FindRows from './FindRows';

export default function SetField({
  all,
  rows,
  filters,
  onChange,
}: {
  /** Every set some card was printed in, the regular ones first; null while the search file loads */
  all: readonly SearchSet[] | null;
  /** The search file's rows, where each set's cards are counted; null while it loads */
  rows: readonly SearchRow[] | null;
  /** All of them: the others narrow the sets offered */
  filters: Filters;
  onChange: (sets: SearchSet[]) => void;
}) {
  return (
    <Dropdown name="Sets" summary={setsSummary(filters.sets)}>
      {/* Made anew each time the list opens, so what is typed starts
          empty (see FindRows) */}
      {() => <SetRows all={all} rows={rows} filters={filters} onChange={onChange} />}
    </Dropdown>
  );
}

/**
 * The box, and a row for each set (see FindRows): those chosen first,
 * ticked, then the others with cards that pass the other filters, in
 * the search file's order, each with how many
 */
function SetRows({
  all,
  rows,
  filters,
  onChange,
}: {
  all: readonly SearchSet[] | null;
  rows: readonly SearchRow[] | null;
  filters: Filters;
  onChange: (sets: SearchSet[]) => void;
}) {
  const { sets } = filters;
  // Counted again at each tap, here or in another filter
  const counts = useMemo(() => (rows === null ? null : setCounts(rows, filters)), [rows, filters]);
  const count = ({ code }: SearchSet) => counts?.get(code) ?? 0;
  const others = all?.filter((set) => !sets.some(({ code }) => code === set.code)) ?? [];
  return (
    <FindRows
      chosen={sets}
      offered={others.filter((set) => count(set) > 0)}
      none={others.filter((set) => count(set) === 0)}
      find={findSets}
      label={setLabel}
      count={count}
      places={releasePlaces}
      onTap={(tapped) => {
        if (all !== null) onChange(toggleSet(all, sets, tapped));
      }}
      placeholder="Find a set"
      boxLabel="Find a set"
      loading={all === null || counts === null}
      noCards={
        sets.length > 0 && sets.every((set) => count(set) === 0)
          ? 'No card of these sets passes the other filters'
          : null
      }
      notFound={(typed) => `No set matches “${typed}”`}
    />
  );
}
