// The type lines a list's edit screen adds cards by: a field for each,
// whose words a card must all have (besides the card types the Types
// filter has): Legendary, Elf, Equipment, Aura, Forest… "+ Or", across
// from the first field's name, adds another field at the end, for cards
// that have its words instead: Elf, or Goblin
// (see TypeLineChoice in filters.ts). Each field is a dropdown like the
// other filters', but with some 480 words to choose from, a box at the
// top of its list narrows them as the player types ("gob" finds
// Goblin). Its list offers only the words that still leave cards with
// the other filters, each with how many. Each word is only chosen,
// never left out.

import { useMemo } from 'react';

import {
  type Filters,
  findTypeLineWords,
  type TypeLineWord,
  toggleTypeLineWord,
  typeLineWordCounts,
  typeLineWords,
} from '../lib/filters';
import { type SearchRow } from '../lib/search';
import { Dropdown } from './Dropdown';
import FindRows from './FindRows';

export default function TypeLineFields({
  all,
  rows,
  filters,
  onChange,
}: {
  /** Every word, the most cards first; null while the search file loads */
  all: readonly TypeLineWord[] | null;
  /** The search file's rows, where a field counts the words it can add; null while it loads */
  rows: readonly SearchRow[] | null;
  /** All of them: the others narrow the words a field offers */
  filters: Filters;
  onChange: (typeLines: TypeLineWord[][]) => void;
}) {
  const { typeLines } = filters;
  // Only once the last field has words: another empty one would add nothing
  const canAdd = typeLines[typeLines.length - 1].length > 0;
  return (
    <>
      {typeLines.map((line, at) => {
        const words = typeLineWords(line);
        const extra = at > 0;
        return (
          // By place: a field's open list closes anyway when another's
          // Remove is tapped
          <Dropdown
            key={at}
            name={extra ? 'Or type line' : 'Type line'}
            // An extra field with no word yet is left out of the filters
            summary={words || (extra ? 'Choose words' : 'Any')}
            dim={extra && words === ''}
            action={
              extra ? (
                <button
                  className="link"
                  aria-label={`Remove the type line ${words || 'with no words'}`}
                  onClick={() => onChange(typeLines.filter((_, each) => each !== at))}
                >
                  Remove
                </button>
              ) : canAdd ? (
                <button className="link" onClick={() => onChange([...typeLines, []])}>
                  + Or
                </button>
              ) : undefined
            }
          >
            {/* Made anew each time the list opens, so what is typed
                starts empty (see FindRows) */}
            {() => (
              <WordRows
                all={all}
                rows={rows}
                filters={filters}
                field={at}
                onChange={(changed) =>
                  onChange(typeLines.map((each, place) => (place === at ? changed : each)))
                }
              />
            )}
          </Dropdown>
        );
      })}
    </>
  );
}

/**
 * The box, and a row for each word the field can still add (see
 * FindRows): the field's words first, ticked, then the others on the
 * cards they and the other filters leave, the most cards first, each
 * with how many it would leave
 */
function WordRows({
  all,
  rows,
  filters,
  field,
  onChange,
}: {
  all: readonly TypeLineWord[] | null;
  rows: readonly SearchRow[] | null;
  filters: Filters;
  /** Which of the type lines, by place */
  field: number;
  onChange: (line: TypeLineWord[]) => void;
}) {
  const line = filters.typeLines[field];
  // Counted again at each tap, here or in another filter: some 0.05 s
  const counted = useMemo(
    () => (rows === null ? null : typeLineWordCounts(rows, filters, field)),
    [rows, filters, field],
  );
  const chosen = (word: string) => line.some((each) => each.word === word);
  const count = ({ word }: TypeLineWord) => counted?.counts.get(word) ?? 0;
  const others = all?.filter(({ word }) => !chosen(word)) ?? [];
  // A copy sorted: toSorted is missing before iOS 16. Kept in the order
  // of all, the most cards overall first, among words of the same count.
  const offered = others.filter((each) => count(each) > 0).sort((a, b) => count(b) - count(a));
  return (
    <FindRows
      chosen={line}
      offered={offered}
      none={others.filter((each) => count(each) === 0)}
      find={findTypeLineWords}
      label={({ word }) => word}
      count={count}
      onTap={(tapped) => onChange(toggleTypeLineWord(line, tapped))}
      placeholder="Find a word"
      boxLabel="Find a word of the type line"
      loading={all === null || counted === null}
      noCards={
        line.length > 0 && counted?.cards === 0
          ? 'No card has all these words with the other filters'
          : null
      }
      notFound={(typed) => `No word of a type line starts with “${typed}”`}
    />
  );
}
