import { useRef, useState } from 'react';

import { Restore } from '../components/BackupButtons';
import ListMenu from '../components/ListMenu';
import MetaFields, { type MetaPreview } from '../components/MetaFields';
import NameField from '../components/NameField';
import ScreenTitle from '../components/ScreenTitle';
import { TabPanel, Tabs } from '../components/Tabs';
import { cardCount } from '../lib/cards';
import { type CustomList, listName, nameTaken } from '../lib/customLists';
import { type MetaChoice } from '../lib/metaLists';
import { useSlideWhenLong } from '../lib/oneLine';
import './Formats.css';

/** The screen's tabs: a format's most played cards, or the player's own lists */
export type FormatsTab = 'meta' | 'lists';

const TABS: { tab: FormatsTab; label: string }[] = [
  { tab: 'meta', label: 'Most played' },
  { tab: 'lists', label: 'Your lists' },
];

interface FormatsProps {
  /** The tab shown, and how to show the other */
  tab: FormatsTab;
  onTab: (tab: FormatsTab) => void;
  /** The formats that have card data; null while still loading */
  formats: string[] | null;
  /** The list of formats could not be loaded */
  failed: boolean;
  /**
   * The format and the choice of its most played cards on the Most
   * played tab: at first those learned now; no format on the very first visit
   */
  format: string | null;
  choice: MetaChoice;
  onChange: (format: string | null, choice: MetaChoice) => void;
  onLearn: (format: string, choice: MetaChoice) => void;
  onSee: (preview: MetaPreview) => void;
  /** The player's own lists, and the one open now, if any */
  lists: CustomList[];
  currentList: string | null;
  onChooseList: (id: string) => void;
  /** Shows one of the lists' cards, without opening it */
  onSeeList: (id: string) => void;
  /** Edits one of the lists, or with null makes a new one */
  onEditList: (id: string | null) => void;
  /** Saves a renamed list; false when the device couldn't */
  onSaveList: (list: CustomList) => Promise<boolean>;
  onDeleteList: (id: string) => void;
  /** Only when a format is already chosen: back without changing it */
  onBack: (() => void) | null;
}

export default function Formats({
  tab,
  onTab,
  formats,
  failed,
  format,
  choice,
  onChange,
  onLearn,
  onSee,
  lists,
  currentList,
  onChooseList,
  onSeeList,
  onEditList,
  onSaveList,
  onDeleteList,
  onBack,
}: FormatsProps) {
  // The list being renamed and its name as typed; null the rest of the time
  const [renaming, setRenaming] = useState<{ id: string; typed: string } | null>(null);
  // A rename the device couldn't save
  const [renameFailed, setRenameFailed] = useState(false);

  /** Ends renaming; a blank name, or one another list has, leaves the list's as it was */
  function rename(list: CustomList, typed: string) {
    setRenaming(null);
    const given = listName(typed);
    if (given === '' || given === list.name || nameTaken(lists, given, list.id)) return;
    void onSaveList({ ...list, name: given }).then((saved) => setRenameFailed(!saved));
  }

  return (
    <main className="formats">
      <header>
        <ScreenTitle title="Choose what to learn" onBack={onBack} />
      </header>

      <Tabs tabs={TABS} shown={tab} onShow={onTab} />

      {/* The choices made on a tab but not yet learned are still there
          when the player comes back to it */}
      <TabPanel tab="meta" shown={tab}>
        {failed ? (
          <p>Could not load the list of formats. Check the connection and reload.</p>
        ) : formats === null ? (
          <p>Loading…</p>
        ) : (
          <MetaFields
            formats={formats}
            format={format}
            choice={choice}
            onChange={onChange}
            onLearn={onLearn}
            onSee={onSee}
          />
        )}
      </TabPanel>

      <TabPanel tab="lists" shown={tab}>
        {renameFailed && (
          <p role="status">
            <strong>Couldn't save the change:</strong> this device's storage for the app is full.
          </p>
        )}
        <ul>
          {lists.map((list) => (
            // The list to learn, with a ⋯ in its row for what changes it:
            // kept here rather than on Home, so any list can change
            // without opening it
            <li key={list.id} className={`own-list${list.id === currentList ? ' current' : ''}`}>
              {renaming?.id === list.id ? (
                <NameField
                  value={renaming.typed}
                  taken={nameTaken(lists, renaming.typed, list.id)}
                  onChange={(typed) => setRenaming({ id: list.id, typed })}
                  onDone={(typed) => rename(list, typed)}
                  onCancel={() => setRenaming(null)}
                />
              ) : (
                <>
                  <button
                    className={list.id === currentList ? 'primary' : ''}
                    aria-current={list.id === currentList}
                    onClick={() => onChooseList(list.id)}
                  >
                    <ListName name={list.name} />
                    <span className="own-list-count">&nbsp;· {cardCount(list.ids.length)}</span>
                  </button>
                  <ListMenu
                    name={list.name}
                    onSee={list.ids.length > 0 ? () => onSeeList(list.id) : null}
                    onEdit={() => onEditList(list.id)}
                    onRename={() => setRenaming({ id: list.id, typed: list.name })}
                    onDelete={() => onDeleteList(list.id)}
                  />
                </>
              )}
            </li>
          ))}
          <li>
            <button className="link" onClick={() => onEditList(null)}>
              + New list
            </button>
          </li>
        </ul>
      </TabPanel>

      {/* Only on a fresh app's first screen: someone moving to a new
          phone or the Home Screen app shouldn't have to choose a format
          they are about to replace. Later, Restore is in Settings. */}
      {onBack === null && (
        <div className="formats-restore">
          <Restore label="Restore a backup" />
        </div>
      )}
    </main>
  );
}

/** A list's name in its row: sliding along it and back when too long for it */
function ListName({ name }: { name: string }) {
  const box = useRef<HTMLSpanElement>(null);
  useSlideWhenLong(box, name);
  return (
    <span className="own-list-name" ref={box}>
      {/* What slides (see useSlideWhenLong) */}
      <span>{name}</span>
    </span>
  );
}
