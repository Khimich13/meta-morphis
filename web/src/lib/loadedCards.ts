// Cards' full data, found by oracle id. The player's lists keep only
// their cards' ids (see customLists.ts), and a list can have thousands:
// too many to load at once. So a card's data is loaded from the
// every-card files when the app needs it - for the next lessons, or as
// the card list scrolls - and kept while the app is open, so each loads
// once. A format's file has its cards' data already: they are put here
// as it loads, so every list's cards are found the same way.

import { useEffect, useMemo, useState } from 'react';

import { type Card, loadDataFile } from './cards';
import { type CardsFile } from './customLists';

/**
 * How many cards the card list shows when it opens, and how many more
 * join them each time its end comes near: a list can have thousands
 */
export const CARD_LIST_PAGE = 50;

/** The every-card file a card is in: data/cards/<the first two characters of its oracle id>.json */
export function fileKey(oracleId: string): string {
  return oracleId.slice(0, 2);
}

export class LoadedCards {
  /** By oracle id: the card, or null when its file doesn't have it */
  private readonly cards = new Map<string, Card | null>();
  /** The files being loaded, so that two asking for one at once load it once */
  private readonly loading = new Map<string, Promise<CardsFile>>();
  private readonly loadFile: (key: string) => Promise<CardsFile>;

  /** `loadFile` is for tests: the app loads data/cards/<key>.json */
  constructor(loadFile = (key: string) => loadDataFile<CardsFile>(`cards/${key}`)) {
    this.loadFile = loadFile;
  }

  /** Keeps these cards, as a format's file has them */
  put(cards: readonly Card[]): void {
    for (const card of cards) this.cards.set(card.oracle_id, card);
  }

  /**
   * The cards with these ids, in the order given, if every one has been
   * looked for; null if any hasn't. An id no file has is left out.
   */
  atHand(ids: readonly string[]): Card[] | null {
    return ids.every((id) => this.cards.has(id)) ? this.found(ids) : null;
  }

  /** Those of the cards with these ids that are here, in the order given */
  found(ids: readonly string[]): Card[] {
    return ids.flatMap((id) => this.cards.get(id) ?? []);
  }

  /**
   * Loads the files of the cards with these ids that haven't been looked
   * for yet, each file once. Only the cards asked for are kept, not the
   * rest of their files. A file that can't be loaded (e.g. offline, for
   * one never downloaded) leaves its cards out, to be asked for again
   * the next time. Never fails.
   */
  async load(ids: readonly string[]): Promise<void> {
    const wanted = ids.filter((id) => !this.cards.has(id));
    const keys = new Set(wanted.map(fileKey));
    await Promise.all(
      [...keys].map(async (key) => {
        let file: CardsFile;
        try {
          file = await this.file(key);
        } catch {
          return;
        }
        const inFile = new Map(file.cards.map((card) => [card.oracle_id, card]));
        for (const id of wanted) {
          if (fileKey(id) === key) this.cards.set(id, inFile.get(id) ?? null);
        }
      }),
    );
  }

  private file(key: string): Promise<CardsFile> {
    let file = this.loading.get(key);
    if (file === undefined) {
      file = this.loadFile(key).finally(() => this.loading.delete(key));
      this.loading.set(key, file);
    }
    return file;
  }
}

/** What useCards gives */
export interface CardsLoading {
  /** Null while they load */
  cards: readonly Card[] | null;
  /** None of them could be loaded: e.g. offline, for cards never downloaded */
  failed: boolean;
}

/**
 * The cards with these ids, in the order given: at once when every one
 * is at hand, else once their files have loaded - without those whose
 * file couldn't be. Null ids ask for none. With `keep`, the cards given
 * for the ids before stay while the new ones load: as the card list
 * grows, or when a lesson's end changes the next lessons' cards.
 */
export function useCards(
  ids: readonly string[] | null,
  store: LoadedCards,
  keep = false,
): CardsLoading {
  const atHand = useMemo(() => (ids === null ? null : store.atHand(ids)), [ids, store]);
  // The cards last given, and the ids they are for
  const [given, setGiven] = useState<{
    ids: readonly string[];
    cards: readonly Card[];
  } | null>(null);

  useEffect(() => {
    if (ids === null) {
      setGiven(null);
      return;
    }
    if (atHand !== null) {
      setGiven({ ids, cards: atHand });
      return;
    }
    // New ids before these load make this load stale: its cards must not
    // replace theirs
    let stale = false;
    void store.load(ids).then(() => {
      if (!stale) setGiven({ ids, cards: store.found(ids) });
    });
    return () => {
      stale = true;
    };
  }, [ids, atHand, store]);

  if (ids === null) return { cards: null, failed: false };
  if (atHand !== null) return { cards: atHand, failed: false };
  if (given?.ids === ids) {
    return { cards: given.cards, failed: ids.length > 0 && given.cards.length === 0 };
  }
  return { cards: keep ? (given?.cards ?? null) : null, failed: false };
}
