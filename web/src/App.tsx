import { useCallback, useEffect, useMemo, useState } from 'react';

import './App.css';
import { type Card, loadCards } from './lib/cards';
import { isCustomList } from './lib/customLists';
import { filterListIds, type Filters, isFilterList, type SavedList } from './lib/filterLists';
import { type FormatsFile, loadFormats, startFormat } from './lib/formats';
import { LoadedCards, useCards } from './lib/loadedCards';
import { type MetaChoice, metaCards, metaListName } from './lib/metaLists';
import { learningOrder, nextLessonIds } from './lib/nextLessons';
import { cardsByFormat, formatCards, savePictures } from './lib/offline';
import { localDay, type Progress, recordAnswer, recordLesson } from './lib/progress';
import {
  loadFormat,
  loadLists,
  loadMetaChoice,
  loadOpenList,
  loadOrderSeed,
  loadProgress,
  loadSoundsOn,
  saveFormat,
  saveLists,
  saveMetaChoice,
  saveOpenList,
  saveProgress,
  saveSoundsOn,
} from './lib/storage';
import { useAppUpdate } from './lib/update';
import AddCards from './screens/AddCards';
import CardList from './screens/CardList';
import EditList from './screens/EditList';
import Formats, { type FormatsTab } from './screens/Formats';
import Home from './screens/Home';
import Lesson from './screens/Lesson';
import NewFilterList from './screens/NewFilterList';

/**
 * How many cards the card list shows when it opens, and how many more
 * join them each time its end comes near: a list can have thousands
 */
const CARD_LIST_PAGE = 50;

/** The card list's cards before its first page has loaded */
const NO_CARDS: readonly Card[] = [];

/** Which screen is showing */
type Screen = 'home' | 'lesson' | 'cards' | 'formats' | 'add' | 'edit' | 'filters';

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
  // The chosen format; null until the player has chosen one
  const [format, setFormat] = useState(() =>
    startFormat(loadFormat(), Object.keys(progress.cards).length > 0),
  );
  // Which of that format's most played cards to learn: how many, of
  // which colors and types (see lib/metaLists.ts)
  const [metaChoice, setMetaChoice] = useState(loadMetaChoice);
  // The player's own lists, of cards (lib/customLists.ts) and of filters
  // (lib/filterLists.ts)
  const [lists, setLists] = useState(loadLists);
  // The id of the one open instead of the format's list, if any
  const [openId, setOpenId] = useState(loadOpenList);
  const openList = lists.find((list) => list.id === openId) ?? null;
  // An open list of cards has their ids with it; a filter list's are
  // worked out when it opens. Its filters as text, so that renaming it,
  // which makes a new object, doesn't work them out again.
  const ownIds = openList !== null && !isFilterList(openList) ? openList.ids : null;
  const openFilters =
    openList !== null && isFilterList(openList) ? JSON.stringify(openList.filters) : null;
  // The list the add screen adds to at first, null for a new one, and
  // the screen it goes back to
  const [addTarget, setAddTarget] = useState<string | null>(null);
  const [addFrom, setAddFrom] = useState<Screen>('formats');
  // The Formats screen's tab. Kept here, as the screen closes when Add
  // cards or a new filter list opens from it: Back finds it as it was.
  const [formatsTab, setFormatsTab] = useState<FormatsTab>(openList !== null ? 'lists' : 'meta');
  // The last format whose cards loaded; the way back when a new one fails.
  // The one saved had loaded.
  const [lastLoaded, setLastLoaded] = useState(loadFormat);
  // The formats that have card data; null until loaded
  const [formats, setFormats] = useState<FormatsFile | null>(null);
  const [formatsFailed, setFormatsFailed] = useState(false);
  // Every format's cards, for wrong answers from beyond the list being
  // learned; empty until loaded, see cardsByFormat
  const [pool, setPool] = useState<Record<string, Card[]>>({});
  // Every card the chosen format plays; null until they have arrived
  const [cards, setCards] = useState<Card[] | null>(null);
  // The open filter list's cards' ids, once worked out
  const [filterIds, setFilterIds] = useState<string[] | null>(null);
  // Cards' full data, as lessons and the card list need it: a format's
  // cards from its file, the others from the every-card files, a few at a
  // time (see lib/loadedCards.ts)
  const [loaded] = useState(() => new LoadedCards());
  // The day of the newest decks the format was counted from, if the file says
  const [decksTo, setDecksTo] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>(
    format === null && openList === null ? 'formats' : 'home',
  );
  // Whether answers make a sound, see lib/sounds.ts
  const [soundsOn, setSoundsOn] = useState(loadSoundsOn);
  // How many card pictures are saved on the device, out of how many
  const [pictures, setPictures] = useState({ saved: 0, total: 0 });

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

  // Runs whenever the chosen format changes: load its cards. Not while one
  // of the player's own lists is open.
  const listOpen = openList !== null;
  useEffect(() => {
    if (format === null || listOpen) return;
    // A switch before the file arrives makes this load stale: its result
    // must not replace the newer format's cards
    let stale = false;
    setCards(null);
    setFailed(false);
    loadCards(format)
      .then((file) => {
        if (stale) return;
        loaded.put(file.cards);
        setCards(file.cards);
        setDecksTo(file.decks_to);
        // Remembered only once it has loaded, so the app never reopens
        // on a format it can't show
        saveFormat(format);
        setLastLoaded(format);
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    // React runs this before the effect runs again for the next format
    return () => {
      stale = true;
    };
  }, [format, listOpen, loaded]);

  // Runs whenever a filter list opens or its filters change: work out its
  // cards. They can fail to load, as a format's list can (e.g. offline,
  // for a list never opened before).
  useEffect(() => {
    if (openFilters === null) return;
    let stale = false;
    setFilterIds(null);
    setFailed(false);
    filterListIds(JSON.parse(openFilters) as Filters)
      .then((found) => {
        if (!stale) setFilterIds(found);
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [openFilters]);

  // The cards being learned, by oracle id, in the list's order: those an
  // open list of cards holds, those worked out for a filter list, or the
  // format's most played that the player chose. The same array until one
  // of those changes, so their cards aren't looked up again on every
  // render.
  const shownIds = useMemo(() => {
    if (ownIds !== null) return ownIds;
    if (openFilters !== null) return filterIds;
    if (cards === null) return null;
    return metaCards(cards, metaChoice).map((card) => card.oracle_id);
  }, [ownIds, openFilters, filterIds, cards, metaChoice]);

  // Those cards in the order new ones are learned, and those of them the
  // next lessons ask (see nextLessons.ts): every card of a list of up to
  // 200 - the same array whatever the progress, so its pictures aren't
  // checked again after each lesson - and the next 50 of a bigger one
  const learning = useMemo(
    () => (shownIds === null ? null : learningOrder(shownIds, orderSeed)),
    [shownIds, orderSeed],
  );
  const lessonProgress = held?.progress ?? progress;
  const lessonDay = held?.today ?? localDay();
  const lessonIds = useMemo(
    () => (learning === null ? null : nextLessonIds(learning, lessonProgress, lessonDay)),
    [learning, lessonProgress, lessonDay],
  );
  // Their cards' data. On the lesson screen, the cards before stay while
  // a lesson's end brings in others, so the lesson isn't taken away.
  const lessonLoading = useCards(lessonIds, loaded, screen === 'lesson');
  const lessonCards = lessonLoading.cards;

  // How many of the list's cards the card list asks for, from the first:
  // a page when it opens, then a page more than it shows each time its
  // end comes near. Asked again while a page loads, it asks no further.
  const [listLength, setListLength] = useState(CARD_LIST_PAGE);
  const pageIds = useMemo(
    () => (screen === 'cards' ? (shownIds?.slice(0, listLength) ?? null) : null),
    [screen, shownIds, listLength],
  );
  // The cards shown stay while more load
  const listPage = useCards(pageIds, loaded, true).cards ?? NO_CARDS;
  const showMore = useCallback(
    () => setListLength((before) => Math.max(before, listPage.length + CARD_LIST_PAGE)),
    [listPage.length],
  );

  // Where a lesson's wrong answers come from beyond its cards: the other
  // cards of the format being learned first - a format's list's, or a
  // filter list's format's; none for a list of cards, nor for a filter
  // list of every card - then every format's (see makeQuestion)
  const answersFormat =
    openList === null ? format : isFilterList(openList) ? openList.filters.format : null;
  const moreCards = useMemo(() => {
    const everyFormat = Object.values(pool).flat();
    const sameFormat = answersFormat !== null ? (pool[answersFormat] ?? []) : [];
    return [sameFormat, everyFormat];
  }, [pool, answersFormat]);

  // Once a list's cards are here, save the pictures of those the next
  // lessons ask for offline use, keeping those of the format's other
  // cards - or, for one of the player's own lists, none else; a switch,
  // or a lesson's end on a big list, stops the saving for the cards
  // before. lastLoaded is set along with the format's cards, so it names
  // their format; undefined before any has loaded, when the cards here
  // are still a closed list's.
  const keepFormat = listOpen ? null : (lastLoaded ?? undefined);
  useEffect(() => {
    if (lessonCards === null || keepFormat === undefined) return;
    let stopped = false;
    setPictures({ saved: 0, total: 0 });
    savePictures(
      lessonCards,
      () => (keepFormat === null ? Promise.resolve([]) : formatCards(keepFormat)),
      (saved, total) => setPictures({ saved, total }),
      () => stopped,
    ).catch(() => {
      // The browser refused to store them (some private windows do, or the
      // disk is full): the app still works online
    });
    return () => {
      stopped = true;
    };
  }, [lessonCards, keepFormat]);

  // Switch to a newly published version of the app, but never mid-lesson
  useAppUpdate(screen !== 'lesson');

  // Runs after every change to the progress, so it is never lost
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const goHome = () => setScreen('home');

  /** Starts a lesson, from Home or from the end of the one before */
  function beginLesson() {
    setHeld({ progress, today: localDay() });
    setScreen('lesson');
  }

  /** The Formats screen, on the tab of what is being learned now */
  function changeWhatToLearn() {
    setFormatsTab(openList !== null ? 'lists' : 'meta');
    setScreen('formats');
  }

  function chooseFormat(chosen: string) {
    setFormat(chosen);
    openOwnList(null);
    setScreen('home');
  }

  /** Opens a format's most played cards, as chosen on the Formats screen */
  function learnMeta(chosen: string, choice: MetaChoice) {
    setMetaChoice(choice);
    saveMetaChoice(choice);
    chooseFormat(chosen);
  }

  /** Opens one of the player's own lists, or with null, the format's again */
  function openOwnList(id: string | null) {
    setOpenId(id);
    saveOpenList(id);
    if (id !== null) setScreen('home');
  }

  function addCards(target: string | null, from: Screen) {
    setAddTarget(target);
    setAddFrom(from);
    setScreen('add');
  }

  /**
   * Deletes the open list of the player's own, and goes back to the
   * format's list - or to choosing one, if none was ever chosen
   */
  function deleteOpenList() {
    if (openList === null) return;
    const after = lists.filter((each) => each.id !== openList.id);
    // Saving less never runs out of room; storage switched off forgets it anyway
    saveLists(after);
    setLists(after);
    openOwnList(null);
    setScreen(format === null ? 'formats' : 'home');
  }

  /** Saves a new or changed list of the player's own; false if it couldn't */
  function saveOwnList(list: SavedList): boolean {
    const had = lists.some((each) => each.id === list.id);
    const after = had ? lists.map((each) => (each.id === list.id ? list : each)) : [...lists, list];
    if (!saveLists(after)) return false;
    setLists(after);
    return true;
  }

  // A format whose cards did load, to go back to when the list chosen now
  // fails to: another format, or any for a filter list
  const fallback =
    lastLoaded !== null && (openList !== null || lastLoaded !== format) ? lastLoaded : null;

  // What is being learned, as Home and the card list name it: the
  // player's own list, or the format's most played
  const title =
    openList !== null ? openList.name : format !== null ? metaListName(format, metaChoice) : '';

  if (screen === 'edit' && openList !== null) {
    return (
      <EditList
        // A fresh screen for each list, so it starts from that list's name
        key={openList.id}
        list={openList}
        loaded={loaded}
        formats={formats?.formats ?? []}
        onSave={saveOwnList}
        onDelete={deleteOpenList}
        onBack={goHome}
      />
    );
  }

  if (screen === 'filters') {
    return (
      <NewFilterList
        formats={formats?.formats ?? []}
        startFormat={format}
        onSave={saveOwnList}
        onOpen={openOwnList}
        onBack={() => setScreen('formats')}
      />
    );
  }

  if (screen === 'add') {
    return (
      <AddCards
        // A filter list can't take cards
        lists={lists.filter(isCustomList)}
        target={addTarget}
        onSave={saveOwnList}
        onOpen={openOwnList}
        onBack={() => setScreen(addFrom)}
      />
    );
  }

  if ((format === null && openList === null) || screen === 'formats') {
    return (
      <Formats
        tab={formatsTab}
        onTab={setFormatsTab}
        formats={formats === null ? null : formats.formats}
        failed={formatsFailed}
        format={format}
        choice={metaChoice}
        onLearn={learnMeta}
        lists={lists}
        currentList={openList?.id ?? null}
        onChooseList={openOwnList}
        onAddCards={() => addCards(null, 'formats')}
        onNewFilterList={() => setScreen('filters')}
        onBack={format === null && openList === null ? null : goHome}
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

  if (shownIds !== null && screen === 'cards') {
    return (
      <CardList
        title={title}
        decksTo={listOpen ? null : decksTo}
        cards={listPage}
        total={shownIds.length}
        onMore={showMore}
        progress={progress}
        onBack={goHome}
      />
    );
  }

  return (
    <Home
      title={title}
      decksTo={listOpen ? null : decksTo}
      onAddCards={openList !== null && ownIds !== null ? () => addCards(openList.id, 'home') : null}
      onEditList={listOpen ? () => setScreen('edit') : null}
      // Loading until the next lessons' cards are here to start one with
      cardIds={lessonCards === null ? null : shownIds}
      failed={(ownIds === null && failed) || lessonLoading.failed}
      fallback={fallback}
      onChooseFallback={chooseFormat}
      progress={progress}
      pictures={pictures}
      onStartLesson={beginLesson}
      onSeeCards={() => {
        setListLength(CARD_LIST_PAGE);
        setScreen('cards');
      }}
      onChangeFormat={changeWhatToLearn}
      soundsOn={soundsOn}
      onToggleSounds={() => {
        setSoundsOn(!soundsOn);
        saveSoundsOn(!soundsOn);
      }}
    />
  );
}
