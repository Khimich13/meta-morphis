// The filters Add cards adds cards by, and how many cards they match.

import { useState } from 'react';

import { cardCount, formatLabel } from '../lib/cards';
import { type Filters, MANA_VALUES, type Source, SOURCES } from '../lib/filters';
import { ColorToggles, Toggles, TypeToggles } from './Toggles';
import './FilterFields.css';

/** How many cards the filters match, as the player changes them */
export interface MatchCount {
  /** Null while the search file loads */
  found: number | null;
  /** The search file couldn't be loaded */
  failed: boolean;
}

const SOURCE_LABELS: Record<Source, string> = {
  legal: 'Legal in a format',
  every: 'Every card',
};

interface FilterFieldsProps {
  /** The formats filters can take cards from */
  formats: string[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  count: MatchCount;
}

export default function FilterFields({ formats, filters, onChange, count }: FilterFieldsProps) {
  // The format chosen last, which a format's cards take again after
  // every card: the one the filters started with, or the first one
  const [lastFormat, setLastFormat] = useState(filters.format);
  const format = filters.format ?? lastFormat ?? formats[0] ?? null;
  // The format chosen shows as chosen even when the formats offered
  // don't have it: they may not have loaded yet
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

      <ColorToggles
        chosen={filters.colors}
        onChange={(colors) => onChange({ ...filters, colors })}
      />

      <TypeToggles choice={filters} onChange={(types) => onChange({ ...filters, ...types })} />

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

/** "238 cards" */
function Found({ count: { found, failed } }: { count: MatchCount }) {
  if (failed) return <>Couldn't load the cards to count. Check the connection and try again.</>;
  if (found === null) return <>Counting cards…</>;
  return <>{cardCount(found)}</>;
}
