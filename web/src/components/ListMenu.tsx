// The ⋯ menu beside one of the player's lists' names: on its edit screen,
// renaming it and deleting it, kept out of the way of adding cards, which
// is what the screen is mostly for; in its row on Your lists, seeing its
// cards and editing it as well.

import { useRef, useState } from 'react';

import { useCloseOnTapAway } from '../lib/tapAway';
import './ListMenu.css';

export default function ListMenu({
  name,
  onSee = null,
  onEdit = null,
  onRename,
  onDelete,
}: {
  /** The list's name, for asking before it is deleted */
  name: string;
  /** Shows its cards, without opening it to learn; none for a list with no cards */
  onSee?: (() => void) | null;
  /** Opens its edit screen; none there already */
  onEdit?: (() => void) | null;
  onRename: () => void;
  /** None for a new list not saved yet: there is nothing to delete */
  onDelete: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  // Delete was tapped once: asked once more right in the menu, rather
  // than in a pop-up
  const [deleting, setDeleting] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    setDeleting(false);
  }

  // While open, a tap anywhere else or Escape closes it
  useCloseOnTapAway(menu, open, close);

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
      {open && (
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
              {onSee !== null && (
                <button
                  onClick={() => {
                    close();
                    onSee();
                  }}
                >
                  See cards
                </button>
              )}
              {onEdit !== null && (
                <button
                  onClick={() => {
                    close();
                    onEdit();
                  }}
                >
                  Edit
                </button>
              )}
              <button
                onClick={() => {
                  close();
                  onRename();
                }}
              >
                Rename
              </button>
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
