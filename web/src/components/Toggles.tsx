// What chooses which cards a list takes, in the filters a list adds
// cards by and on the meta list's: dropdowns for the formats, colors and
// types, each chosen or left out (see Dropdown.tsx, which has the meta
// list's format's and size's, and the mana values', too). The colors
// have a field for each set a card may have, as the type lines do (see
// TypeLineFields.tsx).

import { type ReactNode } from 'react';

import {
  ANY_COLOR,
  capitalized,
  type ColorChoice,
  type ColorField,
  colorLeftOutWord,
  COLOR_NAMES,
  colorsSummary,
  COLORS,
  cycleColor,
  cycleType,
  hasColorChoice,
  type TypeChoice,
  TYPES,
  typesSummary,
} from '../lib/filters';
import { formatLabel } from '../lib/cards';
import { cycleFormat, type FormatChoice, formatLeftOutWords, formatsSummary } from '../lib/filters';
import { symbolUrl } from '../lib/manaCost';
import { Dropdown } from './Dropdown';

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
 * The colors, a field for each set of them a card may have (see
 * ColorChoice): one at first, a card having every color chosen in it,
 * "Blue-red". "+ Or", across from the first field's name, adds another
 * at the end, for cards of its colors instead: blue-red, or green. An
 * added field has a Remove, and counts for nothing until a color is
 * chosen or left out.
 */
export function ColorFields({
  choice,
  onChange,
}: {
  choice: ColorChoice;
  onChange: (choice: ColorChoice) => void;
}) {
  const { colorFields } = choice;
  const change = (fields: ColorField[]) => onChange({ colorFields: fields });
  // Only once the last field has a color: another empty one would add nothing
  const canAdd = hasColorChoice(colorFields[colorFields.length - 1]);
  return (
    <>
      {colorFields.map((field, at) => {
        const extra = at > 0;
        const summary = colorsSummary(field);
        return (
          // By place: a field's open list closes anyway when another's
          // Remove is tapped
          <ColorToggles
            key={at}
            name={extra ? 'Or colors' : 'Colors'}
            field={field}
            summary={summary || (extra ? 'Choose colors' : 'Any')}
            dim={extra && summary === ''}
            action={
              extra ? (
                <button
                  className="link"
                  aria-label={`Remove the colors ${summary || 'with none chosen'}`}
                  onClick={() => change(colorFields.filter((_, each) => each !== at))}
                >
                  Remove
                </button>
              ) : canAdd ? (
                <button className="link" onClick={() => change([...colorFields, ANY_COLOR])}>
                  + Or
                </button>
              ) : undefined
            }
            onChange={(changed) =>
              change(colorFields.map((each, place) => (place === at ? changed : each)))
            }
          />
        );
      })}
    </>
  );
}

/**
 * One Colors field, in a dropdown that shows the ones chosen and left out
 * ("Blue-red, nonwhite"), a row for each with its mana symbol: "Nonblue"
 * left out, and "Colored" for colorless (see LeaveOut)
 */
function ColorToggles({
  name,
  field,
  summary,
  dim,
  action,
  onChange,
}: {
  name: string;
  field: ColorField;
  summary: string;
  dim: boolean;
  action: ReactNode;
  onChange: (field: ColorField) => void;
}) {
  return (
    <LeaveOut
      name={name}
      summary={summary}
      dim={dim}
      action={action}
      values={COLORS}
      chosen={field.colors}
      leftOut={field.colorsLeftOut}
      onTap={(color) => onChange(cycleColor(field, color))}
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
  dim,
  action,
  values,
  chosen,
  leftOut,
  onTap,
  label,
  icon,
}: {
  name: string;
  summary: string;
  /** The summary says nothing is chosen yet (see Dropdown) */
  dim?: boolean;
  /** A button at the end of the name's line, if any (see Dropdown) */
  action?: ReactNode;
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
    <Dropdown name={name} summary={summary} dim={dim} action={action}>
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
