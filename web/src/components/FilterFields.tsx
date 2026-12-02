// The filters of a list made from filters, and how many cards they
// match: on the screen that makes one, and on Edit list for one.

import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { formatLabel } from '../lib/cards';
import {
  COLOR_NAMES,
  COLORS,
  FILTER_LIST_SIZE,
  type Filters,
  MANA_VALUES,
  matchCount,
  type Source,
  SOURCES,
  toggle,
  TYPES,
} from '../lib/filterLists';
import { symbolUrl } from '../lib/manaCost';
import { OPTION_COUNT } from '../lib/questionKinds';
import { loadSearchFile, type SearchRow } from '../lib/search';
import './FilterFields.css';

/** How many cards the filters match, as the player changes them */
export interface MatchCount {
  /** Null while the search file loads */
  found: number | null;
  /** The search file couldn't be loaded */
  failed: boolean;
}

/**
 * Loads the search file when the screen opens, and counts the cards the
 * filters match each time they change
 */
export function useMatchCount(filters: Filters): MatchCount {
  const [rows, setRows] = useState<SearchRow[] | null>(null);
  const [failed, setFailed] = useState(false);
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
  const found = useMemo(() => (rows === null ? null : matchCount(rows, filters)), [rows, filters]);
  return { found, failed };
}

/** Whether a list of that many cards can be learned: a question needs as many as it has answers */
export function enoughToLearn(found: number | null): boolean {
  return found !== null && found >= OPTION_COUNT;
}

const SOURCE_LABELS: Record<Source, string> = {
  meta: 'Played in a format',
  legal: 'Legal in a format',
  every: 'Every card',
};

/** "creature" as its button shows it: "Creature" */
function typeLabel(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

interface FilterFieldsProps {
  /** The formats a list can take its cards from */
  formats: string[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  count: MatchCount;
}

export default function FilterFields({ formats, filters, onChange, count }: FilterFieldsProps) {
  // The format chosen last, which a format's cards take again after
  // every card: the list's, or the first one
  const [lastFormat, setLastFormat] = useState(filters.format);
  const format = filters.format ?? lastFormat ?? formats[0] ?? null;
  // A format the list has that the app no longer offers still shows as chosen
  const shownFormats =
    filters.format === null || formats.includes(filters.format)
      ? formats
      : [filters.format, ...formats];

  function chooseSource(source: Source) {
    onChange({ ...filters, source, format: source === 'every' ? null : format });
  }

  function chooseFormat(chosen: string) {
    setLastFormat(chosen);
    onChange({ ...filters, format: chosen });
  }

  return (
    <>
      <label>
        Cards
        <select
          value={filters.source}
          onChange={(event) => chooseSource(event.target.value as Source)}
        >
          {SOURCES.map((source) => (
            <option key={source} value={source} disabled={source !== 'every' && format === null}>
              {SOURCE_LABELS[source]}
            </option>
          ))}
        </select>
      </label>

      {filters.format !== null && (
        <label>
          Format
          <select value={filters.format} onChange={(event) => chooseFormat(event.target.value)}>
            {shownFormats.map((each) => (
              <option key={each} value={each}>
                {formatLabel(each)}
              </option>
            ))}
          </select>
        </label>
      )}

      <Toggles
        legend="Colors"
        className="color-toggles"
        values={COLORS}
        chosen={filters.colors}
        onChange={(colors) => onChange({ ...filters, colors })}
        show={(color) => (
          <img
            src={symbolUrl(color)}
            alt={COLOR_NAMES[color]}
            title={COLOR_NAMES[color]}
            // Lets the saved copy of the picture be used, as for card pictures
            crossOrigin="anonymous"
          />
        )}
      />

      <Toggles
        legend="Types"
        values={TYPES}
        chosen={filters.types}
        onChange={(types) => onChange({ ...filters, types })}
        show={typeLabel}
      />

      <Toggles
        legend="Mana value"
        className="mana-value-toggles"
        values={MANA_VALUES}
        chosen={filters.manaValues}
        onChange={(manaValues) => onChange({ ...filters, manaValues })}
        show={(value) => (value === MANA_VALUES.at(-1) ? `${value}+` : value)}
      />

      <p className="found" role="status">
        <Found count={count} />
      </p>
    </>
  );
}

/** A row of buttons, each on or off: the colors, the types or the mana values */
function Toggles<T extends string | number>({
  legend,
  className = '',
  values,
  chosen,
  onChange,
  show,
}: {
  legend: string;
  className?: string;
  values: readonly T[];
  chosen: readonly T[];
  onChange: (chosen: T[]) => void;
  show: (value: T) => ReactNode;
}) {
  return (
    <fieldset className={`toggles ${className}`}>
      <legend>{legend}</legend>
      <div>
        {values.map((value) => (
          <button
            key={value}
            aria-pressed={chosen.includes(value)}
            onClick={() => onChange(toggle(values, chosen, value))}
          >
            {show(value)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** "238 cards · the list takes the 50 most played" */
function Found({ count: { found, failed } }: { count: MatchCount }) {
  if (failed) return <>Couldn't load the cards to count. Check the connection and try again.</>;
  if (found === null) return <>Counting cards…</>;
  const cards = `${found.toLocaleString()} ${found === 1 ? 'card' : 'cards'}`;
  if (!enoughToLearn(found)) return <>{`${cards}: a lesson needs at least ${OPTION_COUNT}`}</>;
  if (found > FILTER_LIST_SIZE) {
    return <>{`${cards} · the list takes the ${FILTER_LIST_SIZE} most played`}</>;
  }
  return <>{cards}</>;
}
