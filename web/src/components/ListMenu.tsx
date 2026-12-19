// The ⋯ menu beside one of the player's lists' names, with what can be
// done to it there: in its card list's bar, sorting it, adding and
// removing cards, renaming it and deleting it; in its row on Your lists, seeing its cards
// and editing it; on its edit screen, only renaming and deleting it.

import { useRef, useState } from 'react';

import { useCloseOnTapAway } from '../lib/tapAway';
import './ListMenu.css';
import { type SortChoice, SortPanel } from './SortMenu';

export default function ListMenu({
  name,
  sort = null,
  onSee = null,
  onEdit = null,
  onAdd = null,
  onRemove = null,
  onRename,
  onDelete,
}: {
  /** The list's name, for asking before it is deleted */
  name: string;
  /** The orders its cards can be shown in, where they are shown; none for a list with no cards */
  sort?: SortChoice | null;
  /** Shows its cards, without opening it to learn; none for a list with no cards */
  onSee?: (() => void) | null;
  /** Opens its edit screen; none there already */
  onEdit?: (() => void) | null;
  /** Opens the form that adds cards to it */
  onAdd?: (() => void) | null;
  /** Starts choosing cards to take out; none for a list with no cards */
  onRemove?: (() => void) | null;
  onRename: () => void;
  /** None for a new list not saved yet: there is nothing to delete */
  onDelete: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  // Delete was tapped once: asked once more right in the menu, rather
  // than in a pop-up
  const [deleting, setDeleting] = useState(false);
  // Sort was tapped: the orders show in the menu's place
  const [sorting, setSorting] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    setDeleting(false);
    setSorting(false);
  }

  // While open, a tap anywhere else or Escape closes it
  useCloseOnTapAway(menu, open, close);

  // Those this menu offers, in this order; Sort and Delete,
  // which show something more in the menu, are apart from them
  const choices: [label: string, act: (() => void) | null][] = [
    ['See cards', onSee],
    ['Edit', onEdit],
    ['Add cards', onAdd],
    ['Remove cards', onRemove],
    ['Rename', onRename],
  ];

  return (
    <div className="list-menu" ref={menu}>
      <button
        className="more"
        aria-label={`${name} options`}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        ⋯
      </button>
      {open && sorting && sort !== null && <SortPanel {...sort} onClose={close} />}
      {open && !sorting && (
        <div className="list-menu-panel" role="group" aria-label={`${name} options`}>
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
