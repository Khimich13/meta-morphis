// A field for a list's new name, in the place of the name itself: in the
// title of a list's edit screen, and in the list's row on Your lists.

import { useRef } from 'react';

import { MAX_NAME_LENGTH } from '../lib/customLists';

/**
 * Done with the keyboard's Done or a tap anywhere else, called off with
 * Escape. Each screen sizes it (the name-field class) to the name it
 * stands in for.
 */
export default function NameField({
  value,
  onChange,
  onDone,
  onCancel,
}: {
  value: string;
  onChange: (typed: string) => void;
  onDone: (typed: string) => void;
  onCancel: () => void;
}) {
  // Escape takes the field away, and a field taken away while it has the
  // keyboard may lose it as well: that is no rename
  const cancelled = useRef(false);
  return (
    <input
      className="name-field"
      aria-label="List name"
      placeholder="List name"
      value={value}
      // Typing stops at the longest name a list keeps (see listName)
      maxLength={MAX_NAME_LENGTH}
      // Straight to typing, the old name chosen so it is easy to replace
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      enterKeyHint="done"
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => {
        if (!cancelled.current) onDone(event.currentTarget.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          cancelled.current = true;
          onCancel();
        }
      }}
    />
  );
}
