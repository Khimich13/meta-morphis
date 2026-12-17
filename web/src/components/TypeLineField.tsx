// The type line's words a list's edit screen adds cards by, besides the
// card types the Types filter has: Legendary, Elf, Equipment, Aura,
// Forest… A dropdown like the other filters', but with some 480 words to
// choose from, a box at the top of its list narrows them as the player
// types ("gob" finds Goblin). Each word is only chosen, never left out;
// with two subtypes chosen, a switch joins them by "or" or "and" (see
// TypeLineChoice in filters.ts).

import { useId, useState } from 'react';

import {
  findTypeLineWords,
  type TypeLineChoice,
  type TypeLineWord,
  toggleTypeLineWord,
  typeLineSummary,
} from '../lib/filters';
import { Dropdown } from './Dropdown';
import './TypeLineField.css';

interface TypeLineFieldProps {
  /** Every word, the most cards first; null while the search file loads */
  all: readonly TypeLineWord[] | null;
  choice: TypeLineChoice;
  onChange: (choice: TypeLineChoice) => void;
}

export default function TypeLineField(props: TypeLineFieldProps) {
  return (
    <Dropdown name="Type line" summary={typeLineSummary(props.choice)}>
      {/* A component of its own, so what is typed starts empty each
          time the list opens */}
      {() => <WordRows {...props} />}
    </Dropdown>
  );
}

/** The box, the switch, and a row for each word the box finds, ticked when chosen */
function WordRows({ all, choice, onChange }: TypeLineFieldProps) {
  const [typed, setTyped] = useState('');
  const id = useId();
  const chosen = (word: string) =>
    choice.supertypes.includes(word) || choice.subtypes.includes(word);
  // The words chosen when the list opened come first, then the rest.
  // Kept so while it is open: a row ticked or unticked stays under the
  // finger rather than jumping to the top.
  const [first] = useState(() => all?.filter(({ word }) => chosen(word)) ?? []);
  const ordered = all === null ? [] : [...first, ...all.filter((each) => !first.includes(each))];
  const found = findTypeLineWords(ordered, typed);

  function tap(tapped: TypeLineWord) {
    // Once a word is picked, the box is ready for the next one's letters
    if (!chosen(tapped.word)) setTyped('');
    onChange(toggleTypeLineWord(choice, tapped));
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
        {/* Only once it makes a difference: with one subtype, "or"
            and "and" take the same cards */}
        {choice.subtypes.length >= 2 && (
          <div className="join-subtypes" role="group" aria-labelledby={id}>
            <span id={id}>Join the subtypes with</span>
            {[false, true].map((every) => (
              <button
                key={String(every)}
                aria-pressed={choice.everySubtype === every}
                className={choice.everySubtype === every ? 'chosen' : undefined}
                onClick={() => onChange({ ...choice, everySubtype: every })}
              >
                {every ? 'and' : 'or'}
              </button>
            ))}
          </div>
        )}
      </div>
      {all === null && <p className="dropdown-hint">Loading…</p>}
      {all !== null && found.length === 0 && (
        <p className="dropdown-hint">No word of a type line starts with “{typed.trim()}”</p>
      )}
      {found.map((each) => {
        const on = chosen(each.word);
        return (
          <button
            key={each.word}
            aria-pressed={on}
            className={on ? 'chosen' : undefined}
            onClick={() => tap(each)}
          >
            <span className="mark" aria-hidden="true">
              {on ? '✓' : ''}
            </span>
            {each.word}
          </button>
        );
      })}
    </>
  );
}
