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

import { useMemo, useState } from 'react';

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
import './TypeLineFields.css';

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
            {/* A component of its own, so what is typed starts empty each
                time the list opens */}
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
 * The box, and a row for each word the field can still add: the field's
 * words first, ticked, then the others on the cards they and the other
 * filters leave, the most cards first, each with how many it would
 * leave. A word on none of those cards shows only as its letters are
 * typed, dimmed, so the player sees why it isn't offered.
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
  const [typed, setTyped] = useState('');
  const line = filters.typeLines[field];
  // Counted again at each tap, here or in another filter: some 0.05 s
  const counted = useMemo(
    () => (rows === null ? null : typeLineWordCounts(rows, filters, field)),
    [rows, filters, field],
  );
  const chosen = (word: string) => line.some((each) => each.word === word);
  const count = (word: string) => counted?.counts.get(word) ?? 0;
  const others = all?.filter(({ word }) => !chosen(word)) ?? [];
  // A copy sorted: toSorted is missing before iOS 16. Kept in the order
  // of all, the most cards overall first, among words of the same count.
  const offered = others
    .filter(({ word }) => count(word) > 0)
    .sort((a, b) => count(b.word) - count(a.word));
  const shownChosen = findTypeLineWords(line, typed);
  const shownOffered = findTypeLineWords(offered, typed);
  const shownNone =
    typed.trim() === ''
      ? []
      : findTypeLineWords(
          others.filter(({ word }) => count(word) === 0),
          typed,
        );
  const nothing = shownChosen.length + shownOffered.length + shownNone.length === 0;

  function tap(tapped: TypeLineWord) {
    // Once a word is picked, the box is ready for the next one's letters
    if (!chosen(tapped.word)) setTyped('');
    onChange(toggleTypeLineWord(line, tapped));
  }

  return (
    <>
      <div className="find-type-line-word">
        <input
          type="search"
          value={typed}
          placeholder="Find a word"
          aria-label="Find a word of the type line"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      {(all === null || counted === null) && <p className="dropdown-hint">Loading…</p>}
      {/* The other filters changed since the words were chosen */}
      {counted !== null && line.length > 0 && counted.cards === 0 && (
        <p className="dropdown-hint">No card has all these words with the other filters</p>
      )}
      {counted !== null && nothing && typed.trim() !== '' && (
        <p className="dropdown-hint">No word of a type line starts with “{typed.trim()}”</p>
      )}
      {shownChosen.map((each) => (
        <button key={each.word} aria-pressed="true" className="chosen" onClick={() => tap(each)}>
          <span className="mark" aria-hidden="true">
            ✓
          </span>
          {each.word}
        </button>
      ))}
      {shownOffered.map((each) => (
        <button key={each.word} aria-pressed="false" onClick={() => tap(each)}>
          <span className="mark" aria-hidden="true" />
          {each.word}
          <span className="word-count">{count(each.word).toLocaleString()}</span>
        </button>
      ))}
      {shownNone.map((each) => (
        <button key={each.word} aria-pressed="false" disabled>
          <span className="mark" aria-hidden="true" />
          {each.word}
          <span className="word-count">no cards</span>
        </button>
      ))}
    </>
  );
}
