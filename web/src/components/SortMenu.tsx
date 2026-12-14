// The sort button in the card list's bar, in the corner across from
// Back, and the orders it offers, in a menu hanging under it: the order
// shown ticked, a tap on another sorting the list and closing the menu.

import { useEffect, useRef, useState } from 'react';

import { type CardSort, SORT_NAMES } from '../lib/sortCards';
import './SortMenu.css';

/** The orders a list can be shown in, and the one it is */
export interface SortChoice {
  chosen: CardSort;
  choices: readonly CardSort[];
  onChoose: (sort: CardSort) => void;
}

export default function SortMenu({ chosen, choices, onChoose }: SortChoice) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  // While open, a tap anywhere else or Escape closes it
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="sort-menu" ref={menu}>
      <button
        className="sort"
        aria-label={`Sort: ${SORT_NAMES[chosen]}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {/* An arrow up beside an arrow down, drawn rather than a
            character such as ⇅, which each phone's font draws its own way */}
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path
            d="M8 20V4M3.5 8.5 8 4l4.5 4.5M16 4v16m-4.5-4.5L16 20l4.5-4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div className="sort-menu-panel" role="group" aria-label="Sort">
          {choices.map((sort) => (
            <button
              key={sort}
              aria-pressed={sort === chosen}
              className={sort === chosen ? 'chosen' : undefined}
              onClick={() => {
                setOpen(false);
                if (sort !== chosen) onChoose(sort);
              }}
            >
              <span className="mark" aria-hidden="true">
                {sort === chosen ? '✓' : ''}
              </span>
              {SORT_NAMES[sort]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
