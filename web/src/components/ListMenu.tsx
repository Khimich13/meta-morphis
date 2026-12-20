// The menu of one of the player's lists, with what can be done to it
// there. Opened by a ⋯ beside its name: in its card list's bar, sorting
// it, adding and removing cards, renaming it and deleting it; on a new
// list's form, only naming it. Opened by its whole row on Your lists:
// learning it, seeing its cards, renaming it and deleting it.

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { prefersLessMotion, unroll } from '../lib/motion';
import { useCloseOnTapAway } from '../lib/tapAway';
import './ListMenu.css';
import { type SortChoice, SortPanel } from './SortMenu';

export default function ListMenu({
  name,
  sort = null,
  onLearn = null,
  onSee = null,
  onAdd = null,
  onRemove = null,
  onRename,
  onDelete = null,
  children = null,
}: {
  /** The list's name, for asking before it is deleted */
  name: string;
  /** The orders its cards can be shown in, where they are shown; none for a list with no cards */
  sort?: SortChoice | null;
  /** Learns it, from Home */
  onLearn?: (() => void) | null;
  /** Shows its cards, without learning it */
  onSee?: (() => void) | null;
  /** Opens the form that adds cards to it */
  onAdd?: (() => void) | null;
  /** Starts choosing cards to take out; none for a list with no cards */
  onRemove?: (() => void) | null;
  onRename: () => void;
  /** None for a new list not saved yet: there is nothing to delete */
  onDelete?: (() => void) | null;
  /** What the button that opens it shows before its ▾, for a list's row; without it, a ⋯ */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Delete was tapped once: asked once more right in the menu, rather
  // than in a pop-up
  const [deleting, setDeleting] = useState(false);
  // Sort was tapped: the orders show in the menu's place
  const [sorting, setSorting] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    setDeleting(false);
    setSorting(false);
  }

  // While open, a tap anywhere else or Escape closes it, and does no more
  useCloseOnTapAway(menu, open, close, { onlyCloses: true });

  // Unrolls as a dropdown's list does. A row's menu has no corners at its
  // top, where it meets the row.
  const fromRow = children !== null;
  useLayoutEffect(() => {
    if (open && panel.current) unroll(panel.current, fromRow ? '0 0 12px 12px' : '12px');
  }, [open, fromRow]);

  // A row near the bottom of Your lists opens its menu below the screen's
  // edge: the page scrolls as little as shows it whole
  useEffect(() => {
    if (!open) return;
    panel.current?.scrollIntoView({
      block: 'nearest',
      behavior: prefersLessMotion() ? 'auto' : 'smooth',
    });
  }, [open]);

  // Those this menu offers, in this order; Sort and Delete,
  // which show something more in the menu, are apart from them
  const choices: [label: string, act: (() => void) | null][] = [
    ['Learn', onLearn],
    ['See cards', onSee],
    ['Add cards', onAdd],
    ['Remove cards', onRemove],
    ['Rename', onRename],
  ];

  return (
    <div className="list-menu" ref={menu}>
      <button
        className={fromRow ? 'list-menu-row' : 'more'}
        // A row is read out as it shows, the dots by what they open
        aria-label={fromRow ? undefined : `${name} options`}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {fromRow ? (
          <>
            {children}
            {/* Says the row opens something, as on a dropdown's field */}
            <span className="list-menu-arrow" aria-hidden="true">
              {open ? '▴' : '▾'}
            </span>
          </>
        ) : (
          '⋯'
        )}
      </button>
      {open && sorting && sort !== null && <SortPanel {...sort} onClose={close} />}
      {open && !sorting && (
        <div
          className={deleting ? 'list-menu-panel asking' : 'list-menu-panel'}
          role="group"
          aria-label={`${name} options`}
          ref={panel}
        >
          {deleting ? (
            <>
              <p>Delete {name}? What you learned about its cards is kept.</p>
              <button className="danger" onClick={onDelete ?? undefined}>
                Delete
              </button>
              <button onClick={() => setDeleting(false)}>Cancel</button>
            </>
          ) : (
            <>
              {sort !== null && <button onClick={() => setSorting(true)}>Sort</button>}
              {choices.map(
                ([label, act]) =>
                  act !== null && (
                    <button
                      key={label}
                      onClick={() => {
                        close();
                        act();
                      }}
                    >
                      {label}
                    </button>
                  ),
              )}
              {onDelete !== null && (
                <button className="danger-outline" onClick={() => setDeleting(true)}>
                  Delete list
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
