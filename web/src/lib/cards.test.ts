import { expect, test } from 'vitest';

import {
  type BackSide,
  type Card,
  cardCount,
  halfArt,
  meldNote,
  partOf,
  partsOf,
  readingTurn,
  shortDay,
  type CardHalf,
  turnedAround,
  turnsOver,
  visibleName,
} from './cards';

test('a count of cards says card for one', () => {
  expect(cardCount(1)).toBe('1 card');
  expect(cardCount(0)).toBe('0 cards');
  expect(cardCount(2)).toBe('2 cards');
});

test('shortDay writes the day without its year, the way of the language', () => {
  expect(shortDay('2026-11-19', 'en-US')).toBe('Nov 19');
  expect(shortDay('2027-01-01', 'en-US')).toBe('Jan 1');
  expect(shortDay('2026-11-19', 'en-GB')).toBe('19 Nov');
});

test('shortDay has no answer for a missing or broken day', () => {
  expect(shortDay(null)).toBeNull();
  expect(shortDay('not a day')).toBeNull();
  expect(shortDay('2026-10-17T19:18:03Z')).toBeNull();
});

function card(name: string, sides: number): Card {
  return {
    oracle_id: name,
    name,
    images: Array.from({ length: sides }, (_, i) => `${i}.webp`),
    large_images: [],
    art_box: null,
    name_box: null,
    name_text_boxes: [],
    art: 'art.webp',
    artist: 'Some Artist',
    art_from: null,
    horizontal: Array.from({ length: sides }, () => false),
    aftermath: false,
    melded_from: [],
    melds_into: null,
    meld_half: null,
    back: null,
    spell: null,
    flip: false,
    halves: null,
    type: 'card',
    cost: null,
    power_toughness: null,
    creature_type: null,
    colors: '',
    mana_value: 1,
    type_line: 'Instant',
    legal_in: [],
    first_printed: null,
    edhrec_rank: null,
    played: {},
  };
}

/** A double-faced card's back of this type, with nothing else to know */
function backSide(type: string): BackSide {
  return {
    art: 'back.webp',
    artist: 'Some Artist',
    art_box: null,
    art_from: null,
    name_box: null,
    name_text_boxes: [],
    type,
  };
}

test('visibleName gives the face being looked at on a double-faced card', () => {
  const fable = card('Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 2);
  expect(visibleName(fable, false)).toBe('Fable of the Mirror-Breaker');
  expect(visibleName(fable, true)).toBe('Reflection of Kiki-Jiki');
});

test('visibleName keeps the full name of single-sided and split cards', () => {
  expect(visibleName(card('Lightning Bolt', 1), false)).toBe('Lightning Bolt');
  // Both halves of a split card are printed on its one side
  const room = card('Unholy Annex // Ritual Chamber', 1);
  expect(visibleName(room, false)).toBe('Unholy Annex // Ritual Chamber');
});

test('a flip card turns around on its one side, to its other name', () => {
  const akki = { ...card('Akki Lavarunner // Tok-Tok, Volcano Born', 1), flip: true };
  expect(turnsOver(akki)).toBe(true);
  expect(visibleName(akki, false)).toBe('Akki Lavarunner');
  expect(visibleName(akki, true)).toBe('Tok-Tok, Volcano Born');
  expect(readingTurn(akki, true)).toBeNull();
  // A double-faced card turns over; a split card shows both halves at once
  expect(turnsOver(card('Delver of Secrets // Insectile Aberration', 2))).toBe(true);
  expect(turnsOver(card('Wear // Tear', 1))).toBe(false);
});

test('readingTurn turns a side printed sideways clockwise, an aftermath card the other way', () => {
  const battle = {
    ...card('Invasion of Ergamon // Truga Cliffcharger', 2),
    horizontal: [true, false],
  };
  expect(readingTurn(battle, false)).toBe('clockwise');
  expect(readingTurn(battle, true)).toBeNull();
  const rags = { ...card('Rags // Riches', 1), aftermath: true };
  expect(readingTurn(rags, false)).toBe('counterclockwise');
  expect(readingTurn(card('Lightning Bolt', 1), false)).toBeNull();
});

test('meldNote names the two a melded card is made from, and what either melds into', () => {
  const brisela = {
    ...card('Brisela, Voice of Nightmares', 1),
    melded_from: ['Bruna, the Fading Light', 'Gisela, the Broken Blade'],
  };
  expect(meldNote(brisela, false)).toBe(
    'Melded from Bruna, the Fading Light and Gisela, the Broken Blade',
  );
  const bruna = {
    ...card('Bruna, the Fading Light', 1),
    melds_into: 'Brisela, Voice of Nightmares',
  };
  expect(meldNote(bruna, false)).toBe('Melds into Brisela, Voice of Nightmares');
  // Its back is half of Brisela itself
  expect(meldNote(bruna, true)).toBe('Part of Brisela, Voice of Nightmares');
  expect(meldNote(card('Lightning Bolt', 1), false)).toBeNull();
});

test("a meld card's back reads turned counterclockwise, named as the melded card", () => {
  const bruna = {
    ...card('Bruna, the Fading Light', 2),
    melds_into: 'Brisela, Voice of Nightmares',
    meld_half: 'bottom' as const,
  };
  expect(readingTurn(bruna, false)).toBeNull();
  expect(readingTurn(bruna, true)).toBe('counterclockwise');
  expect(visibleName(bruna, false)).toBe('Bruna, the Fading Light');
  expect(visibleName(bruna, true)).toBe('Brisela, Voice of Nightmares');
});

/**
 * A half of a split card printed sideways, as the export gives it: the
 * first or second of two artworks side by side in art.webp, the first
 * lower on the card as stored
 */
function half(
  name: string,
  type: string,
  index: number,
  nameBox: CardHalf['name_box'] = null,
): CardHalf {
  return {
    name,
    name_box: nameBox,
    name_text_boxes: [],
    other_name_box: null,
    type,
    art_from: { picture: 'art.webp', box: [index * 0.5, 0, 0.5, 1] },
    art_box: index === 0 ? [0.145, 0.5, 0.39, 0.4] : [0.145, 0.05, 0.39, 0.4],
  };
}

test("halfArt cuts either half of a split card's artwork where the half says, the same each time", () => {
  const split: Card = {
    ...card('Wear // Tear', 1),
    halves: [half('Wear', 'instant', 0), half('Tear', 'instant', 1)],
  };
  expect(halfArt(split, 0)).toMatchObject({ art: 'art.webp', artist: 'Some Artist' });
  expect(halfArt(split, 0).art_from).toEqual({ picture: 'art.webp', box: [0, 0, 0.5, 1] });
  expect(halfArt(split, 1).art_from).toEqual({ picture: 'art.webp', box: [0.5, 0, 0.5, 1] });
  expect(halfArt(split, 1)).toBe(halfArt(split, 1));
});

test('partOf names a split card by the half asked', () => {
  const split: Card = {
    ...card('Wear // Tear', 1),
    halves: [half('Wear', 'instant', 0), half('Tear', 'instant', 1)],
  };
  expect(partOf(split, 'first').name).toBe('Wear');
  expect(partOf(split, 'second').name).toBe('Tear');
  expect(partOf(split, 'main').name).toBe('Wear // Tear');
});

test('partOf names the side of a double-faced card, and the part of a card with a spell', () => {
  const fable = { ...card('Fable // Reflection', 2), back: backSide('creature') };
  const borrower: Card = {
    ...card('Brazen Borrower // Petty Theft', 1),
    spell: { name: 'Petty Theft', name_box: null, name_text_boxes: [], type: 'instant' },
  };
  expect(partOf(fable, 'main').name).toBe('Fable');
  expect(partOf(fable, 'back').name).toBe('Reflection');
  expect(partOf(borrower, 'main').name).toBe('Brazen Borrower');
  expect(partOf(borrower, 'spell').name).toBe('Petty Theft');
});

test('partOf gives the type of the part asked about', () => {
  const delver: Card = {
    ...card('Delver of Secrets // Insectile Aberration', 2),
    type: 'creature',
    back: backSide('creature'),
  };
  const azcanta: Card = {
    ...card('Search for Azcanta // Azcanta, the Sunken Ruin', 2),
    type: 'enchantment',
    back: backSide('land'),
  };
  const borrower: Card = {
    ...card('Brazen Borrower // Petty Theft', 1),
    type: 'creature',
    spell: { name: 'Petty Theft', name_box: null, name_text_boxes: [], type: 'instant' },
  };
  const room: Card = {
    ...card('Unholy Annex // Ritual Chamber', 1),
    type: 'enchantment',
    halves: [half('Unholy Annex', 'Room', 0), half('Ritual Chamber', 'Room', 1)],
  };
  expect(partOf(delver, 'back').type).toBe('creature');
  expect(partOf(azcanta, 'main').type).toBe('enchantment');
  expect(partOf(azcanta, 'back').type).toBe('land');
  expect(partOf(borrower, 'spell').type).toBe('instant');
  expect(partOf(borrower, 'main').type).toBe('creature');
  expect(partOf(room, 'second').type).toBe('Room');
});

test("partOf finds the part's name, picture and artwork on the side it is on", () => {
  // A battle: its front printed sideways, its back upright
  const battle: Card = {
    ...card('Invasion of Ergamon // Truga Cliffcharger', 2),
    art_box: [0.1, 0.1, 0.8, 0.4],
    name_box: [0.1, 0.05, 0.6, 0.05],
    horizontal: [true, false],
    back: { ...backSide('creature'), art_box: [0.08, 0.11, 0.84, 0.44] },
  };
  expect(partOf(battle, 'main')).toMatchObject({
    back: false,
    picture: '0.webp',
    artTurn: 'counterclockwise',
    artBox: [0.145, 0.05, 0.39, 0.85],
    nameBox: [0.1, 0.05, 0.6, 0.05],
    artwork: battle,
  });
  expect(partOf(battle, 'back')).toMatchObject({
    back: true,
    picture: '1.webp',
    artTurn: null,
    artBox: [0.08, 0.11, 0.84, 0.44],
    nameBox: null,
    artwork: battle.back,
  });

  // A split card's half: its own name and its half of the artwork, on the one picture
  const split: Card = {
    ...card('Wear // Tear', 1),
    horizontal: [true],
    halves: [half('Wear', 'instant', 0, [0.8, 0.5, 0.05, 0.2]), half('Tear', 'instant', 1)],
  };
  expect(partOf(split, 'first')).toMatchObject({
    picture: '0.webp',
    artTurn: 'counterclockwise',
    artBox: [0.145, 0.5, 0.39, 0.4],
    nameBox: [0.8, 0.5, 0.05, 0.2],
    nameTextBoxes: [],
    artwork: halfArt(split, 0),
  });
  expect(partOf(split, 'second').artBox).toEqual([0.145, 0.05, 0.39, 0.4]);

  // An aftermath card's halves: upright, but for the second half's
  // artwork, printed turned a quarter clockwise on the bottom half
  const commit: Card = {
    ...card('Commit // Memory', 1),
    art_box: [0.079, 0.114, 0.842, 0.222],
    aftermath: true,
    halves: [
      { ...half('Commit', 'instant', 0), art_box: [0.079, 0.114, 0.842, 0.222] },
      { ...half('Memory', 'sorcery', 1), art_box: [0.552, 0.565, 0.283, 0.346] },
    ],
  };
  expect(partOf(commit, 'first')).toMatchObject({
    name: 'Commit',
    artTurn: null,
    artBox: [0.079, 0.114, 0.842, 0.222],
    nameBox: null,
  });
  expect(partOf(commit, 'second')).toMatchObject({
    name: 'Memory',
    type: 'sorcery',
    artTurn: 'clockwise',
    artBox: [0.552, 0.565, 0.283, 0.346],
    artwork: halfArt(commit, 1),
  });

  // A flip card's halves: the whole artwork, in the one place, but the
  // second half's to be shown turned around
  const essence: CardHalf = {
    name: "Erayo's Essence",
    name_box: [0.094, 0.862, 0.826, 0.038],
    name_text_boxes: [[0.326, 0.21, 0.549, 0.034]],
    other_name_box: [0.08, 0.069, 0.728, 0.038],
    type: 'enchantment',
    art_from: null,
    art_box: [0.085, 0.314, 0.827, 0.344],
  };
  const erayo: Card = {
    ...card("Erayo, Soratami Ascendant // Erayo's Essence", 1),
    flip: true,
    halves: [{ ...essence, name: 'Erayo, Soratami Ascendant', type: 'creature' }, essence],
  };
  expect(partOf(erayo, 'first')).toMatchObject({ turned: false, type: 'creature' });
  expect(partOf(erayo, 'second')).toMatchObject({
    name: "Erayo's Essence",
    type: 'enchantment',
    turned: true,
    artTurn: null,
    artBox: [0.085, 0.314, 0.827, 0.344],
    nameBox: [0.094, 0.862, 0.826, 0.038],
    nameTextBoxes: [[0.326, 0.21, 0.549, 0.034]],
    otherNameBox: [0.08, 0.069, 0.728, 0.038],
    artwork: { art: 'art.webp', art_from: null },
  });

  // A spell: its own name's boxes, on the main part's picture, with the main part's artwork
  const borrower: Card = {
    ...card('Brazen Borrower // Petty Theft', 1),
    art_box: [0.1, 0.1, 0.8, 0.4],
    spell: {
      name: 'Petty Theft',
      name_box: [0.1, 0.6, 0.3, 0.03],
      name_text_boxes: [[0.1, 0.7, 0.2, 0.02]],
      type: 'instant',
    },
  };
  expect(partOf(borrower, 'spell')).toMatchObject({
    picture: '0.webp',
    artBox: [0.1, 0.1, 0.8, 0.4],
    nameBox: [0.1, 0.6, 0.3, 0.03],
    nameTextBoxes: [[0.1, 0.7, 0.2, 0.02]],
    artwork: borrower,
  });
});

test('turnedAround places a box on the picture turned upside down, and back', () => {
  const box = [0.1, 0.2, 0.5, 0.25];
  const turned = turnedAround(box);
  expect(turned.map((share) => share.toFixed(4))).toEqual(['0.4000', '0.5500', '0.5000', '0.2500']);
  expect(turnedAround(turned).map((share) => share.toFixed(4))).toEqual(
    box.map((share) => share.toFixed(4)),
  );
});

test('partsOf lists the parts a question can ask about', () => {
  const back = backSide('creature');
  const spell = { name: 'Petty Theft', name_text_boxes: [], type: 'instant' };
  const wear = half('Wear', 'instant', 0);
  expect(partsOf(card('Lightning Bolt', 1))).toEqual(['main']);
  expect(partsOf({ ...card('Delver', 2), back })).toEqual(['main', 'back']);
  expect(partsOf({ ...card('Borrower', 1), spell: { ...spell, name_box: [0, 0, 1, 1] } })).toEqual([
    'main',
    'spell',
  ]);
  // A spell whose name can't be covered is never asked about
  expect(partsOf({ ...card('Borrower', 1), spell: { ...spell, name_box: null } })).toEqual([
    'main',
  ]);
  expect(partsOf({ ...card('Wear // Tear', 1), halves: [wear, wear] })).toEqual([
    'first',
    'second',
  ]);
});
