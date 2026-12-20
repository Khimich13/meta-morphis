// A list's Cards box, on its edit screen: one card a line, or a pasted
// decklist. While a name is being typed, the full names it could be show
// in a list under the box; a tap on one puts it in the line.

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { lineAt, type NameIndex, suggestNames, takenIds, withName } from '../lib/nameSuggestions';
import { type SearchRow } from '../lib/search';
import './CardsField.css';

/** Scrolls the box down to the caret's line when it is below what the box
 * shows. Typing does that by itself, but setting the caret doesn't: a
 * name picked on the last line starts a new line under it, which stayed
 * out of sight once the box was full */
function showCaret(field: HTMLTextAreaElement, at: number) {
  // A hidden copy of the box, as wide, with no height of its own: its
  // scroll height is that of the text in it. Holding all the text, then the
  // text up to the caret, the difference is how far the lines after the
  // caret's line reach below it; the box's own scroll height less that is
  // where the caret's line ends, whatever padding each browser counts
  const copy = field.cloneNode() as HTMLTextAreaElement;
  copy.tabIndex = -1;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    position: 'absolute',
    visibility: 'hidden',
    width: `${field.offsetWidth}px`,
    height: '0',
    minHeight: '0',
  });
  field.after(copy);
  copy.value = field.value;
  const all = copy.scrollHeight;
  copy.value = field.value.slice(0, at);
  const upToCaret = copy.scrollHeight;
  copy.remove();
  // The line goes to the box's lower edge, its bottom padding out of view
  // under it: where Safari puts the line being typed on. Showing the
  // padding too, the box jumped back to there at the first letter typed
  const padding = parseFloat(getComputedStyle(field).paddingBottom);
  const lineEnd = field.scrollHeight - (all - upToCaret) - padding;
  if (lineEnd > field.scrollTop + field.clientHeight) {
    field.scrollTop = lineEnd - field.clientHeight;
  }
}

export default function CardsField({
  text,
  names,
  byName,
  inList,
  onChange,
}: {
  text: string;
  /** Every card's name; null until the search file has come in */
  names: NameIndex | null;
  /** The search file's rows by name (rowsByName), for the cards on other lines */
  byName: ReadonlyMap<string, SearchRow> | null;
  /** The oracle ids of the list's own cards, never suggested */
  inList: readonly string[];
  onChange: (text: string) => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  // Where the caret is while the box is being typed in; null when it
  // isn't, or a run of text is selected, or Escape put the list away
  const [caret, setCaret] = useState<number | null>(null);
  // A finger or mouse is down on the list: the box losing focus to it
  // then doesn't close the list before the tap has picked a name
  const pressing = useRef(false);
  // Where the caret goes once a name picked is in the box
  const placeCaret = useRef<number | null>(null);

  const line = caret === null ? null : lineAt(text, caret);
  // Looked for again each time the box changes: about a millisecond
  // Cards entered already, on another line or in the list, aren't suggested
  const suggested =
    names === null || byName === null || line === null
      ? []
      : suggestNames(names, line.name, takenIds(text, line, byName, inList));
  const shown = suggested.length > 0;

  /** Follows the caret as the player types, taps or moves it */
  function follow(field: HTMLTextAreaElement) {
    setCaret(field.selectionStart === field.selectionEnd ? field.selectionStart : null);
  }

  function pick(name: string) {
    pressing.current = false;
    if (line === null) return;
    const picked = withName(text, line, name);
    placeCaret.current = picked.caret;
    setCaret(picked.caret);
    onChange(picked.text);
  }

  // Once the name picked is in the box: the caret after it, and the box
  // focused, in case the tap took its focus away (the keyboard stays up
  // or comes back for the next name)
  useLayoutEffect(() => {
    const field = box.current;
    const at = placeCaret.current;
    if (field === null || at === null) return;
    placeCaret.current = null;
    field.focus();
    field.setSelectionRange(at, at);
    showCaret(field, at);
    // Back to where the names start: typing a long one scrolled the box
    // sideways (its lines don't wrap, see CardsField.css)
    field.scrollLeft = 0;
  }, [text]);

  // A tap anywhere else closes the list, as it does a dropdown's: in
  // case the box lost its focus to a press on the list that picked
  // nothing, the box's own blur having let the list be
  useEffect(() => {
    if (!shown) return;
    const closeOutside = (event: PointerEvent) => {
      if (!field.current?.contains(event.target as Node)) setCaret(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [shown]);

  // No taller than the room above the phone's keyboard (the part of the
  // screen still seen, visualViewport): past it, the rows scroll
  useLayoutEffect(() => {
    const shownList = list.current;
    const seen = window.visualViewport;
    if (!shown || shownList === null) return;
    const fit = () => {
      const bottom = seen === null ? innerHeight : seen.offsetTop + seen.height;
      const room = bottom - shownList.getBoundingClientRect().top - 8;
      // Two rows at least, even under the keyboard: the page can scroll to them
      shownList.style.maxHeight = `${Math.max(room, 88)}px`;
    };
    fit();
    seen?.addEventListener('resize', fit);
    return () => seen?.removeEventListener('resize', fit);
  }, [shown]);

  return (
    <div className="cards-field" ref={field}>
      {/* No hint above the box: the placeholder says one card a line or a
          decklist, and with the box empty the Add button counts every card
          the filters match. No example cards in it: they could pass for
          cards already entered, above an Add that counts thousands */}
      <label>
        Cards
        <textarea
          ref={box}
          value={text}
          rows={5}
          placeholder="One card a line, or paste a whole decklist"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-controls={shown ? id : undefined}
          aria-expanded={shown}
          onChange={(event) => {
            const { value, selectionStart: at } = event.target;
            onChange(value);
            follow(event.target);
            // On a new line: the browser scrolls back from a long name only
            // until the caret shows, its left padding still out of view
            if (at === 0 || value[at - 1] === '\n') event.target.scrollLeft = 0;
          }}
          onSelect={(event) => follow(event.currentTarget)}
          onBlur={(event) => {
            if (pressing.current) return;
            setCaret(null);
            // Left scrolled to a long name's end, the box would hide where
            // the names start
            event.currentTarget.scrollLeft = 0;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && shown) {
              event.preventDefault();
              setCaret(null);
            }
          }}
        />
      </label>
      {shown && (
        <ul
          ref={list}
          id={id}
          className="name-suggestions"
          aria-label="Cards it could be"
          onPointerDown={() => {
            pressing.current = true;
          }}
          // A mouse's press would take the box's focus: kept, so the
          // caret stays where the name goes
          onMouseDown={(event) => event.preventDefault()}
          // Scrolled rather than tapped: the list closes if the box has
          // lost its focus meanwhile
          onPointerCancel={() => {
            pressing.current = false;
            if (document.activeElement !== box.current) setCaret(null);
          }}
        >
          {suggested.map((name) => (
            <li key={name}>
              <button type="button" onClick={() => pick(name)}>
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
