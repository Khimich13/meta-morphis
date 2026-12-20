// The shape of web/public/data/<format>.json.
// Mirrors ExportCard and Played in meta_morphis/export_card.py and
// ExportFile in meta_morphis/export.py - change them together.
// tests/test_web_shapes.py fails when their fields differ.

/**
 * Where the app cuts a side's artwork from, when the artwork from
 * Scryfall isn't all a question should show: the side's large picture,
 * or a split card's crop of both halves' artwork, and the artwork's
 * place on it as [left, top, width, height] shares
 */
export interface ArtFrom {
  picture: string;
  box: [number, number, number, number];
}

/**
 * A double-faced card's back, for questions about its artwork, and a
 * transform card's about its full picture too
 */
export interface BackSide {
  /** The back side's artwork alone */
  art: string;
  /** Who painted it */
  artist: string;
  /** Where the artwork sits on the back's picture, like Card's art_box */
  art_box: [number, number, number, number] | null;
  /** As Card's art_from */
  art_from: ArtFrom | null;
  /**
   * Where the name sits on the back's picture, like Card's name_box and
   * name_text_boxes. Null for every back but a transform card's, which
   * shows only its own name.
   */
  name_box: [number, number, number, number] | null;
  name_text_boxes: [number, number, number, number][];
  /** The back's own type, as Card's type: Insectile Aberration's "creature" */
  type: string;
}

/**
 * The second, smaller spell printed on an adventure or prepare card:
 * Petty Theft on Brazen Borrower. A question may ask about it instead of
 * the main part, by the full picture only - the artwork is the main
 * part's - with the main part's name left in sight.
 */
export interface SpellPart {
  name: string;
  /**
   * Where its name sits on the card's picture, like Card's name_box and
   * name_text_boxes. Null when it can't be covered everywhere it shows:
   * then the spell is never asked about.
   */
  name_box: [number, number, number, number] | null;
  name_text_boxes: [number, number, number, number][];
  /** Its own type, as Card's type: "instant" or "sorcery" */
  type: string;
}

/**
 * One half of a split card printed sideways, of an aftermath card or of a
 * flip card: Wear on Wear // Tear, a Room's door, Memory on Commit //
 * Memory, or Tok-Tok, Volcano Born, printed upside down on Akki
 * Lavarunner. A question asks about one half at a time, with the other
 * half's name left in sight, unless it gives this one's away (see
 * other_name_box).
 */
export interface CardHalf {
  name: string;
  /**
   * Where its name sits on the card's picture as stored - upright, the
   * name running up the side - like Card's name_box. Null when it can't
   * be covered, and always on an aftermath card: then the half is asked
   * about by its artwork only.
   */
  name_box: [number, number, number, number] | null;
  /** Where else its name is printed, like Card's name_text_boxes: only on a flip card */
  name_text_boxes: [number, number, number, number][];
  /**
   * Where the other half's name sits, on a flip card where the two share
   * a word and either gives the other away: Erayo, Soratami Ascendant and
   * Erayo's Essence. Covered too then, and where the text prints it, by
   * name_text_boxes. Null on every other card.
   */
  other_name_box: [number, number, number, number] | null;
  /** Its own type, as Card's type: "instant" on Wear, "Room" on a door */
  type: string;
  /**
   * Where its artwork is cut from: its part of Card's `art`, which holds
   * both halves'. Null on a flip card, whose halves share the one artwork.
   */
  art_from: ArtFrom | null;
  /**
   * Where its artwork sits on the card's picture as stored, like Card's
   * art_box: on a card printed sideways and an aftermath card's second
   * half, the artwork's shape turned (see CardPart's artTurn). Null on a
   * special or joke printing.
   */
  art_box: [number, number, number, number] | null;
}

/** A card's mana cost, for the question about it */
export interface CostPart {
  /** As Scryfall writes it: "{1}{U}{U}" */
  mana_cost: string;
  /** Where it sits in the title bar on the front picture, like name_box */
  box: [number, number, number, number];
}

/** A card's power and toughness, for the question about them */
export interface PowerToughness {
  /** As printed, always whole numbers: "2" and "3" on a 2/3 */
  power: string;
  toughness: string;
  /** Where they sit in the box at the bottom right of the front picture, like name_box */
  box: [number, number, number, number];
}

/** A creature's types, for the question about them */
export interface CreatureType {
  /** As the type line prints them after the dash: ["Goblin", "Warrior"] */
  types: string[];
  /** Where the type line sits on the front picture, up to just before its set symbol, like name_box */
  box: [number, number, number, number];
}

/** How much one format plays one card, from the format's count of its decks */
export type Played = [
  /**
   * Its place in the count, 1 for the most played. A place may be
   * skipped, by a name in the count that is no card.
   */
  rank: number,
  /**
   * The share of decks that play it, in percent: 45.2. Null for a format
   * ranked by EDHREC (Commander), which counts no decks.
   */
  percent: number | null,
];

export interface Card {
  oracle_id: string;
  name: string;
  /** One picture per physical side: two for a double-faced card */
  images: string[];
  /**
   * The same pictures larger, loaded only when the player zooms into the
   * card (see lib/largePictures.ts). Empty when Scryfall lacks one.
   */
  large_images: string[];
  /**
   * Where the artwork sits on the front picture, as shares of its width
   * and height: [left, top, width, height]. Null for a card without a
   * single art box (a split card), or shown in a special or joke printing,
   * whose frame isn't measured. A joke printing in the plain modern frame
   * (most of Unfinity's) has one.
   */
  art_box: [number, number, number, number] | null;
  /**
   * Where the name sits in the title bar on the front picture, as shares of
   * its width and height: [left, top, width, height]. The app covers it,
   * and name_text_boxes, to ask which card it is from the full picture.
   * Null when the name can't be covered everywhere it shows, or the
   * printing's frame isn't measured (like art_box): then the card is
   * asked about by its artwork only.
   */
  name_box: [number, number, number, number] | null;
  /**
   * Where else the name is printed on the front picture, in the text box:
   * one [left, top, width, height] for each line a name runs over. Empty
   * when it isn't.
   */
  name_text_boxes: [number, number, number, number][];
  /** The front side's artwork alone */
  art: string;
  /** Who painted it - shown wherever the artwork appears by itself */
  artist: string;
  /**
   * Where the app cuts the front's artwork from instead of showing `art`,
   * which then catches text around it. Null for nearly every card.
   */
  art_from: ArtFrom | null;
  /**
   * For each picture in `images`: whether that side is printed sideways
   * (a split card, a battle's front), to be read turned a quarter
   * clockwise.
   */
  horizontal: boolean[];
  /**
   * An aftermath card (Rags // Riches): upright, but for its second half,
   * printed turned a quarter the other way from a split card's, to be
   * read with the card turned a quarter counterclockwise
   */
  aftermath: boolean;
  /**
   * A flip card (Akki Lavarunner // Tok-Tok, Volcano Born): its second
   * half is printed upside down on its one side, so a question about that
   * half, and its answer, show the card turned around (see CardPart's
   * turned)
   */
  flip: boolean;
  /**
   * A card melded from two others (Brisela, Voice of Nightmares): those
   * two. Nothing on its picture names them, so the large view does (see
   * meldNote). Empty for every other card.
   */
  melded_from: string[];
  /**
   * One of the two (Bruna, the Fading Light): the card they meld into,
   * printed in halves on their backs, which the app doesn't show. Null
   * for every other card.
   */
  melds_into: string | null;
  /**
   * Which half of the melded card's picture, the second of `images`, a
   * card that melds shows as its back: "top", with the name, or
   * "bottom", with the text box. Printed turned a quarter clockwise, so
   * it reads turned a quarter counterclockwise (see readingTurn). Null
   * for every other card, and one with no back to show. Never asked
   * about: it is half a card.
   */
  meld_half: 'top' | 'bottom' | null;
  /**
   * A double-faced card's back side, which a question may show instead
   * of the front: by its artwork, or a transform card's by its full
   * picture too. Null for a card with one side, or whose back lacks its
   * artwork.
   */
  back: BackSide | null;
  /**
   * An adventure's or prepare card's spell. Then name_box and
   * name_text_boxes are the main part's alone. Null for every other
   * card.
   */
  spell: SpellPart | null;
  /**
   * A split card's two halves, printed sideways or an aftermath card's,
   * first half first, each asked about by itself: by its part of `art`
   * (see halfArt), or by the full picture with its name covered. A flip
   * card's too, the upright one first, which share all of `art`. Null for
   * every other card, which is asked about whole.
   */
  halves: [CardHalf, CardHalf] | null;
  /**
   * The one type the question about the full picture names it by:
   * "creature", "land", "planeswalker", "battle", "artifact",
   * "enchantment", "instant", "sorcery", "Room" or "card". The front's
   * on a double-faced card, the main part's on one with a spell.
   */
  type: string;
  /**
   * The mana cost, which a question may cover on the full card to ask
   * what it costs: only on a card with one side and one cost, in a frame
   * whose title bar is measured. Null on every other card.
   */
  cost: CostPart | null;
  /**
   * The power and toughness, which a question may cover on the full card
   * to ask what they are: only on a card with one side whose box for
   * them is measured, and only when both are whole numbers. Null on
   * every other card.
   */
  power_toughness: PowerToughness | null;
  /**
   * The creature types, which a question may cover on the full card to
   * ask what they are: only on a creature with one side whose type line
   * is measured, and whose name doesn't hold them all. Null on every
   * other card.
   */
  creature_type: CreatureType | null;
  // The rest is what filters pick cards by, and lists sort them by, as
  // the search file has them too (see search.ts)
  /**
   * The card's own colors, not its color identity, as letters in WUBRG
   * order: "UR" on Fire // Ice, "" on a colorless card. A double-faced
   * card's are its front's: Westvale Abbey is colorless.
   */
  colors: string;
  /** Both halves added up on a split card, the front's on a double-faced card */
  mana_value: number;
  /**
   * Every face's whole type line, joined by " // ": "Legendary Creature —
   * Goblin Warrior", "Creature — Giant // Instant — Adventure". The Type
   * line filter finds a word on any face; the Types filter reads the
   * front's (see filters.ts).
   */
  type_line: string;
  /** The formats it is legal in, of those the app teaches */
  legal_in: string[];
  /**
   * The day it was first printed, e.g. "1993-08-05"; a day still to come
   * on a card being previewed. Null if Scryfall gives no day.
   */
  first_printed: string | null;
  /** EDHREC's rank: 1 for the most played in Commander. Null if unranked. */
  edhrec_rank: number | null;
  /** How much each format plays it, only the formats that do: {} for most cards */
  played: Record<string, Played>;
}

export interface CardFile {
  format: string;
  /**
   * The day every deck up to was counted, the newest with a Magic
   * Online event, e.g. "2026-11-19". Null if not known.
   */
  decks_to: string | null;
  /**
   * Every card the format's decks play, the most played first: its
   * lists of most played cards are cut from them (see metaLists.ts)
   */
  cards: Card[];
}

/** Loads a format's file of cards: "pauper" loads data/pauper.json */
export function loadCards(format: string): Promise<CardFile> {
  return loadDataFile(format);
}

/** Must match the cacheName for card files in vite.config.ts */
export const DATA_CACHE = 'card-data';

/**
 * Loads data/<name>.json and saves a copy on the device for offline use.
 * The service worker saves it too when it handles the download, but on
 * the very first visit the page loads its first files before the service
 * worker has started, and they would be missing offline.
 */
export async function loadDataFile<T>(name: string): Promise<T> {
  const path = `data/${name}.json`;
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Could not load ${name}.json (HTTP ${response.status})`);
  }
  if ('caches' in window) {
    // A copy of this same download, under the full address the app asks
    // for, so the service worker finds it
    const copy = response.clone();
    caches
      .open(DATA_CACHE)
      .then((cache) => cache.put(new URL(path, window.location.href), copy))
      .catch(() => {
        // The browser refused to store it: the app still works online
      });
  }
  return response.json();
}

/** "1 card", "1,936 cards" */
export function cardCount(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? 'card' : 'cards'}`;
}

/**
 * A day such as a list's decks_to, written the device's own way without
 * the year: "2026-11-19" is "Nov 19" in American English. Null if
 * there is no day or it isn't one.
 */
export function shortDay(day: string | null, locales?: string): string | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (parts === null) return null;
  const [, year, month, date] = parts.map(Number);
  // Made from its parts: Date.parse would take it as midnight in London,
  // which is still the day before in America
  return new Date(year, month - 1, date).toLocaleDateString(locales, {
    month: 'short',
    day: 'numeric',
  });
}

/** Formats whose name isn't their file's capitalized */
const FORMAT_LABELS: Readonly<Record<string, string>> = { cedh: 'cEDH' };

/** A format's name for showing on screen: "pauper" → "Pauper", "cedh" → "cEDH" */
export function formatLabel(format: string): string {
  return FORMAT_LABELS[format] ?? format.charAt(0).toUpperCase() + format.slice(1);
}

/**
 * Whether the card has something else to show at a tap on its flip
 * button: a double-faced card its back, a flip card its half printed
 * upside down, with the card turned around. `showingBack`, below and in
 * the components, is true while that is what shows.
 */
export function turnsOver(card: Card): boolean {
  return card.images.length > 1 || card.flip;
}

/** True when the side being looked at is printed sideways */
export function isHorizontal(card: Card, showingBack: boolean): boolean {
  // A flip card turned around still shows its one side
  return card.horizontal[showingBack && !card.flip ? 1 : 0];
}

/** A quarter turn that reads a card, or none */
export type ReadingTurn = 'clockwise' | 'counterclockwise' | null;

/**
 * The quarter turn that reads the side being looked at, or the part of it
 * printed sideways: clockwise for a side printed sideways, the other way
 * for an aftermath card's second half and a meld card's back. Null for an
 * upright side.
 */
export function readingTurn(card: Card, showingBack: boolean): ReadingTurn {
  if (isHorizontal(card, showingBack)) return 'clockwise';
  if (showingBack && hasMeldBack(card)) return 'counterclockwise';
  return card.aftermath ? 'counterclockwise' : null;
}

/** True for a card that melds, whose back is half the melded card's picture */
export function hasMeldBack(card: Card): boolean {
  return card.meld_half !== null && card.images.length > 1;
}

/**
 * The line under a meld card in the large view, which names what its
 * picture doesn't: "Melded from Bruna, the Fading Light and Gisela, the
 * Broken Blade" under Brisela, "Melds into Brisela, Voice of Nightmares"
 * under either of those two, and "Part of Brisela, Voice of Nightmares"
 * while its back shows, which is half of Brisela's picture, without its
 * name on the bottom half. Null for every other card.
 */
export function meldNote(card: Card, showingBack: boolean): string | null {
  // "and" alone between the names, which have commas of their own
  if (card.melded_from.length > 0) return `Melded from ${card.melded_from.join(' and ')}`;
  if (card.melds_into === null) return null;
  return showingBack ? `Part of ${card.melds_into}` : `Melds into ${card.melds_into}`;
}

/**
 * A card's shape, its width over its height: Scryfall's pictures are 488
 * by 680. The CSS has the same as --card-ratio, in App.css.
 */
export const CARD_RATIO = 488 / 680;

/**
 * Where the artwork is on a side printed sideways (split cards, Rooms),
 * in the picture as it is stored - upright, with the card's writing
 * running up the side: left, top, width, height, as shares of the
 * card's width and height, like art_box. Turned the right way up, a
 * quarter clockwise, its top left corner becomes the artwork's top right
 * one. Measured on Wear // Tear and Unholy Annex on 2026-11-05 and
 * 2026-11-07, whose art areas are within 2% of each other. Used where a
 * split card's halves have no art_box of their own, and for battles.
 */
export const SIDEWAYS_ART_BOX = [0.145, 0.05, 0.39, 0.85];

/**
 * A box, as [left, top, width, height] shares of a picture, where it is
 * once the picture is turned around, upside down
 */
export function turnedAround([left, top, width, height]: readonly number[]): number[] {
  return [1 - left - width, 1 - top - height, width, height];
}

/** A side's artwork, as a question shows it by itself */
export interface ArtSide {
  art: string;
  artist: string;
  art_from: ArtFrom | null;
}

const halfArts = new WeakMap<Card, ArtSide[]>();

/**
 * One half of a split card's artwork: Scryfall's crops both, side by
 * side as the card is read, the first half's on the left. Cut by the app
 * from that picture where the half says (see CardHalf's art_from), or for
 * a flip card's half, the whole artwork, which both share; the
 * same object each time for the same card and half, so the cut isn't
 * made again on every render.
 */
export function halfArt(card: Card, half: number): ArtSide {
  let sides = halfArts.get(card);
  if (!sides) {
    sides = (card.halves ?? []).map((each): ArtSide => ({
      art: card.art,
      artist: card.artist,
      art_from: each.art_from,
    }));
    halfArts.set(card, sides);
  }
  return sides[half];
}

/**
 * The name of the side being looked at: on a meld card's back, the card
 * it melds into. A double-faced card's name is
 * its two face names joined by " // ", in the same order as its two
 * pictures. A flip card's is its two halves' names, of which the one the
 * right way up counts. A split card has " // " in its name too, but both
 * halves are printed on its one side, so it keeps its full name.
 */
export function visibleName(card: Card, showingBack: boolean): string {
  // Half of the melded card, the card it is part of
  if (showingBack && hasMeldBack(card) && card.melds_into !== null) return card.melds_into;
  const faces = card.name.split(' // ');
  if (!turnsOver(card) || faces.length !== 2) return card.name;
  return showingBack ? faces[1] : faces[0];
}

/**
 * The part of a card a question asks about:
 *   main          - the card itself: a double-faced card's front, an
 *                   adventure's or prepare card's main part
 *   back          - a double-faced card's back side
 *   spell         - an adventure's or prepare card's spell
 *   first, second - a split card's halves, as stored, or a flip card's
 *                   upright and flipped ones (see halves)
 */
export type Part = 'main' | 'back' | 'spell' | 'first' | 'second';

/**
 * The parts of the card a question can ask about: a split or flip card's
 * two halves, an adventure's or prepare card's main part and its spell -
 * when the spell's name can be covered - a double-faced card's two
 * sides, or any other card whole
 */
export function partsOf(card: Card): Part[] {
  if (card.halves) return ['first', 'second'];
  if (card.spell?.name_box) return ['main', 'spell'];
  if (card.back) return ['main', 'back'];
  return ['main'];
}

/**
 * Everything about the part of a card a question asks about that hangs
 * on which part it is (see Part), worked out in one place by partOf
 */
export interface CardPart {
  /**
   * Its name, on its answer button: one side's on a double-faced card
   * (see visibleName), the spell's or the main part's alone on a card
   * with a spell, one half's on a split or flip card. Any other card's
   * whole name.
   */
  name: string;
  /** Its own type, which the question about its full picture names: "Name the creature" */
  type: string;
  /**
   * Where its name sits on its picture, which the question about the
   * full picture covers, like Card's name_box: null when the name can't
   * be covered everywhere it shows, and then it isn't asked that way
   */
  nameBox: [number, number, number, number] | null;
  /** Where else its name is printed on its picture, like Card's name_text_boxes */
  nameTextBoxes: [number, number, number, number][];
  /**
   * Where the other half's name sits when it gives this one's away, and
   * is covered too (see CardHalf's other_name_box). Null for nearly every
   * card.
   */
  otherNameBox: [number, number, number, number] | null;
  /** Its artwork, as the question about the artwork shows it */
  artwork: ArtSide;
  /**
   * Where its artwork sits on its picture, where the artwork lands
   * after an answer: its art box, or on a side printed sideways, the
   * art area as stored, a split card's half's alone. Null when not
   * known.
   */
  artBox: number[] | null;
  /**
   * The quarter turn its artwork is printed at on its picture as stored,
   * which the artwork takes as it lands: counterclockwise on a side
   * printed sideways (see Card's horizontal), clockwise on an aftermath
   * card's second half. Null for artwork printed upright.
   */
  artTurn: ReadingTurn;
  /**
   * Printed upside down, as a flip card's second half: the question and
   * the answer show the card, and its artwork, turned around
   */
  turned: boolean;
  /** Whether it is on a double-faced card's back, the second of `images` */
  back: boolean;
  /** The picture of the side it is on */
  picture: string;
}

/**
 * What a question shows and names for this part of the card (see
 * CardPart). A spell shares the main part's picture and artwork; a split
 * card's halves share the one picture, each with its part of the
 * artwork (see halfArt), and a flip card's share both.
 */
export function partOf(card: Card, part: Part): CardPart {
  const back = part === 'back' ? card.back : null;
  const side = back ? 1 : 0;
  const sideways = card.horizontal[side];
  const onSide = {
    back: back !== null,
    picture: card.images[side],
    artBox: sideways ? SIDEWAYS_ART_BOX : (back ?? card).art_box,
    artTurn: sideways ? ('counterclockwise' as const) : null,
    otherNameBox: null,
    turned: false,
  };
  const half = part === 'first' ? 0 : part === 'second' ? 1 : null;
  if (half !== null && card.halves) {
    const { name, type, name_box, name_text_boxes, other_name_box, art_box } = card.halves[half];
    // An aftermath card's second half is printed turned the other way
    const turnedBack = card.aftermath && half === 1;
    return {
      ...onSide,
      artBox: art_box,
      artTurn: turnedBack ? 'clockwise' : onSide.artTurn,
      name,
      type,
      turned: card.flip && half === 1,
      nameBox: name_box,
      // Only a flip card's: a split card's half whose name may be printed
      // in its text too has no name_box, so it is never asked about by its
      // picture
      nameTextBoxes: name_text_boxes,
      otherNameBox: other_name_box,
      artwork: halfArt(card, half),
    };
  }
  if (part === 'spell' && card.spell) {
    const { name, type, name_box, name_text_boxes } = card.spell;
    return {
      ...onSide,
      name,
      type,
      nameBox: name_box,
      nameTextBoxes: name_text_boxes,
      artwork: card,
    };
  }
  if (back) {
    return {
      ...onSide,
      name: visibleName(card, true),
      type: back.type,
      nameBox: back.name_box,
      nameTextBoxes: back.name_text_boxes,
      artwork: back,
    };
  }
  return {
    ...onSide,
    name: card.spell ? card.name.split(' // ')[0] : visibleName(card, false),
    type: card.type,
    nameBox: card.name_box,
    nameTextBoxes: card.name_text_boxes,
    artwork: card,
  };
}
