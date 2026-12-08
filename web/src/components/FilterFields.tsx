// The filters a list's edit screen adds cards by, and how many cards they match.

import { cardCount, formatLabel } from '../lib/cards';
import { type Filters, MANA_VALUES } from '../lib/filters';
import { ColorToggles, Toggles, TypeToggles } from './Toggles';
import './FilterFields.css';

/** How many cards the filters match, as the player changes them */
export interface MatchCount {
  /** Null while the search file loads */
  found: number | null;
  /** The search file couldn't be loaded */
  failed: boolean;
}

/** The value of the format choice that takes cards legal in any */
const ANY = '';

interface FilterFieldsProps {
  /** The formats filters can take cards from */
  formats: string[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  count: MatchCount;
}

export default function FilterFields({ formats, filters, onChange, count }: FilterFieldsProps) {
  // The format chosen shows as chosen even when the formats offered
  // don't have it: they may not have loaded yet. In the order of the
  // alphabet, to find one in the list quickly.
  // A copy sorted: toSorted is missing before iOS 16.
  const shownFormats = (
    filters.format === null || formats.includes(filters.format)
      ? [...formats]
      : [filters.format, ...formats]
  ).sort((a, b) => formatLabel(a).localeCompare(formatLabel(b)));

  return (
    <>
      <label>
        Format
        <select
          value={filters.format ?? ANY}
          onChange={(event) =>
            onChange({ ...filters, format: event.target.value === ANY ? null : event.target.value })
          }
        >
          <option value={ANY}>Any</option>
          {shownFormats.map((each) => (
            <option key={each} value={each}>
              {formatLabel(each)}
            </option>
          ))}
        </select>
      </label>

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
