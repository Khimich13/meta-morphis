import { expect, test } from 'vitest';

import type { Card, CardHalf } from './cards';
import { EMPTY_PROGRESS, type Progress, recordAnswer } from './progress';
import {
  afterAnswer,
  chooseLessonCards,
  isCorrect,
  isFinished,
  isFirstTry,
  LESSON_LENGTH,
  type LessonState,
  makeQuestion,
  NEW_PER_LESSON,
  segments,
  startLesson,
} from './quiz';
import { KINDS, OPTION_COUNT } from './questionKinds';
import { type Random, shuffle } from './random';

/**
 * A card with one side and nothing to ask but its name, by its artwork.
 * Its type, and that of the parts the other helpers give it, is "card"
 * unless a test says otherwise, so any card is a wrong answer for any
 * other.
 */
function card(n: number): Card {
  return {
    oracle_id: `id-${n}`,
    name: `Card ${n}`,
    images: [`${n}.webp`],
    large_images: [],
    art_box: null,
    name_box: null,
    name_text_boxes: [],
    art: `${n}-art.webp`,
    artist: 'Some Artist',
    art_from: null,
    horizontal: [false],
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

const CARDS = Array.from({ length: 50 }, (_, n) => card(n));

// Random numbers that are the same on every run for the same seed,
// so a failing test fails every time
function seeded(seed: number): Random {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  // The first number is nearly the same for nearby seeds (about 0.24 for
  // 1 to 200), so a question's first random choice would be too
  next();
  return next;
}

const SEEDS = Array.from({ length: 200 }, (_, n) => n + 1);

test('shuffle keeps every item and leaves the original alone', () => {
  const original = [1, 2, 3, 4, 5];
  const shuffled = shuffle(original, seeded(1));

  expect(original).toEqual([1, 2, 3, 4, 5]);
  expect([...shuffled].sort()).toEqual([1, 2, 3, 4, 5]);
});

test('a question has four different options and exactly one is correct', () => {
  for (const seed of SEEDS) {
    const question = makeQuestion(CARDS[seed % CARDS.length], CARDS, seeded(seed));

    expect(question.options).toHaveLength(OPTION_COUNT);
    const ids = question.options.map((option) => option.card.oracle_id);
    expect(new Set(ids).size).toBe(OPTION_COUNT);
    const correct = question.options.filter((option) => isCorrect(question, option));
    expect(correct.map((option) => option.card)).toEqual([question.card]);
    // A card with one side is named in full
    for (const option of question.options) expect(option.name).toBe(option.card.name);
  }
});

test('the correct option is not always in the same place', () => {
  const places = new Set(
    SEEDS.map((seed) => {
      const question = makeQuestion(CARDS[0], CARDS, seeded(seed));
      return question.options.findIndex((option) => option.card === question.card);
    }),
  );
  expect(places.size).toBe(OPTION_COUNT);
});

test('a card whose name can be hidden is asked both ways', () => {
  const hideable: Card = { ...CARDS[0], name_box: [0.06, 0.045, 0.88, 0.058] };
  // Also with its name in its text box, painted over there too
  const inText: Card = { ...hideable, name_text_boxes: [[0.1, 0.7, 0.2, 0.03]] };
  for (const card of [hideable, inText]) {
    const kinds = new Set(SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)).kind));
    expect(kinds).toEqual(new Set(['artwork', 'picture']));
  }
});

test('a card whose name can not be hidden is asked by its artwork only', () => {
  const kinds = new Set(SEEDS.map((seed) => makeQuestion(CARDS[0], CARDS, seeded(seed)).kind));
  expect(kinds).toEqual(new Set(['artwork']));
});

const COSTED: Card = {
  ...CARDS[0],
  name_box: [0.06, 0.045, 0.88, 0.058],
  cost: { mana_cost: '{1}{U}{U}', box: [0.75, 0.052, 0.18, 0.051] },
};

test('a card whose cost can be hidden is asked about it too', () => {
  const kinds = new Set(SEEDS.map((seed) => makeQuestion(COSTED, CARDS, seeded(seed)).kind));
  expect(kinds).toEqual(new Set(['artwork', 'picture', 'cost']));
  // Without a name box, by its artwork or its cost
  const unnamed = { ...COSTED, name_box: null };
  const others = new Set(SEEDS.map((seed) => makeQuestion(unnamed, CARDS, seeded(seed)).kind));
  expect(others).toEqual(new Set(['artwork', 'cost']));
});

test('a question about the cost offers its cost and three near ones', () => {
  for (const seed of SEEDS) {
    const question = makeQuestion(COSTED, CARDS, seeded(seed), {
      kind: 'cost',
      part: 'main',
    });
    const costs = question.options.map((option) => option.name);
    expect(new Set(costs).size).toBe(OPTION_COUNT);
    expect(costs).toContain('{1}{U}{U}');
    // One change away, keeping the blue
    for (const cost of costs) {
      expect([
        '{1}{U}{U}',
        '{2}{U}{U}',
        '{U}{U}',
        '{1}{U}{U}{U}',
        '{1}{U}',
        '{2}{U}',
        '{U}{U}{U}',
      ]).toContain(cost);
    }
    // Every answer is the card itself: only the cost is right or wrong
    const right = question.options.filter((option) => isCorrect(question, option));
    expect(right.map((option) => option.name)).toEqual(['{1}{U}{U}']);
    for (const option of question.options) expect(option.card).toBe(COSTED);
  }
});

function creature(power: string, toughness: string): Card {
  return {
    ...COSTED,
    power_toughness: { power, toughness, box: [0.8, 0.9, 0.118, 0.0368] },
  };
}

function askPowerToughness(card: Card, seed: number) {
  return makeQuestion(card, CARDS, seeded(seed), {
    kind: 'powerToughness',
    part: 'main',
  });
}

test('a card whose power and toughness can be hidden is asked about them too', () => {
  const card = creature('2', '2');
  const kinds = new Set(SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)).kind));
  expect(kinds).toEqual(new Set(['artwork', 'picture', 'cost', 'powerToughness']));
});

test('a question about the power and toughness offers the corners of a square', () => {
  const squares = new Set<string>();
  for (const seed of SEEDS) {
    const card = creature('2', '2');
    const question = askPowerToughness(card, seed);
    const answers = question.options.map((option) => option.name);
    expect(answers).toHaveLength(OPTION_COUNT);
    expect(answers).toContain('2/2');
    // One power and one toughness next to the card's own, every pairing
    const powers = [...new Set(answers.map((answer) => answer.split('/')[0]))].sort();
    const toughnesses = [...new Set(answers.map((answer) => answer.split('/')[1]))].sort();
    expect([
      ['1', '2'],
      ['2', '3'],
    ]).toContainEqual(powers);
    expect([
      ['1', '2'],
      ['2', '3'],
    ]).toContainEqual(toughnesses);
    expect(new Set(answers).size).toBe(OPTION_COUNT);
    squares.add([...answers].sort().join(' '));
    // Every answer is the card itself: only the numbers are right or wrong
    const right = question.options.filter((option) => isCorrect(question, option));
    expect(right.map((option) => option.name)).toEqual(['2/2']);
    for (const option of question.options) expect(option.card).toBe(card);
  }
  // Each of the four squares around it
  expect(squares.size).toBe(4);
});

test('the power and toughness offered never go below 0, nor toughness to 0 on a card without it', () => {
  for (const seed of SEEDS) {
    const birds = askPowerToughness(creature('0', '1'), seed).options.map((option) => option.name);
    expect(birds.sort()).toEqual(['0/1', '0/2', '1/1', '1/2']);
    const ballista = askPowerToughness(creature('0', '0'), seed).options.map(
      (option) => option.name,
    );
    expect(ballista.sort()).toEqual(['0/0', '0/1', '1/0', '1/1']);
  }
});

const TYPE_LINE: [number, number, number, number] = [0.078, 0.569, 0.854, 0.043];

function ofTypes(n: number, ...types: string[]): Card {
  return { ...card(n), creature_type: { types, box: TYPE_LINE } };
}

// Other creatures, whose types the wrong answers swap in
const CREATURES = [
  ofTypes(100, 'Elf', 'Druid'),
  ofTypes(101, 'Human', 'Wizard'),
  ofTypes(102, 'Merfolk', 'Rogue'),
  ofTypes(103, 'Bird'),
  ofTypes(104, 'Spirit'),
  ofTypes(105, 'Insect'),
  ofTypes(106, 'Zombie'),
];

function askCreatureType(
  card: Card,
  seed: number,
  allCards: readonly Card[] = CREATURES,
  moreCards: readonly (readonly Card[])[] = [],
) {
  const same = { kind: 'creatureType', part: 'main' } as const;
  return makeQuestion(card, allCards, seeded(seed), same, moreCards);
}

test('a creature whose type line can be hidden is asked its types too', () => {
  const card = { ...creature('2', '2'), creature_type: { types: ['Bird'], box: TYPE_LINE } };
  const kinds = new Set(SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)).kind));
  expect(kinds).toEqual(new Set(['artwork', 'picture', 'cost', 'powerToughness', 'creatureType']));
});

test('a question about the creature types offers the corners of a square', () => {
  const card = ofTypes(0, 'Goblin', 'Warrior');
  const squares = new Set<string>();
  for (const seed of SEEDS) {
    const question = askCreatureType(card, seed);
    const answers = question.options.map((option) => option.name);
    expect(new Set(answers).size).toBe(OPTION_COUNT);
    expect(answers).toContain('Goblin Warrior');
    // The first swapped for another creature's first, the last for a last
    const firsts = [...new Set(answers.map((answer) => answer.split(' ')[0]))];
    const lasts = [...new Set(answers.map((answer) => answer.split(' ')[1]))];
    expect(firsts).toHaveLength(2);
    expect(lasts).toHaveLength(2);
    expect(firsts).toContain('Goblin');
    expect(lasts).toContain('Warrior');
    for (const first of firsts) expect(['Goblin', 'Elf', 'Human', 'Merfolk']).toContain(first);
    for (const last of lasts) expect(['Warrior', 'Druid', 'Wizard', 'Rogue']).toContain(last);
    squares.add([...answers].sort().join(', '));
    // Every answer is the card itself: only the types are right or wrong
    const right = question.options.filter((option) => isCorrect(question, option));
    expect(right.map((option) => option.name)).toEqual(['Goblin Warrior']);
    for (const option of question.options) expect(option.card).toBe(card);
  }
  // Each of the three other firsts with each of the three other lasts
  expect(squares.size).toBe(9);
});

test('a type between the first and the last stays', () => {
  for (const seed of SEEDS) {
    const card = ofTypes(0, 'Human', 'Soldier', 'Ranger');
    const answers = askCreatureType(card, seed).options.map((option) => option.name);
    expect(answers).toContain('Human Soldier Ranger');
    for (const answer of answers) expect(answer.split(' ')[1]).toBe('Soldier');
    // Human is its own, so not swapped in again
    expect(answers.filter((answer) => answer.startsWith('Human'))).toHaveLength(2);
  }
});

test('a creature of one type is offered three other single types', () => {
  for (const seed of SEEDS) {
    const answers = askCreatureType(ofTypes(0, 'Dragon'), seed).options.map(
      (option) => option.name,
    );
    expect(new Set(answers).size).toBe(OPTION_COUNT);
    expect(answers).toContain('Dragon');
    for (const answer of answers) {
      expect(['Dragon', 'Bird', 'Spirit', 'Insect', 'Zombie']).toContain(answer);
    }
  }
});

test('swapped types come from the cards being learned first', () => {
  const card = ofTypes(0, 'Goblin', 'Warrior');
  const learned = [card, ofTypes(1, 'Elf', 'Druid')];
  for (const seed of SEEDS) {
    const answers = askCreatureType(card, seed, learned, [CREATURES]).options.map(
      (option) => option.name,
    );
    expect(answers.sort()).toEqual(['Elf Druid', 'Elf Warrior', 'Goblin Druid', 'Goblin Warrior']);
  }
});

test('with no creature of more than one type, any of their types is swapped in', () => {
  const card = ofTypes(0, 'Goblin', 'Warrior');
  const singles = [card, ofTypes(1, 'Bird'), ofTypes(2, 'Spirit')];
  for (const seed of SEEDS) {
    const answers = askCreatureType(card, seed, singles).options.map((option) => option.name);
    expect(new Set(answers).size).toBe(OPTION_COUNT);
    expect(answers).toContain('Goblin Warrior');
    const swapped = new Set(answers.flatMap((answer) => answer.split(' ')));
    expect(swapped).toEqual(new Set(['Goblin', 'Warrior', 'Bird', 'Spirit']));
  }
});

function doubleFaced(n: number): Card {
  return {
    ...card(n),
    name: `Front ${n} // Back ${n}`,
    images: [`${n}.webp`, `${n}-back.webp`],
    horizontal: [false, false],
    name_box: [0.16, 0.052, 0.7, 0.051],
    back: {
      art: `${n}-back-art.webp`,
      artist: 'Some Artist',
      art_box: null,
      art_from: null,
      name_box: null,
      name_text_boxes: [],
      type: 'card',
    },
  };
}

test('a double-faced card is asked by either side, named by the side asked', () => {
  const card = doubleFaced(0);
  const asked = SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)));
  expect(new Set(asked.map((question) => question.part))).toEqual(new Set(['main', 'back']));
  for (const question of asked) {
    const right = question.options.find((option) => option.card === card);
    expect(right?.name).toBe(question.part === 'back' ? 'Back 0' : 'Front 0');
    // This back's name can't be hidden on its picture: only its artwork
    if (question.part === 'back') expect(question.kind).toBe('artwork');
  }
  // The front is still asked both ways
  const front = asked
    .filter((question) => question.part === 'main')
    .map((question) => question.kind);
  expect(new Set(front)).toEqual(new Set(['artwork', 'picture']));
});

test("a transform card's back is asked both ways too, when its name can be hidden", () => {
  const front = doubleFaced(0);
  const card: Card = {
    ...front,
    back: { ...front.back!, name_box: [0.08, 0.052, 0.75, 0.051] },
  };
  const backs = SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed))).filter(
    (question) => question.part === 'back',
  );
  expect(new Set(backs.map((question) => question.kind))).toEqual(new Set(['artwork', 'picture']));
});

test('a double-faced card without a back to ask about is asked by its front', () => {
  const card: Card = { ...doubleFaced(0), back: null };
  for (const seed of SEEDS) expect(makeQuestion(card, CARDS, seeded(seed)).part).toBe('main');
});

test('a double-faced wrong answer is named by either side', () => {
  // So a back's name on a button never tells the right answer apart
  const others = [CARDS[0], doubleFaced(1), doubleFaced(2), doubleFaced(3)];
  const names = new Set(
    SEEDS.flatMap((seed) =>
      makeQuestion(CARDS[0], others, seeded(seed)).options.map((option) => option.name),
    ),
  );
  for (const n of [1, 2, 3]) {
    expect(names).toContain(`Front ${n}`);
    expect(names).toContain(`Back ${n}`);
  }
  expect([...names].some((name) => name.includes(' // '))).toBe(false);
});

function withSpell(n: number, spellBox: Card['name_box'] = [0.08, 0.637, 0.29, 0.032]): Card {
  return {
    ...card(n),
    name: `Main ${n} // Spell ${n}`,
    name_box: [0.08, 0.052, 0.7, 0.051],
    spell: { name: `Spell ${n}`, name_box: spellBox, name_text_boxes: [], type: 'card' },
  };
}

test('a card with a spell is asked by either part, named by the part asked', () => {
  const card = withSpell(0);
  const asked = SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)));
  expect(new Set(asked.map((question) => question.part))).toEqual(new Set(['main', 'spell']));
  for (const question of asked) {
    const right = question.options.find((option) => option.card === card);
    expect(right?.name).toBe(question.part === 'spell' ? 'Spell 0' : 'Main 0');
    // The artwork is the main part's: a spell only by the picture
    if (question.part === 'spell') expect(question.kind).toBe('picture');
  }
  const main = asked
    .filter((question) => question.part === 'main')
    .map((question) => question.kind);
  expect(new Set(main)).toEqual(new Set(['artwork', 'picture']));
});

test("a spell whose name can't be hidden is never asked about", () => {
  const card = withSpell(0, null);
  for (const seed of SEEDS) {
    const question = makeQuestion(card, CARDS, seeded(seed));
    expect(question.part).toBe('main');
    // Still named by its main part alone
    expect(question.options.find((option) => option.card === card)?.name).toBe('Main 0');
  }
});

test('a wrong answer with a spell is named by either part', () => {
  const others = [CARDS[0], withSpell(1), withSpell(2), withSpell(3, null)];
  const names = new Set(
    SEEDS.flatMap((seed) =>
      makeQuestion(CARDS[0], others, seeded(seed)).options.map((option) => option.name),
    ),
  );
  for (const n of [1, 2]) {
    expect(names).toContain(`Main ${n}`);
    expect(names).toContain(`Spell ${n}`);
  }
  // A spell never asked about is never a wrong answer either
  expect(names).toContain('Main 3');
  expect(names).not.toContain('Spell 3');
  expect([...names].some((name) => name.includes(' // '))).toBe(false);
});

function split(n: number, firstBox: Card['name_box'] = [0.077, 0.59, 0.052, 0.31]): Card {
  return {
    ...card(n),
    name: `Left ${n} // Right ${n}`,
    name_box: null,
    horizontal: [true],
    halves: [
      { ...HALF_ART[0], name: `Left ${n}`, name_box: firstBox, type: 'card' },
      { ...HALF_ART[1], name: `Right ${n}`, name_box: [0.077, 0.09, 0.052, 0.35], type: 'card' },
    ],
  };
}

/**
 * Where each half's artwork is cut from and lands, as the export gives
 * it, and no more of its name to cover
 */
const HALF_ART: Omit<CardHalf, 'name' | 'name_box' | 'type'>[] = [
  {
    art_from: { picture: 'art.webp', box: [0, 0, 0.5, 1] },
    art_box: [0.145, 0.5, 0.39, 0.4],
    name_text_boxes: [],
    other_name_box: null,
  },
  {
    art_from: { picture: 'art.webp', box: [0.5, 0, 0.5, 1] },
    art_box: [0.145, 0.05, 0.39, 0.4],
    name_text_boxes: [],
    other_name_box: null,
  },
];

test('a split card is asked by either half, named by the half asked', () => {
  const card = split(0);
  const asked = SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)));
  expect(new Set(asked.map((question) => question.part))).toEqual(new Set(['first', 'second']));
  for (const question of asked) {
    const right = question.options.find((option) => option.card === card);
    expect(right?.name).toBe(question.part === 'second' ? 'Right 0' : 'Left 0');
  }
  // Each half by its artwork or its picture
  for (const half of ['first', 'second']) {
    const kinds = asked.filter((question) => question.part === half).map((q) => q.kind);
    expect(new Set(kinds)).toEqual(new Set(['artwork', 'picture']));
  }
});

test("a split card's half whose name can't be hidden is asked by its artwork", () => {
  const card = split(0, null);
  const asked = SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)));
  const first = asked.filter((question) => question.part === 'first');
  expect(first.length).toBeGreaterThan(0);
  for (const question of first) expect(question.kind).toBe('artwork');
});

test('an aftermath card is asked by either half, by its artwork only', () => {
  const card: Card = {
    ...split(0, null),
    horizontal: [false],
    aftermath: true,
    halves: [
      { ...HALF_ART[0], name: 'Left 0', name_box: null, type: 'card' },
      { ...HALF_ART[1], name: 'Right 0', name_box: null, type: 'card' },
    ],
  };
  const asked = SEEDS.map((seed) => makeQuestion(card, CARDS, seeded(seed)));
  expect(new Set(asked.map((question) => question.part))).toEqual(new Set(['first', 'second']));
  for (const question of asked) {
    expect(question.kind).toBe('artwork');
    const right = question.options.find((option) => option.card === card);
    expect(right?.name).toBe(question.part === 'second' ? 'Right 0' : 'Left 0');
  }
});

test("a flip card's half covers its name, and the other's when it gives it away", () => {
  const [titleBar, otherBar] = [
    [0.08, 0.07, 0.73, 0.04],
    [0.09, 0.86, 0.83, 0.04],
  ] as [number, number, number, number][];
  const inText: [number, number, number, number] = [0.3, 0.2, 0.5, 0.03];
  const half = {
    ...HALF_ART[0],
    art_from: null,
    name_box: titleBar,
    name_text_boxes: [inText],
    type: 'creature',
  };
  const card: Card = {
    ...split(0),
    horizontal: [false],
    flip: true,
    halves: [
      { ...half, name: 'Akki Lavarunner' },
      { ...half, name: "Erayo's Essence", name_box: otherBar, other_name_box: titleBar },
    ],
  };
  const { picture } = KINDS;
  if (picture.shows !== 'coveredCard') throw new Error('not a covered card');
  expect(picture.cover.bars(card, 'first')).toEqual([titleBar]);
  expect(picture.cover.bars(card, 'second')).toEqual([otherBar, titleBar]);
  expect(picture.cover.inText?.(card, 'second')).toEqual([inText]);
  expect(picture.prompt(card, 'second')).toBe('Name the creature');
});

test('a split wrong answer is named by either half', () => {
  const others = [CARDS[0], split(1), split(2), split(3)];
  const names = new Set(
    SEEDS.flatMap((seed) =>
      makeQuestion(CARDS[0], others, seeded(seed)).options.map((option) => option.name),
    ),
  );
  for (const n of [1, 2, 3]) {
    expect(names).toContain(`Left ${n}`);
    expect(names).toContain(`Right ${n}`);
  }
  expect([...names].some((name) => name.includes(' // '))).toBe(false);
});

test('a card without halves is asked whole', () => {
  for (const seed of SEEDS) expect(makeQuestion(CARDS[0], CARDS, seeded(seed)).part).toBe('main');
});

function typed(n: number, type: string): Card {
  return { ...card(n), type };
}

/** The wrong answers' cards of a question */
function wrongCards(question: ReturnType<typeof makeQuestion>): Card[] {
  return question.options.map((option) => option.card).filter((other) => other !== question.card);
}

test('wrong answers are of the type asked about, from beyond the cards when they run out', () => {
  // One planeswalker among the cards learned, as in a format's list: the
  // other planeswalkers come from the wider pool, never the creatures
  const walker = typed(0, 'planeswalker');
  const learned = [walker, typed(1, 'creature'), typed(2, 'creature'), typed(3, 'creature')];
  const elsewhere = [typed(4, 'planeswalker'), typed(5, 'planeswalker'), typed(6, 'planeswalker')];
  for (const seed of SEEDS) {
    const question = makeQuestion(walker, learned, seeded(seed), undefined, [elsewhere]);
    expect(wrongCards(question).map((other) => other.type)).toEqual([
      'planeswalker',
      'planeswalker',
      'planeswalker',
    ]);
  }
});

test('wrong answers of the type come from the earlier pools first', () => {
  const asked = typed(0, 'instant');
  const learned = [asked, typed(1, 'instant'), typed(2, 'creature')];
  const format = [typed(3, 'instant'), typed(4, 'creature')];
  const everywhere = [...format, typed(5, 'instant'), typed(6, 'instant')];
  const seen = new Set<string>();
  for (const seed of SEEDS) {
    const question = makeQuestion(asked, learned, seeded(seed), undefined, [format, everywhere]);
    const ids = wrongCards(question).map((other) => other.oracle_id);
    // The learned instant and the format's always, one more from everywhere
    expect(ids).toContain('id-1');
    expect(ids).toContain('id-3');
    expect(new Set(ids).size).toBe(OPTION_COUNT - 1);
    ids.forEach((id) => seen.add(id));
  }
  expect(seen).toEqual(new Set(['id-1', 'id-3', 'id-5', 'id-6']));
});

test('other types fill in when too few of the type are anywhere', () => {
  const asked = typed(0, 'planeswalker');
  const learned = [asked, typed(1, 'planeswalker'), typed(2, 'creature'), typed(3, 'land')];
  for (const seed of SEEDS) {
    const question = makeQuestion(asked, learned, seeded(seed), undefined, [
      [asked, typed(1, 'planeswalker')],
    ]);
    expect(question.options).toHaveLength(OPTION_COUNT);
    // The other planeswalker always, counted once though in both pools
    expect(wrongCards(question).filter((other) => other.oracle_id === 'id-1')).toHaveLength(1);
  }
});

test('a double-faced wrong answer is named by its side of the type asked about', () => {
  // A front creature with a land on its back, as Delver's or a modal land
  const asked = typed(0, 'land');
  const flip = { ...doubleFaced(1), type: 'creature' };
  flip.back = { ...flip.back!, type: 'land' };
  for (const seed of SEEDS) {
    const question = makeQuestion(asked, [asked, flip], seeded(seed));
    expect(question.options.find((option) => option.card === flip)?.name).toBe('Back 1');
  }
});

const TODAY = '2026-10-15';
const YESTERDAY = '2026-10-14';

function start(seed: number, progress: Progress = EMPTY_PROGRESS): LessonState {
  return startLesson(CARDS, progress, TODAY, seeded(seed));
}

/** Progress in which each listed card was answered on `day` */
function answered(day: string, correct: boolean, ...cards: Card[]): Progress {
  return cards.reduce(
    (progress, card) => recordAnswer(progress, card.oracle_id, correct, day),
    EMPTY_PROGRESS,
  );
}

function ids(cards: Card[]): string[] {
  return cards.map((card) => card.oracle_id).sort();
}

test('a lesson asks about ten different cards', () => {
  for (const seed of SEEDS) {
    const lesson = start(seed);
    const asked = lesson.queue.map((question) => question.card.oracle_id);
    expect(new Set(asked).size).toBe(LESSON_LENGTH);
  }
});

test('new cards come in the order given, asked in a different order each time', () => {
  const first = start(1).queue.map((q) => q.card.oracle_id);
  const second = start(2).queue.map((q) => q.card.oracle_id);
  expect([...first].sort()).toEqual(ids(CARDS.slice(0, LESSON_LENGTH)));
  expect([...second].sort()).toEqual(ids(CARDS.slice(0, LESSON_LENGTH)));
  expect(first).not.toEqual(second);
});

test('cards due for review come first, then up to three new ones', () => {
  // Twelve cards missed yesterday, so all due today
  const missed = CARDS.slice(0, 12);
  const chosen = chooseLessonCards(CARDS, answered(YESTERDAY, false, ...missed), TODAY, seeded(1));
  // More due cards than room: no new cards at all
  expect(chosen.every((card) => missed.includes(card))).toBe(true);

  // Only five due: those five, three new, and two answered right but
  // not due yet - the soonest first
  const fiveDue = answered(YESTERDAY, false, ...CARDS.slice(0, 5));
  let progress = fiveDue;
  for (const [i, card] of CARDS.slice(5, 9).entries()) {
    // Due in 1, 1, 3 and 3 days
    progress = recordAnswer(progress, card.oracle_id, true, TODAY);
    if (i >= 2) progress = recordAnswer(progress, card.oracle_id, true, '2026-10-16');
  }
  const mix = chooseLessonCards(CARDS, progress, TODAY, seeded(2));
  expect(mix).toHaveLength(LESSON_LENGTH);
  // The next three new cards, in the order given
  const unseen = mix.filter((card) => progress.cards[card.oracle_id] === undefined);
  expect(ids(unseen)).toEqual(ids(CARDS.slice(9, 9 + NEW_PER_LESSON)));
  expect(ids(mix.filter((card) => CARDS.slice(0, 5).includes(card)))).toEqual(
    ids(CARDS.slice(0, 5)),
  );
  // The two cards due tomorrow, not the two due in three days
  expect(ids(mix.filter((card) => CARDS.slice(5, 9).includes(card)))).toEqual(
    ids(CARDS.slice(5, 7)),
  );
});

test('the most overdue cards come first when not all fit', () => {
  let progress = EMPTY_PROGRESS;
  // Fifteen cards, each missed on a different earlier day
  for (const [i, card] of CARDS.slice(0, 15).entries()) {
    progress = recordAnswer(
      progress,
      card.oracle_id,
      false,
      `2026-10-${String(i + 1).padStart(2, '0')}`,
    );
  }
  const chosen = chooseLessonCards(CARDS, progress, TODAY, seeded(3));
  expect(ids(chosen)).toEqual(ids(CARDS.slice(0, LESSON_LENGTH)));
});

test('with few cards seen, the lesson is filled with new ones', () => {
  const progress = answered(TODAY, true, CARDS[0], CARDS[1]);
  const chosen = chooseLessonCards(CARDS, progress, TODAY, seeded(4));
  expect(chosen).toHaveLength(LESSON_LENGTH);
  // The two seen cards are practised ahead; eight new cards fill the rest
  expect(chosen).toContain(CARDS[0]);
  expect(chosen).toContain(CARDS[1]);
});

test('isCorrect compares cards by id', () => {
  const question = makeQuestion(CARDS[0], CARDS, seeded(1));
  expect(isCorrect(question, { card: { ...CARDS[0] }, name: 'Card 0' })).toBe(true);
  expect(isCorrect(question, { card: CARDS[1], name: 'Card 0' })).toBe(false);
});

function onScreen(lesson: LessonState): Card {
  return lesson.queue[0].card;
}

test('a new lesson has ten cards to do and nothing done yet', () => {
  const lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  expect(lesson.queue).toHaveLength(LESSON_LENGTH);
  expect(lesson.total).toBe(LESSON_LENGTH);
  expect(lesson.done).toBe(0);
  expect(lesson.score).toBe(0);
  expect(isFinished(lesson)).toBe(false);
});

test('a right answer finishes the card and counts toward the score', () => {
  const lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  const after = afterAnswer(lesson, true, CARDS, seeded(2));

  expect(after.queue).toEqual(lesson.queue.slice(1));
  expect(after.done).toBe(1);
  expect(after.score).toBe(1);
});

test('a missed card comes back at the end as a new question', () => {
  const lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  const missed = onScreen(lesson);
  const after = afterAnswer(lesson, false, CARDS, seeded(2));

  // Still ten questions: the other nine, then the missed card again
  expect(after.queue).toHaveLength(LESSON_LENGTH);
  expect(after.queue.slice(0, -1)).toEqual(lesson.queue.slice(1));
  const repeat = after.queue[after.queue.length - 1];
  expect(repeat.card).toEqual(missed);
  expect(repeat.options).toHaveLength(OPTION_COUNT);
  expect(repeat.options.map((option) => option.card)).toContainEqual(missed);
  expect(after.done).toBe(0);
  expect(after.missed).toEqual([missed.oracle_id]);
  expect(isFirstTry(after, missed)).toBe(false);
});

test('a missed card comes back as the same kind of question', () => {
  const pictured = CARDS.map((c) => ({ ...c, name_box: [0, 0, 1, 0.1] }) as Card);
  for (const seed of SEEDS) {
    let lesson = startLesson(pictured, EMPTY_PROGRESS, TODAY, seeded(seed));
    const kind = lesson.queue[0].kind;
    // Missed again and again, it never changes kind
    for (let round = 0; round < 3; round++) {
      lesson = afterAnswer(lesson, false, pictured, seeded(seed + round));
      expect(lesson.queue[lesson.queue.length - 1].kind).toBe(kind);
      for (let i = 0; i < LESSON_LENGTH - 1; i++) {
        lesson = { ...lesson, queue: [...lesson.queue.slice(1), lesson.queue[0]] };
      }
    }
  }
});

test('a missed card comes back on the same part', () => {
  const parted = CARDS.map((_, n) => withSpell(n));
  for (const seed of SEEDS) {
    let lesson = startLesson(parted, EMPTY_PROGRESS, TODAY, seeded(seed));
    const part = lesson.queue[0].part;
    for (let round = 0; round < 3; round++) {
      lesson = afterAnswer(lesson, false, parted, seeded(seed + round));
      expect(lesson.queue[lesson.queue.length - 1].part).toBe(part);
      for (let i = 0; i < LESSON_LENGTH - 1; i++) {
        lesson = { ...lesson, queue: [...lesson.queue.slice(1), lesson.queue[0]] };
      }
    }
  }
});

test('a missed split card comes back on the same half', () => {
  const halved = CARDS.map((_, n) => split(n));
  for (const seed of SEEDS) {
    let lesson = startLesson(halved, EMPTY_PROGRESS, TODAY, seeded(seed));
    const part = lesson.queue[0].part;
    for (let round = 0; round < 3; round++) {
      lesson = afterAnswer(lesson, false, halved, seeded(seed + round));
      expect(lesson.queue[lesson.queue.length - 1].part).toBe(part);
      for (let i = 0; i < LESSON_LENGTH - 1; i++) {
        lesson = { ...lesson, queue: [...lesson.queue.slice(1), lesson.queue[0]] };
      }
    }
  }
});

test('a missed card comes back on the same side', () => {
  const sided = CARDS.map((_, n) => doubleFaced(n));
  for (const seed of SEEDS) {
    let lesson = startLesson(sided, EMPTY_PROGRESS, TODAY, seeded(seed));
    const part = lesson.queue[0].part;
    for (let round = 0; round < 3; round++) {
      lesson = afterAnswer(lesson, false, sided, seeded(seed + round));
      expect(lesson.queue[lesson.queue.length - 1].part).toBe(part);
      for (let i = 0; i < LESSON_LENGTH - 1; i++) {
        lesson = { ...lesson, queue: [...lesson.queue.slice(1), lesson.queue[0]] };
      }
    }
  }
});

test('a card right only on a repeat does not count toward the score', () => {
  let lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  const card = onScreen(lesson);
  lesson = afterAnswer(lesson, false, CARDS, seeded(2));
  // Answer the other nine right, which brings the missed card back
  for (let i = 0; i < LESSON_LENGTH - 1; i++) {
    lesson = afterAnswer(lesson, true, CARDS, seeded(3));
  }
  expect(onScreen(lesson)).toEqual(card);
  lesson = afterAnswer(lesson, true, CARDS, seeded(4));

  expect(isFinished(lesson)).toBe(true);
  expect(lesson.done).toBe(LESSON_LENGTH);
  expect(lesson.score).toBe(LESSON_LENGTH - 1);
});

test('a card keeps coming back until it is answered right', () => {
  let lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  const card = onScreen(lesson);
  // Miss it, then answer everything else right, three times over
  for (let round = 0; round < 3; round++) {
    lesson = afterAnswer(lesson, false, CARDS, seeded(round + 2));
    while (onScreen(lesson).oracle_id !== card.oracle_id) {
      lesson = afterAnswer(lesson, true, CARDS, seeded(round + 5));
    }
  }
  expect(isFinished(lesson)).toBe(false);
  expect(lesson.missed).toEqual([card.oracle_id]);

  lesson = afterAnswer(lesson, true, CARDS, seeded(9));
  expect(isFinished(lesson)).toBe(true);
});

test('any mix of answers ends with every card done', () => {
  for (const seed of SEEDS) {
    const random = seeded(seed);
    let lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, random);
    let steps = 0;
    while (!isFinished(lesson)) {
      // Wrong about a third of the time
      lesson = afterAnswer(lesson, random() > 0.33, CARDS, random);
      steps += 1;
      expect(steps).toBeLessThan(1000);
    }
    expect(lesson.done).toBe(LESSON_LENGTH);
    expect(lesson.score).toBe(LESSON_LENGTH - lesson.missed.length);
  }
});

test('segments: one per card, the first one current, all to do', () => {
  const lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  const bar = segments(lesson, null);
  expect(bar).toHaveLength(LESSON_LENGTH);
  expect(bar.every((segment) => segment.state === 'todo')).toBe(true);
  expect(bar.map((segment) => segment.current)).toEqual([true, ...Array(9).fill(false)]);
});

test('segments: an answer shows on its segment as soon as it is given', () => {
  const lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  expect(segments(lesson, true)[0].state).toBe('right');
  expect(segments(lesson, false)[0].state).toBe('wrong');
});

test('segments: a missed card stays red until it is right on a repeat', () => {
  let lesson = startLesson(CARDS, EMPTY_PROGRESS, TODAY, seeded(1));
  lesson = afterAnswer(lesson, false, CARDS, seeded(2));
  lesson = afterAnswer(lesson, true, CARDS, seeded(3));
  let bar = segments(lesson, null);
  expect(bar.slice(0, 3).map((segment) => segment.state)).toEqual(['wrong', 'right', 'todo']);
  expect(bar[2].current).toBe(true);

  // The other eight right, which brings the missed card back on screen
  for (let i = 0; i < 8; i++) lesson = afterAnswer(lesson, true, CARDS, seeded(4));
  bar = segments(lesson, null);
  expect(bar[0]).toEqual({ state: 'wrong', current: true });
  expect(segments(lesson, true)[0].state).toBe('fixed');
  lesson = afterAnswer(lesson, true, CARDS, seeded(5));
  expect(segments(lesson, null)[0]).toEqual({ state: 'fixed', current: false });
});
