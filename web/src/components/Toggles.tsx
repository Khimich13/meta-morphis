// Rows of buttons that choose which cards a list takes: by colors and
// types in the filters a list adds cards by and on the meta list's, and
// by mana value or how many on one of them.

import { type ReactNode } from 'react';

import {
  type CardType,
  COLOR_NAMES,
  type Color,
  COLORS,
  cycleType,
  toggle,
  type TypeChoice,
  TYPES,
} from '../lib/filters';
import { symbolUrl } from '../lib/manaCost';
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

/** "creature" as its button shows it: "Creature" */
function typeLabel(type: CardType): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * The card types, each tapped from neither to chosen, to left out, and
 * back (see cycleType). A type left out says so on its button, as Magic
 * writes it: "Noncreature". Two to a row, so the longer name doesn't
 * move the other buttons from under the finger.
 */
export function TypeToggles({
  choice,
  onChange,
}: {
  choice: TypeChoice;
  onChange: (choice: TypeChoice) => void;
}) {
  return (
    <fieldset className="toggles type-toggles">
      <legend>Types (tap again to leave one out)</legend>
      <div>
        {TYPES.map((type) => {
          const leftOut = choice.typesLeftOut.includes(type);
          return (
            <button
              key={type}
              // Pressed either way: the button's words say which
              aria-pressed={leftOut || choice.types.includes(type)}
              className={leftOut ? 'left-out' : undefined}
              onClick={() => onChange(cycleType(choice, type))}
            >
              {leftOut ? `Non${type}` : typeLabel(type)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
