// Rows of buttons that choose which cards a list takes: by colors in
// the filters a list adds cards by and on the meta list's, and by mana
// value or how many on one of them. Types are a dropdown, TypeToggles.

import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import {
  type CardType,
  COLOR_NAMES,
  type Color,
  COLORS,
  cycleType,
  toggle,
  type TypeChoice,
  TYPES,
  typesSummary,
} from '../lib/filters';
import { symbolUrl } from '../lib/manaCost';
import { prefersLessMotion } from '../lib/motion';
import './Toggles.css';

/** A row of buttons, each on or off: say the mana values */
export function Toggles<T extends string | number>({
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

/** A row of buttons of which one is on: say the format */
export function OneOf<T extends string | number>({
  legend,
  className = '',
  values,
  chosen,
  onChoose,
  show,
}: {
  legend: string;
  className?: string;
  values: readonly T[];
  /** Null when none is chosen yet */
  chosen: T | null;
  onChoose: (value: T) => void;
  show: (value: T) => ReactNode;
}) {
  return (
    <fieldset className={`toggles ${className}`}>
      <legend>{legend}</legend>
      <div>
        {values.map((value) => (
          <button key={value} aria-pressed={value === chosen} onClick={() => onChoose(value)}>
            {show(value)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** The colors, as their mana symbols */
export function ColorToggles({
  chosen,
  onChange,
}: {
  chosen: readonly Color[];
  onChange: (chosen: Color[]) => void;
}) {
  return (
    <Toggles
      legend="Colors"
      className="color-toggles"
      values={COLORS}
      chosen={chosen}
      onChange={onChange}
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
  );
}

/** "creature" as its row shows it: "Creature" */
function typeLabel(type: CardType): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * The card types, in a field like the format's that shows the ones
 * chosen ("Noncreature artifacts"). A tap opens a list over the field
 * and down from it, a row for each type, tapped from neither to chosen
 * (ticked), to left out (red, "Noncreature" as Magic writes it), and
 * back (see cycleType). Not the phone's own picker of several: it can't
 * leave a type out, and is awkward to tap through. Closes on a tap on
 * its first row, which is the field, or anywhere else.
 */
export function TypeToggles({
  choice,
  onChange,
}: {
  choice: TypeChoice;
  onChange: (choice: TypeChoice) => void;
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

  return (
    <div className="type-dropdown" ref={dropdown}>
      <span id={`${id}-name`}>Types</span>
      <div className="type-anchor" ref={anchor}>
        <button
          className="type-field"
          aria-labelledby={`${id}-name ${id}-summary`}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          onClick={() => setOpen(!open)}
        >
          <span id={`${id}-summary`}>{typesSummary(choice)}</span>
          <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
        {open && (
          // Over the field, from its top edge: its first row is the
          // field as it was, and a tap there closes it as on the field
          <div id={`${id}-list`} className="type-list" ref={list}>
            <button
              className="type-list-head"
              aria-labelledby={`${id}-name ${id}-summary`}
              aria-expanded="true"
              onClick={() => setOpen(false)}
            >
              <span>{typesSummary(choice)}</span>
              <span aria-hidden="true">▴</span>
            </button>
            <div className="type-rows" role="group" aria-labelledby={`${id}-name`}>
              <p>Tap again to leave one out</p>
              {TYPES.map((type) => {
                const chosen = choice.types.includes(type);
                const leftOut = choice.typesLeftOut.includes(type);
                return (
                  <button
                    key={type}
                    // Pressed either way: the row's words say which
                    aria-pressed={chosen || leftOut}
                    className={leftOut ? 'left-out' : chosen ? 'chosen' : undefined}
                    onClick={() => onChange(cycleType(choice, type))}
                  >
                    <span className="mark" aria-hidden="true">
                      {leftOut ? '⊘' : chosen ? '✓' : ''}
                    </span>
                    {leftOut ? `Non${type}` : typeLabel(type)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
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
