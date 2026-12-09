// A field that shows what is chosen and opens a list over the screen to
// choose from: the meta list's format and size (PickOne), the mana values
// (PickSome), and the formats, colors and types filters choose or leave
// out (FormatToggles, ColorToggles, TypeToggles). Not the phone's own
// picker: on an iPhone it rolls up from the screen's bottom, far from
// the field, and can't leave a type out, so the filters would be chosen
// in different ways.

import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { toggle } from '../lib/filters';
import { prefersLessMotion } from '../lib/motion';
import './Dropdown.css';

/**
 * The field, with its name above it. A tap opens a list over the field
 * and down from it, its first row the field as it was. Closes on a tap
 * on that first row or anywhere else, and on Escape.
 */
export function Dropdown({
  name,
  summary,
  dim = false,
  children,
}: {
  name: string;
  /** What is chosen, as the field shows it */
  summary: string;
  /** The summary says nothing is chosen yet: dimmed */
  dim?: boolean;
  /** The list's rows, given a way to close it */
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const dropdown = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!dropdown.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  // Before the list is first drawn: as tall as it can be without
  // passing the screen's bottom (and the room kept clear there, see
  // App.css), so the page never scrolls; the rows scroll inside it when
  // they don't all fit. Then it unrolls down from the field.
  useLayoutEffect(() => {
    const shown = list.current;
    const field = anchor.current;
    if (!open || !shown || !field) return;
    const room = innerHeight - bottomRoom() - field.getBoundingClientRect().top;
    shown.style.maxHeight = `${room}px`;
    if (prefersLessMotion()) return;
    shown.animate(
      [
        { clipPath: 'inset(0 0 100% 0 round 12px)', opacity: 0.6 },
        { clipPath: 'inset(0 0 0 0 round 12px)', opacity: 1 },
      ],
      { duration: 180, easing: 'ease-out' },
    );
  }, [open]);

  // One line, cut off with "…" when it runs out of room, so a long
  // choice never makes the field taller: the open list's rows show it all
  const summaryClass = dim ? 'dropdown-summary unchosen' : 'dropdown-summary';
  return (
    <div className="dropdown" ref={dropdown}>
      <span id={`${id}-name`}>{name}</span>
      <div className="dropdown-anchor" ref={anchor}>
        <button
          className="dropdown-field"
          aria-labelledby={`${id}-name ${id}-summary`}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          onClick={() => setOpen(!open)}
        >
          <span id={`${id}-summary`} className={summaryClass}>
            {summary}
          </span>
          <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
        {open && (
          // Over the field, from its top edge: its first row is the
          // field as it was, and a tap there closes it as on the field
          <div id={`${id}-list`} className="dropdown-list" ref={list}>
            <button
              className="dropdown-list-head"
              aria-labelledby={`${id}-name ${id}-summary`}
              aria-expanded="true"
              onClick={() => setOpen(false)}
            >
              <span className={summaryClass}>{summary}</span>
              <span aria-hidden="true">▴</span>
            </button>
            <div className="dropdown-rows" role="group" aria-labelledby={`${id}-name`}>
              {children(() => setOpen(false))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A dropdown of which one row is chosen, ticked: say the meta list's
 * format, or how many cards it takes. A tap on a row chooses it and
 * closes the list.
 */
export function PickOne<T extends string | number>({
  name,
  values,
  chosen,
  onChoose,
  show,
  unchosen = 'Choose one',
}: {
  name: string;
  values: readonly T[];
  /** Null when none is chosen yet */
  chosen: T | null;
  onChoose: (value: T) => void;
  show: (value: T) => string;
  /** What the field says while none is chosen */
  unchosen?: string;
}) {
  return (
    <Dropdown name={name} summary={chosen === null ? unchosen : show(chosen)} dim={chosen === null}>
      {(close) =>
        values.map((value) => (
          <button
            key={value}
            aria-pressed={value === chosen}
            className={value === chosen ? 'chosen' : undefined}
            onClick={() => {
              onChoose(value);
              close();
            }}
          >
            <span className="mark" aria-hidden="true">
              {value === chosen ? '✓' : ''}
            </span>
            {show(value)}
          </button>
        ))
      }
    </Dropdown>
  );
}

/**
 * A dropdown of rows each ticked or not: say the mana values. A tap on
 * a row ticks it or takes its tick off, and the list stays open for
 * several.
 */
export function PickSome<T extends string | number>({
  name,
  values,
  chosen,
  onChange,
  summary,
  show,
}: {
  name: string;
  values: readonly T[];
  chosen: readonly T[];
  onChange: (chosen: T[]) => void;
  /** What is chosen, as the field shows it */
  summary: string;
  show: (value: T) => string;
}) {
  return (
    <Dropdown name={name} summary={summary}>
      {() =>
        values.map((value) => {
          const on = chosen.includes(value);
          return (
            <button
              key={value}
              aria-pressed={on}
              className={on ? 'chosen' : undefined}
              onClick={() => onChange(toggle(values, chosen, value))}
            >
              <span className="mark" aria-hidden="true">
                {on ? '✓' : ''}
              </span>
              {show(value)}
            </button>
          );
        })
      }
    </Dropdown>
  );
}

/**
 * How far above the screen's bottom edge the list stops: the room kept
 * clear there on an iPhone's home screen (--bottom-room, see App.css),
 * and a little more
 */
function bottomRoom(): number {
  const kept = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--bottom-room'),
  );
  return (Number.isNaN(kept) ? 0 : kept) + 8;
}
