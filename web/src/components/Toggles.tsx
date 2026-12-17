// What chooses which cards a list takes, in the filters a list adds
// cards by and on the meta list's: dropdowns for the formats, colors and
// types, each chosen or left out (see Dropdown.tsx, which has the meta
// list's format's and size's, and the mana values', too). The colors
// and the types have a field for each set a card may have, as the type
// lines do (see TypeLineFields.tsx).

import { Fragment, type ReactNode } from 'react';

import {
  ANY_COLOR,
  capitalized,
  type ColorChoice,
  colorLeftOutWord,
  COLOR_NAMES,
  colorsSummary,
  COLORS,
  cycleColor,
  cycleType,
  ANY_TYPE,
  hasColorChoice,
  hasTypeChoice,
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
 * ColorChoice and OrFields): a card has every color chosen in one,
 * "Blue-red"
 */
export function ColorFields({
  choice,
  onChange,
}: {
  choice: ColorChoice;
  onChange: (choice: ColorChoice) => void;
}) {
  return (
    <OrFields
      name="Colors"
      noun="colors"
      fields={choice.colorFields}
      any={ANY_COLOR}
      hasChoice={hasColorChoice}
      summary={colorsSummary}
      onChange={(colorFields) => onChange({ colorFields })}
      field={(field, frame, change) => (
        <LeaveOut
          {...frame}
          values={COLORS}
          chosen={field.colors}
          leftOut={field.colorsLeftOut}
          onTap={(color) => change(cycleColor(field, color))}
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
      )}
    />
  );
}

/**
 * The card types, a field for each set of them a card may have (see
 * TypeChoice and OrFields): a card's front has every type chosen in one,
 * "Artifact creatures", and none left out, "Noncreature artifacts"
 */
export function TypeFields({
  choice,
  onChange,
}: {
  choice: TypeChoice;
  onChange: (choice: TypeChoice) => void;
}) {
  return (
    <OrFields
      name="Types"
      noun="types"
      fields={choice.typeFields}
      any={ANY_TYPE}
      hasChoice={hasTypeChoice}
      summary={typesSummary}
      onChange={(typeFields) => onChange({ typeFields })}
      field={(field, frame, change) => (
        <LeaveOut
          {...frame}
          values={TYPES}
          chosen={field.types}
          leftOut={field.typesLeftOut}
          onTap={(type) => change(cycleType(field, type))}
          label={(type, leftOut) => capitalized(leftOut ? `non${type}` : type)}
        />
      )}
    />
  );
}

/** What OrFields gives each field's dropdown: its name's line and its summary */
interface FieldFrame {
  name: string;
  summary: string;
  dim: boolean;
  action: ReactNode;
}

/**
 * A field for each set of colors or types a card may have, as the type
 * lines have (see TypeLineFields.tsx): one at first, a card fitting it
 * when it has all of its choice. "+ Or", across from the first field's
 * name, adds another at the end, for cards that fit it instead: blue-red,
 * or green. An added field has a Remove, and counts for nothing until
 * something is chosen or left out in it.
 */
function OrFields<F>({
  name,
  noun,
  fields,
  any,
  hasChoice,
  summary,
  onChange,
  field,
}: {
  /** The first field's: "Colors"; an added one's is "Or colors" */
  name: string;
  /** What is chosen, as the words about an added field say it: "colors" */
  noun: string;
  fields: readonly F[];
  /** A field with nothing chosen or left out, as "+ Or" adds it */
  any: F;
  hasChoice: (field: F) => boolean;
  /** A field's choice in words, "" when it has none */
  summary: (field: F) => string;
  onChange: (fields: F[]) => void;
  /** One field's dropdown, given its frame and a way to change it */
  field: (field: F, frame: FieldFrame, onChange: (changed: F) => void) => ReactNode;
}) {
  // Only once the last field has a choice: another empty one would add nothing
  const canAdd = hasChoice(fields[fields.length - 1]);
  return (
    <>
      {fields.map((each, at) => {
        const extra = at > 0;
        const words = summary(each);
        const frame: FieldFrame = {
          name: extra ? `Or ${noun}` : name,
          summary: words || (extra ? `Choose ${noun}` : 'Any'),
          dim: extra && words === '',
          action: extra ? (
            <button
              className="link"
              aria-label={`Remove the ${noun} ${words || 'with none chosen'}`}
              onClick={() => onChange(fields.filter((_, place) => place !== at))}
            >
              Remove
            </button>
          ) : canAdd ? (
            <button className="link" onClick={() => onChange([...fields, any])}>
              + Or
            </button>
          ) : undefined,
        };
        return (
          // By place: a field's open list closes anyway when another's
          // Remove is tapped
          <Fragment key={at}>
            {field(each, frame, (changed) =>
              onChange(fields.map((other, place) => (place === at ? changed : other))),
            )}
          </Fragment>
        );
      })}
    </>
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
