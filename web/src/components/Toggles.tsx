// What chooses which cards a list takes, in the filters a list adds
// cards by and on the meta list's: a row of buttons for how many, and
// dropdowns for the formats, colors and types, each chosen or left out
// (see Dropdown.tsx, which has the meta list's format's and the mana
// values' too).

import { type ReactNode } from 'react';

import {
  type ColorChoice,
  colorLeftOutWord,
  COLOR_NAMES,
  colorsSummary,
  COLORS,
  cycleColor,
  cycleType,
  type TypeChoice,
  TYPES,
  typesSummary,
} from '../lib/filters';
import { formatLabel } from '../lib/cards';
import { cycleFormat, type FormatChoice, formatLeftOutWords, formatsSummary } from '../lib/filters';
import { symbolUrl } from '../lib/manaCost';
import { Dropdown } from './Dropdown';
import './Toggles.css';

/** A row of buttons of which one is on: say how many */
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

/**
 * The formats a card is legal in, in a dropdown that shows the ones
 * chosen and left out ("Modern, not in Standard"), a row for each: "Not
 * in Standard" left out (see LeaveOut)
 */
export function FormatToggles({
  formats,
  choice,
  onChange,
}: {
  /** The formats to choose from */
  formats: readonly string[];
  choice: FormatChoice;
  onChange: (choice: FormatChoice) => void;
}) {
  // The formats chosen and left out show even when the formats offered
  // don't have them: they may not have loaded yet. In the order of the
  // alphabet, to find one in the list quickly.
  // A copy sorted: toSorted is missing before iOS 16.
  const shown = [...new Set([...choice.formats, ...choice.formatsLeftOut, ...formats])].sort(
    (a, b) => formatLabel(a).localeCompare(formatLabel(b)),
  );
  return (
    <LeaveOut
      name="Formats"
      summary={formatsSummary(choice)}
      values={shown}
      chosen={choice.formats}
      leftOut={choice.formatsLeftOut}
      onTap={(format) => onChange(cycleFormat(choice, shown, format))}
      label={(format, leftOut) =>
        capitalized(leftOut ? formatLeftOutWords(format) : formatLabel(format))
      }
    />
  );
}

/**
 * The colors, in a dropdown that shows the ones chosen and left out
 * ("Red, nonblue"), a row for each with its mana symbol: "Nonblue" left
 * out, and "Colored" for colorless (see LeaveOut)
 */
export function ColorToggles({
  choice,
  onChange,
}: {
  choice: ColorChoice;
  onChange: (choice: ColorChoice) => void;
}) {
  return (
    <LeaveOut
      name="Colors"
      summary={colorsSummary(choice)}
      values={COLORS}
      chosen={choice.colors}
      leftOut={choice.colorsLeftOut}
      onTap={(color) => onChange(cycleColor(choice, color))}
      label={(color, leftOut) =>
        capitalized(leftOut ? colorLeftOutWord(color) : COLOR_NAMES[color])
      }
      icon={(color) => (
        <img
          className="mana-symbol"
          src={symbolUrl(color)}
          // The row's words name it
          alt=""
          // Lets the saved copy of the picture be used, as for card pictures
          crossOrigin="anonymous"
        />
      )}
    />
  );
}

/**
 * The card types, in a dropdown that shows the ones chosen and left out
 * ("Noncreature artifacts"), a row for each: "Noncreature" left out (see
 * LeaveOut)
 */
export function TypeToggles({
  choice,
  onChange,
}: {
  choice: TypeChoice;
  onChange: (choice: TypeChoice) => void;
}) {
  return (
    <LeaveOut
      name="Types"
      summary={typesSummary(choice)}
      values={TYPES}
      chosen={choice.types}
      leftOut={choice.typesLeftOut}
      onTap={(type) => onChange(cycleType(choice, type))}
      label={(type, leftOut) => capitalized(leftOut ? `non${type}` : type)}
    />
  );
}

/**
 * A dropdown of rows each tapped from neither to chosen (ticked), to
 * left out (red, its words as Magic writes it: "Noncreature"), and back
 * (see cycleColor and cycleType). The list stays open for several.
 */
function LeaveOut<T extends string>({
  name,
  summary,
  values,
  chosen,
  leftOut,
  onTap,
  label,
  icon,
}: {
  name: string;
  summary: string;
  values: readonly T[];
  chosen: readonly T[];
  leftOut: readonly T[];
  onTap: (value: T) => void;
  /** A row's words, chosen or not, or left out */
  label: (value: T, leftOut: boolean) => string;
  /** A picture before them, if any */
  icon?: (value: T) => ReactNode;
}) {
  return (
    <Dropdown name={name} summary={summary}>
      {() => (
        <>
          <p className="dropdown-hint">Tap again to leave one out</p>
          {values.map((value) => {
            const on = chosen.includes(value);
            const out = leftOut.includes(value);
            return (
              <button
                key={value}
                // Pressed either way: the row's words say which
                aria-pressed={on || out}
                className={out ? 'left-out' : on ? 'chosen' : undefined}
                onClick={() => onTap(value)}
              >
                <span className="mark" aria-hidden="true">
                  {out ? '⊘' : on ? '✓' : ''}
                </span>
                {icon?.(value)}
                {label(value, out)}
              </button>
            );
          })}
        </>
      )}
    </Dropdown>
  );
}

/** "creature" as its row shows it: "Creature" */
function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
