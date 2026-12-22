// The filters a list's edit screen adds cards by, and how many cards Add would add.

import { cardCount } from '../lib/cards';
import {
  type Filters,
  MANA_VALUES,
  type TypeLineWord,
  manaValueLabel,
  manaValuesSummary,
  RARITIES,
  raritiesSummary,
  rarityLabel,
} from '../lib/filters';
import { type SearchRow, type SearchSet } from '../lib/search';
import { PickSome } from './Dropdown';
import SetField from './SetField';
import { ColorFields, FormatToggles, TypeFields } from './Toggles';
import TypeLineFields from './TypeLineFields';
import './FilterFields.css';

/** How many cards Add would add, as the player changes the names or the filters */
export interface MatchCount {
  /** Null while the search file loads */
  found: number | null;
  /** The search file couldn't be loaded */
  failed: boolean;
}

interface FilterFieldsProps {
  /** The formats filters can take cards from */
  formats: string[];
  /** Every set some card was printed in, the regular ones first; null while the search file loads */
  sets: SearchSet[] | null;
  /** Every word of the type lines but the card types, the most cards first; null while the search file loads */
  typeLineWords: TypeLineWord[] | null;
  /** The search file's rows, where the sets and type line fields count their cards; null while it loads */
  rows: SearchRow[] | null;
  filters: Filters;
  onChange: (filters: Filters) => void;
  count: MatchCount;
}

export default function FilterFields({
  formats,
  sets,
  typeLineWords,
  rows,
  filters,
  onChange,
  count,
}: FilterFieldsProps) {
  return (
    <>
      <FormatToggles
        formats={formats}
        choice={filters}
        onChange={(chosen) => onChange({ ...filters, ...chosen })}
      />

      <SetField
        all={sets}
        rows={rows}
        filters={filters}
        onChange={(chosen) => onChange({ ...filters, sets: chosen })}
      />

      {/* After the sets, as with one chosen it is the rarity there */}
      <PickSome
        name="Rarity"
        values={RARITIES}
        chosen={filters.rarities}
        onChange={(rarities) => onChange({ ...filters, rarities })}
        summary={raritiesSummary(filters.rarities)}
        show={rarityLabel}
      />

      <ColorFields choice={filters} onChange={(colors) => onChange({ ...filters, ...colors })} />

      <TypeFields choice={filters} onChange={(types) => onChange({ ...filters, ...types })} />

      <TypeLineFields
        all={typeLineWords}
        rows={rows}
        filters={filters}
        onChange={(typeLines) => onChange({ ...filters, typeLines })}
      />

      <PickSome
        name="Mana value"
        values={MANA_VALUES}
        chosen={filters.manaValues}
        onChange={(manaValues) => onChange({ ...filters, manaValues })}
        summary={manaValuesSummary(filters.manaValues)}
        show={manaValueLabel}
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
