import { useCallback, useEffect, useMemo, useState } from 'react';

import './App.css';
import { type MetaPreview } from './components/MetaFields';
import { type SortChoice } from './components/SortMenu';
import { type Card, type CardFile, loadCards } from './lib/cards';
import { type CustomList, type JustAdded, listSort } from './lib/customLists';
import { type FormatsFile, legalityFormats, loadFormats } from './lib/formats';
import {
  fallback,
  learnedFormat,
  learnedList,
  type Learning,
  learningName,
  metaShown,
  startLearning,
  toSaved,
} from './lib/learning';
import { CARD_LIST_PAGE, LoadedCards, useCards, useSortedIds } from './lib/loadedCards';
import { metaCards } from './lib/metaLists';
import { learningOrder, nextLessonIds } from './lib/nextLessons';
import { cardsByFormat, formatCards, savePictures } from './lib/offline';
import { localDay, type Progress, recordAnswer, recordLesson } from './lib/progress';
import { type CardSort, META_SORTS, OWN_SORTS, sortBy } from './lib/sortCards';
import {
  deleteList,
  loadLastBackup,
  loadLearning,
  loadLists,
  loadMetaSort,
  loadOrderSeed,
  loadProgress,
  loadSoundsOn,
  saveLearning,
  saveList,
  saveMetaSort,
  saveProgress,
  saveSoundsOn,
} from './lib/storage';
import { playNotes, tapNotes, tickOnTaps } from './lib/sounds';
import { useAppUpdate } from './lib/update';
import CardList, { type OwnList } from './screens/CardList';
import EditList from './screens/EditList';
import Formats, { type FormatsTab } from './screens/Formats';
import Home from './screens/Home';
import Lesson from './screens/Lesson';
import Settings from './screens/Settings';

/** The card list's cards before its first page has loaded */
const NO_CARDS: readonly Card[] = [];

/** Which screen is showing */
type Screen = 'home' | 'lesson' | 'cards' | 'formats' | 'preview' | 'seen' | 'edit' | 'settings';

export default function App() {
  // Read from the browser's storage once, when the app starts
  const [progress, setProgress] = useState(loadProgress);
  // The progress and day the next lessons' cards are worked out from,
  // held while a lesson is under way: each answer changes the progress,
  // but the lesson's cards, and their pictures saved offline, must stay
  // until it ends. Null between lessons: the progress and day as they are.
  const [held, setHeld] = useState<{ progress: Progress; today: string } | null>(null);
  // What new cards are shuffled by on this device (see learningOrder)
  const [orderSeed] = useState(loadOrderSeed);
  // The player's own lists (lib/customLists.ts)
  const [lists, setLists] = useState(loadLists);
  // What was being learned when the app last closed
  const [saved] = useState(loadLearning);
  // What is being learned: a format's most played cards, or one of the
  // player's lists (see lib/learning.ts). Null until the player chooses.
  const [learning, setLearning] = useState(() => startLearning(saved, lists));
  // The last format's most played cards that loaded: the way back when
  // what is chosen fails to load, what the Most played tab shows while a
  // list is open, and what opens again when that list is deleted
  const [lastMeta, setLastMeta] = useState(saved.meta);
  // The format whose file the cards being learned come from; null for a
  // list of the player's
  const format = learnedFormat(learning);
  // The list of the player's being learned, if one is. In useMemo so the
  // React Compiler knows nothing changes it after: it can't tell that
  // learnedList gives one of the lists as it is, unlike lists.find.
  const openList = useMemo(() => learnedList(learning, lists), [learning, lists]);
  // Its cards' ids, the same array until its cards change
  const ownIds = openList?.ids ?? null;
  // The format and choice on the Formats screen's Most played tab, not
  // learned yet. Kept here, as the screen closes while its cards are seen,
  // or a list's edit screen is open: Back finds them as they were.
  const [metaDraft, setMetaDraft] = useState(() => metaShown(learning, lastMeta));
  // The cards that choice takes, while the card list shows them
  const [preview, setPreview] = useState<MetaPreview | null>(null);
  // One of them whose cards are seen from Your lists, open or not
  const [seenId, setSeenId] = useState<string | null>(null);
  const seenList = lists.find((list) => list.id === seenId) ?? null;
  const seenIds = seenList?.ids ?? null;
  // The list the edit screen adds cards to: any of the player's, open or
  // not, or null for a new one
  const [editId, setEditId] = useState<string | null>(null);
  // The screen it opened from: Your lists, for a new list, or the list's
  // cards, as seen from Home or from Your lists
  const [editedFrom, setEditedFrom] = useState<Screen>('formats');
  // What it added, for the list's cards to say, and undo, as they show after it
  const [added, setAdded] = useState<JustAdded | null>(null);
  // The Formats screen's tab. Kept here, as the screen closes when a
  // list's edit screen opens from it: Back finds it as it was.
  const [formatsTab, setFormatsTab] = useState<FormatsTab>(
    learning?.kind === 'list' ? 'lists' : 'meta',
  );
  // The formats that have card data; null until loaded
  const [formats, setFormats] = useState<FormatsFile | null>(null);
  const [formatsFailed, setFormatsFailed] = useState(false);
  // Every format's cards, for wrong answers from beyond the list being
  // learned; empty until loaded, see cardsByFormat
  const [pool, setPool] = useState<Record<string, Card[]>>({});
  // The chosen format's file, once loaded, with the format it was loaded for
  const [formatFile, setFormatFile] = useState<{ format: string; file: CardFile } | null>(null);
  // That file, only while it is the chosen format's: after a switch, the
  // one before stays until the new one has loaded
  const file = formatFile?.format === format ? formatFile.file : null;
  // Every card the chosen format plays; null until they have arrived
  const cards = file?.cards ?? null;
  // Cards' full data, as lessons and the card list need it: a format's
  // cards from its file, the others from the every-card files, a few at a
  // time (see lib/loadedCards.ts)
  const [loaded] = useState(() => new LoadedCards());
  // The day of the newest decks the format was counted from, if the file says
  const decksTo = file?.decks_to ?? null;
  // The format's file failed to load
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>(learning === null ? 'formats' : 'home');
  // Whether the app makes sounds, see lib/sounds.ts
  const [soundsOn, setSoundsOn] = useState(loadSoundsOn);
  // The day of the last backup made on this device, see lib/backup.ts
  const [lastBackup, setLastBackup] = useState(loadLastBackup);
  // The order the card list shows a format's most played cards in, one
  // for all of them; each list of the player's keeps its own (see
  // lib/sortCards.ts)
  const [metaSort, setMetaSort] = useState(loadMetaSort);
  // How many card pictures are saved on the device, out of how many
  const [pictures, setPictures] = useState({ saved: 0, total: 0 });

  // A tick on every button and link while sounds are on
  useEffect(() => (soundsOn ? tickOnTaps() : undefined), [soundsOn]);

  // Runs once: the formats to choose from
  useEffect(() => {
    loadFormats()
      .then(setFormats)
      .catch(() => setFormatsFailed(true));
  }, []);

  // Once the formats are known: every format's cards, for wrong answers
  useEffect(() => {
    if (formats === null) return;
    cardsByFormat(formats)
      .then(setPool)
      .catch(() => {
        // Never fails: a format that can't load is left out
      });
  }, [formats]);

  // Runs whenever the chosen format changes: load its cards. None for a
  // list of the player's own.
  useEffect(() => {
    if (format === null) return;
    // A switch before the file arrives makes this load stale: its result
    // must not replace the newer format's cards
    let stale = false;
    setFailed(false);
    loadCards(format)
      .then((loadedFile) => {
        if (stale) return;
        loaded.put(loadedFile.cards);
        setFormatFile({ format, file: loadedFile });
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    // React runs this before the effect runs again for the next format
    return () => {
      stale = true;
    };
  }, [format, loaded]);

  // Once a format's file has loaded, its most played cards as chosen
  // are the last that loaded: at once for another choice of the same
  // format, which needs no new file
  useEffect(() => {
    if (learning?.kind === 'meta' && file !== null) setLastMeta(learning);
  }, [learning, file]);

  // Saved on every change, for the next time the app opens. A format
  // chosen is saved once it has loaded (see toSaved).
  useEffect(() => {
    void saveLearning(toSaved(learning, lastMeta));
  }, [learning, lastMeta]);

  // The cards being learned, by oracle id, in the list's order: those an
  // open list of the player's holds, or the format's most played that the
  // player chose. The same array until one of those changes, so their
  // cards aren't looked up again on every render.
  const shownIds = useMemo(() => {
    if (ownIds !== null) return ownIds;
    if (cards === null || learning?.kind !== 'meta') return null;
    return metaCards(cards, learning.choice).map((card) => card.oracle_id);
  }, [ownIds, cards, learning]);

  // Those cards in the order new ones are learned, and those of them the
  // next lessons ask (see nextLessons.ts): every card of a list of up to
  // 200 - the same array whatever the progress, so its pictures aren't
  // checked again after each lesson - and the next 50 of a bigger one
  const inOrder = useMemo(
    () => (shownIds === null ? null : learningOrder(shownIds, orderSeed)),
    [shownIds, orderSeed],
  );
  const lessonProgress = held?.progress ?? progress;
  const lessonDay = held?.today ?? localDay();
  const lessonIds = useMemo(
    () => (inOrder === null ? null : nextLessonIds(inOrder, lessonProgress, lessonDay)),
    [inOrder, lessonProgress, lessonDay],
  );
  // Their cards' data. On the lesson screen, the cards before stay while
  // a lesson's end brings in others, so the lesson isn't taken away.
  const lessonLoading = useCards(lessonIds, loaded, screen === 'lesson');
  const lessonCards = lessonLoading.cards;

  // The list the card list shows: the one being learned, or one seen
  // from Your lists. Its cards in the order shown, the lessons' order
  // untouched: null while the search file loads, for a big list of the
  // player's (see useSortedIds).
  const listIds = screen === 'cards' ? shownIds : screen === 'seen' ? seenIds : null;
  const listShown = screen === 'seen' ? seenList : openList;
  const listOrder = listShown === null ? metaSort : listSort(listShown.sort);
  const sortedIds = useSortedIds(listIds, listOrder, loaded);
  // How many of them the card list asks for, from the first: a page when
  // it opens or is sorted again, then a page more than it shows each time
  // its end comes near. Asked again while a page loads, it asks no further.
  const [listLength, setListLength] = useState(CARD_LIST_PAGE);
  const pageIds = useMemo(() => sortedIds?.slice(0, listLength) ?? null, [sortedIds, listLength]);
  // The cards shown stay while more load, but for those just taken out of
  // the list: the cards that take their places on the page may still load
  const pageCards = useCards(pageIds, loaded, true).cards ?? NO_CARDS;
  const listPage = useMemo(() => {
    const inList = new Set(listIds);
    return pageCards.filter((card) => inList.has(card.oracle_id));
  }, [pageCards, listIds]);
  const showMore = useCallback(
    () => setListLength((before) => Math.max(before, listPage.length + CARD_LIST_PAGE)),
    [listPage.length],
  );

  // The same for a choice's cards seen before learning them: all here
  // already, from the format's file, but still shown a page at a time
  const previewSorted = useMemo(
    () => (preview === null ? null : sortBy(preview.cards, metaSort, (card) => card)),
    [preview, metaSort],
  );
  const previewPage = useMemo(
    () => previewSorted?.slice(0, listLength) ?? NO_CARDS,
    [previewSorted, listLength],
  );
  const showMorePreview = useCallback(
    () => setListLength((before) => Math.max(before, previewPage.length + CARD_LIST_PAGE)),
    [previewPage.length],
  );

  // Where a lesson's wrong answers come from beyond its cards: the other
  // cards of the format being learned first - none for a list of the
  // player's - then every format's (see makeQuestion)
  const moreCards = useMemo(() => {
    const everyFormat = Object.values(pool).flat();
    const sameFormat = format !== null ? (pool[format] ?? []) : [];
    return [sameFormat, everyFormat];
  }, [pool, format]);

  // Once a list's cards are here, save the pictures of those the next
  // lessons ask for offline use, keeping those of the format's other
  // cards - or, for one of the player's own lists, none else; a switch,
  // or a lesson's end on a big list, stops the saving for the cards
  // before. The cards here are always those of what is learned now:
  // another's are gone as soon as it changes (see useCards).
  useEffect(() => {
    if (lessonCards === null) return;
    let stopped = false;
    setPictures({ saved: 0, total: 0 });
    savePictures(
      lessonCards,
      () => (format === null ? Promise.resolve([]) : formatCards(format)),
      (saved, total) => setPictures({ saved, total }),
      () => stopped,
    ).catch(() => {
      // The browser refused to store them (some private windows do, or the
      // disk is full): the app still works online
    });
    return () => {
      stopped = true;
    };
  }, [lessonCards, format]);

  // Switch to a newly published version of the app, but never mid-lesson
  useAppUpdate(screen !== 'lesson');

  // Runs after every change to the progress, so it is never lost
  useEffect(() => {
    void saveProgress(progress);
  }, [progress]);

  const goHome = () => setScreen('home');

  /** Starts a lesson, from Home or from the end of the one before */
  function beginLesson() {
    setHeld({ progress, today: localDay() });
    setScreen('lesson');
  }

  /** The Formats screen, on the tab of what is being learned now */
  function changeWhatToLearn() {
    setFormatsTab(learning?.kind === 'list' ? 'lists' : 'meta');
    setMetaDraft(metaShown(learning, lastMeta));
    setScreen('formats');
  }

  /** Learns a format's most played cards or one of the player's lists, from Home */
  function learn(chosen: Learning) {
    setLearning(chosen);
    setScreen('home');
  }

  /** Adds cards to one of the player's lists, or with null to a new one */
  function editOwnList(id: string | null) {
    // The form opens at its top, however far the list's cards were scrolled
    window.scrollTo(0, 0);
    setEditId(id);
    setEditedFrom(screen);
    setScreen('edit');
  }

  /**
   * From the edit screen to the list's cards, from the first, saying what
   * was added if any were; to Your lists from a new list not made (null)
   */
  function leaveEdit(id: string | null, justAdded: JustAdded | null) {
    window.scrollTo(0, 0);
    setListLength(CARD_LIST_PAGE);
    setAdded(justAdded);
    if (id === null) setScreen('formats');
    else if (editedFrom === 'cards') setScreen('cards');
    else {
      setSeenId(id);
      setScreen('seen');
    }
  }

  /** Back from a list's cards: what was added to it is not said again the next time */
  function leaveCards(to: Screen) {
    setAdded(null);
    setScreen(to);
  }

  /**
   * Deletes one of the player's lists, and goes back to them. If it was
   * the one open, the last most played cards that loaded are open again.
   */
  function deleteOwnList(id: string) {
    // Saving less never runs out of room; storage switched off forgets it anyway
    void deleteList(id);
    setLists(lists.filter((each) => each.id !== id));
    if (id === openList?.id) setLearning(lastMeta);
    // Deleted from its cards, opened from Home, the tab may be the other
    setFormatsTab('lists');
    setScreen('formats');
  }

  /**
   * Saves a new or changed list of the player's own; false if it
   * couldn't. It shows at once, before it is saved, so a change made
   * straight after it (another card taken out) starts from it.
   */
  async function saveOwnList(list: CustomList): Promise<boolean> {
    setLists((now) =>
      now.some((each) => each.id === list.id)
        ? now.map((each) => (each.id === list.id ? list : each))
        : [...now, list],
    );
    if (await saveList(list)) return true;
    // Not saved: back to the lists as they are saved
    setLists(loadLists());
    return false;
  }

  /**
   * Shows the card list's list in another order: a format's most played
   * cards with a null id, else the player's list with this id. The order
   * is saved, and the list shows from its first page again.
   */
  function chooseSort(id: string | null, sort: CardSort) {
    if (id === null) {
      void saveMetaSort(sort);
      setMetaSort(sort);
    } else {
      const list = lists.find((each) => each.id === id);
      // Sorted even if storage refuses it: it is only how the list is
      // seen, and its cards are as they were
      if (list !== undefined) void saveList({ ...list, sort });
      setLists(lists.map((each) => (each.id === id ? { ...each, sort } : each)));
    }
    setListLength(CARD_LIST_PAGE);
  }

  // The orders the card list offers: for a format's most played cards,
  // and for the list it shows, which may be one of those
  const metaSortChoice: SortChoice = {
    chosen: metaSort,
    choices: META_SORTS,
    onChoose: (sort) => chooseSort(null, sort),
  };
  const listSortChoice: SortChoice =
    listShown === null
      ? metaSortChoice
      : {
          chosen: listOrder,
          choices: OWN_SORTS,
          onChoose: (sort) => chooseSort(listShown.id, sort),
        };

  // What changes the list the card list shows, when it is the player's
  const ownShown: OwnList | null =
    listShown === null
      ? null
      : {
          list: listShown,
          // Only its own: the list added to may have been deleted since
          added: added?.id === listShown.id ? added : null,
          lists,
          onSave: saveOwnList,
          onAdd: () => editOwnList(listShown.id),
          onDelete: () => deleteOwnList(listShown.id),
        };

  // The most played cards to go back to when what is chosen fails to load
  const back = fallback(learning, lastMeta);

  // What is being learned, as Home and the card list name it
  const title = learningName(learning, lists);

  if (screen === 'edit') {
    return (
      <EditList
        lists={lists}
        target={editId}
        loaded={loaded}
        progress={progress}
        formats={legalityFormats(formats?.formats ?? [])}
        onSave={saveOwnList}
        onAdded={(justAdded) => leaveEdit(justAdded.id, justAdded)}
        onBack={(id) => leaveEdit(id, null)}
      />
    );
  }

  // A choice's cards before learning them
  if (preview !== null && screen === 'preview') {
    return (
      <CardList
        title={preview.title}
        decksTo={preview.decksTo}
        cards={previewPage}
        total={preview.cards.length}
        onMore={showMorePreview}
        sort={metaSortChoice}
        progress={progress}
        onBack={() => setScreen('formats')}
      />
    );
  }

  // One of the player's lists' cards, seen from Your lists
  if (seenList !== null && screen === 'seen') {
    return (
      <CardList
        title={seenList.name}
        decksTo={null}
        cards={listPage}
        total={seenList.ids.length}
        onMore={showMore}
        sort={listSortChoice}
        own={ownShown}
        progress={progress}
        onBack={() => leaveCards('formats')}
      />
    );
  }

  if (learning === null || screen === 'formats') {
    return (
      <Formats
        tab={formatsTab}
        onTab={setFormatsTab}
        formats={formats === null ? null : formats.formats}
        failed={formatsFailed}
        format={metaDraft.format}
        choice={metaDraft.choice}
        onChange={(chosen, choice) => setMetaDraft({ format: chosen, choice })}
        onLearn={(chosen, choice) => learn({ kind: 'meta', format: chosen, choice })}
        onSee={(seen) => {
          setPreview(seen);
          setListLength(CARD_LIST_PAGE);
          setScreen('preview');
        }}
        lists={lists}
        currentList={openList?.id ?? null}
        onLearnList={(id) => learn({ kind: 'list', id })}
        onSeeList={(id) => {
          // The cards show from the first, however far the lists were scrolled
          window.scrollTo(0, 0);
          setSeenId(id);
          setListLength(CARD_LIST_PAGE);
          setScreen('seen');
        }}
        onNewList={() => editOwnList(null)}
        onSaveList={saveOwnList}
        onDeleteList={deleteOwnList}
        onBack={learning === null ? null : goHome}
      />
    );
  }

  if (lessonCards !== null && screen === 'lesson') {
    return (
      <Lesson
        cards={lessonCards}
        moreCards={moreCards}
        progress={progress}
        onAnswer={(card, correct) =>
          setProgress((before) => recordAnswer(before, card.oracle_id, correct, localDay()))
        }
        onLessonStart={beginLesson}
        onLessonFinished={() => {
          setProgress((before) => recordLesson(before, localDay()));
          // The next lessons' cards from what this one changed
          setHeld(null);
        }}
        onDone={() => {
          // Left before its end too: what was answered counts
          setHeld(null);
          goHome();
        }}
        soundsOn={soundsOn}
      />
    );
  }

  if (screen === 'settings') {
    return (
      <Settings
        soundsOn={soundsOn}
        onToggleSounds={() => {
          // Turning sounds off ticks as it goes (the tick listener is still
          // on); turning them on ticks too, to show they are back
          if (!soundsOn) playNotes(tapNotes());
          setSoundsOn(!soundsOn);
          void saveSoundsOn(!soundsOn);
        }}
        lastBackup={lastBackup}
        onBackedUp={() => setLastBackup(localDay())}
        onBack={goHome}
      />
    );
  }

  if (shownIds !== null && screen === 'cards') {
    return (
      <CardList
        title={title}
        decksTo={decksTo}
        cards={listPage}
        total={shownIds.length}
        onMore={showMore}
        sort={listSortChoice}
        own={ownShown}
        progress={progress}
        onBack={() => leaveCards('home')}
      />
    );
  }

  return (
    <Home
      title={title}
      decksTo={decksTo}
      // Loading until the next lessons' cards are here to start one with
      cardIds={lessonCards === null ? null : shownIds}
      failed={(format !== null && failed) || lessonLoading.failed}
      fallback={back?.format ?? null}
      onChooseFallback={() => {
        if (back !== null) learn(back);
      }}
      progress={progress}
      pictures={pictures}
      onStartLesson={beginLesson}
      onSeeCards={() => {
        setListLength(CARD_LIST_PAGE);
        setScreen('cards');
      }}
      onChangeFormat={changeWhatToLearn}
      onSettings={() => setScreen('settings')}
      lastBackup={lastBackup}
      onBackedUp={() => setLastBackup(localDay())}
    />
  );
}
