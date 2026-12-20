"""Where things are printed on a card's picture: its artwork, the name
in its title bar, the mana cost, the power and toughness, the type line,
and the text box the name may be printed in. All as shares of the
picture's width and height, measured on Scryfall's pictures by frame and
layout, with the arithmetic on them. Nothing here reads a picture or a
file: export_card.py builds what the app gets for a card from these, and
name_in_text.py reads the text box where areas_to_read says.
"""

import re
from dataclasses import dataclass, replace

from meta_morphis.models.card import Card
from meta_morphis.scryfall.meld import is_meld_result_printing
from meta_morphis.utils.text import normalize

# Where the artwork sits on each kind of card front, as shares of the
# card's width and height: left, top, width, height. Measured on
# Scryfall's pictures on 2026-11-01, by finding samples of each kind's
# artwork in their full pictures; every sample of a kind matched.
ART_BOXES = {
    "1993": (0.113, 0.094, 0.781, 0.449),
    "1997": (0.119, 0.100, 0.764, 0.443),
    "2003": (0.088, 0.119, 0.826, 0.435),
    "2015": (0.079, 0.114, 0.840, 0.440),
}
# The modern frame's planeswalkers: four lines of abilities or more
# (has_long_text) leave less room for the art
PLANESWALKER_ART_BOX = (0.072, 0.101, 0.850, 0.451)
PLANESWALKER_LONG_TEXT_ART_BOX = (0.073, 0.101, 0.849, 0.382)
# The 2003 frame's planeswalkers (Lorwyn's to Magic 2015's) have one art
# box whatever their text: the same on all 21 shown, measured on
# 2026-12-16. A planeswalker in the 1997 frame (Innistrad Remastered's
# retro Liliana of the Veil, the only one) has that frame's usual box, to
# 2 thousandths.
OLD_PLANESWALKER_ART_BOX = (0.079, 0.101, 0.841, 0.471)
# A card melded from two (Brisela, Voice of Nightmares) has its artwork
# run out to the card's black border on both sides, past where Scryfall
# cuts it: the usual box's left and right. This box keeps the
# usual top and height and goes out to where every one shown still has
# artwork, from 0.03-0.05 to 0.962-0.971 of the width on the seven of
# them, measured on 2026-12-16; the app cuts the artwork there
# (export_card.art_from). Urza, Planeswalker, the only meld planeswalker,
# has its artwork's top and height where Scryfall cuts them.
MELD_RESULT_ART_BOX = (0.050, 0.114, 0.912, 0.439)
MELD_PLANESWALKER_ART_BOX = (0.050, 0.095, 0.912, 0.382)
# A borderless card's artwork runs out to the card's own edges, past
# Scryfall's art crop at the usual box: this box keeps the usual top and
# height and spans the card, so its buttons sit as near the card's edge
# as other cards' sit to their artwork's, and the app cuts the artwork
# from the large picture. Its outer columns are artwork on all 246 shown,
# even the darkest, looked at on 2026-12-16. An extended-art printing's
# artwork runs to the card's sides too, under a black border: Scryfall
# cuts it at the usual box on The Hobbit Eternal's eight, as wide as the
# card on Flubs, the Fool and Mesmeric Sliver, all looked at on
# 2026-12-17. An Attraction's artwork, in Unfinity's frame, runs to the
# card's sides as well, from behind the title bar down to the type line:
# Scryfall cuts it at the usual box, which lines up with nothing on the
# card. This box spans the artwork on all 22 shown, its bottom just above
# the type line, looked at on 2026-12-17. A planeswalker's box spans the
# card in the same way at its own top and height (art_box_across).
BORDERLESS_ART_BOX = (0.0, 0.114, 1.0, 0.439)
# An aftermath card's first half, upright on the card's top half: the
# usual artwork's top, half as tall. Measured on 2026-12-16 on the 27
# shown, the same on all but for a pixel or two of width.
AFTERMATH_ART_BOX = (0.079, 0.114, 0.842, 0.222)
# Its second half's, on the card's bottom half as the picture is stored:
# printed turned a quarter clockwise, so this box is the artwork's shape
# turned. Measured on 2026-12-16 on the 27 shown, within 2 thousandths.
AFTERMATH_SECOND_ART_BOX = (0.552, 0.565, 0.283, 0.346)
# Both by frame, as SIDEWAYS_HALF_ART_BOXES: every one is in the modern one
AFTERMATH_HALF_ART_BOXES = {"2015": (AFTERMATH_ART_BOX, AFTERMATH_SECOND_ART_BOX)}
# Each half's artwork on a split card printed sideways, as the picture is
# stored (upright, the writing running up the side): the first half's is
# the lower one. By frame (see split_frame): the modern one's measured on
# Wear // Tear, whose two artworks have a gap between them, on 2026-11-16;
# the older ones' on 2026-12-17 on every split card shown in them, the same
# on all 23 in the 2003 frame, and Life // Death, the only one in the 1997
# frame; Commander 2016's on 2026-12-18 on Trial // Error.
SIDEWAYS_HALF_ART_BOXES = {
    "1997": ((0.129, 0.560, 0.341, 0.362), (0.129, 0.080, 0.341, 0.362)),
    "2003": ((0.152, 0.535, 0.404, 0.413), (0.152, 0.053, 0.404, 0.413)),
    "c16": ((0.160, 0.539, 0.392, 0.409), (0.160, 0.055, 0.392, 0.409)),
    "2015": ((0.145, 0.5, 0.39, 0.4), (0.145, 0.05, 0.39, 0.4)),
}
# Where each half's artwork sits in Scryfall's art crop of a split card,
# which holds both side by side, each the right way up, the first half's
# on the left: as left, top, width, height shares of the crop. A split
# card printed sideways has two of the same shape. An aftermath card's
# first is wider: its second starts at 61.2-61.5% of the crop's width
# on all 27 shown, measured on 2026-12-16, with no gap. Each cut stops
# a few pixels short of that line, so no sliver of the other shows.
SPLIT_HALF_CROPS = ((0.0, 0.0, 0.5, 1.0), (0.5, 0.0, 0.5, 1.0))
AFTERMATH_HALF_CROPS = ((0.0, 0.0, 0.611, 1.0), (0.615, 0.0, 0.385, 1.0))
# Sagas have tall art on the right half; classes and cases on the left
SAGA_ART_BOX = (0.502, 0.113, 0.418, 0.724)
CLASS_ART_BOX = (0.076, 0.113, 0.418, 0.724)
# A saga that is a creature too, as Final Fantasy's summons: its
# reminder text runs across the whole card above the chapters and the
# artwork, which starts lower. Measured on 2026-11-15 on Summon: Esper
# Maduin, the back of Esper Origins, the only one on the lists then.
SAGA_CREATURE_ART_BOX = (0.502, 0.208, 0.419, 0.548)
# A flip card (Kamigawa's, in the 2003 frame) has its upright side's text
# above its artwork and the other side's upside down below it, so the
# artwork sits in the middle. Measured on 2026-12-15 on Erayo, Soratami
# Ascendant and Initiate of Blood, the same in both to a thousandth.
FLIP_ART_BOX = (0.085, 0.314, 0.827, 0.344)
# Future Sight's "future" frame: its artwork runs left under the mana
# symbols and is cut by the frame's curves, and Scryfall's art crop is
# the part right of the symbols. The same box on all 29 of its cards
# shown, measured on 2026-12-16; its full-art cards (Blind Phantasm,
# Fomori Nomad) have a tall one, the same on both. Its printings are
# Future Sight's own and their reprints on The List, numbered "FUT-".
FUTURE_SIGHT_ART_BOX = (0.215, 0.123, 0.724, 0.431)
FUTURE_SIGHT_FULL_ART_BOX = (0.148, 0.125, 0.769, 0.692)
FUTURE_SIGHT_SET = "fut"
FUTURE_SIGHT_ON_THE_LIST = "FUT-"
# Mystery Booster 2 brought the frame back in 2024, with Scryfall's art
# crop cut where the modern frame's is: matched on Goblin Gang Leader
# and Velukan Dragon, the two shown, on 2026-12-16. The frame's later
# printings (promos, Mystery Booster sets) aren't measured yet.
MODERN_CUT_FUTURE_SETS = {"mb2"}
# Layouts whose front has its frame's usual art box. Mutate, prototype,
# leveler and meld cards print their difference in the text box only:
# every one shown (34, 19, 25, and the 14 meld parts) matched the usual
# box to a thousandth on 2026-12-16, in the 2003 frame too for levelers.
# A card melded from two has its own (MELD_RESULT_ART_BOX).
USUAL_ART_LAYOUTS = {
    "normal",
    "transform",
    "modal_dfc",
    "adventure",
    "prepare",
    "mutate",
    "prototype",
    "leveler",
    "meld",
}


def is_aftermath(card: Card) -> bool:
    """A split card whose second half is cast from the graveyard, printed
    on the card's bottom half turned sideways (Rags // Riches)"""
    return card.layout == "split" and "Aftermath" in card.keywords


def is_meld_result(card: Card) -> bool:
    """A card melded from two others, printed in halves on their backs
    (Brisela, Voice of Nightmares): Scryfall names it the meld result
    among the cards it relates"""
    return is_meld_result_printing(card.raw)


def art_box(card: Card) -> list[float] | None:
    faces = card.gameplay_faces()
    front = faces[0] if faces else None
    type_line = front.type_line if front else card.type_line
    if card.frame == "2015" and card.layout in ("class", "case"):
        box = CLASS_ART_BOX
    elif card.frame == "2015" and "Saga" in type_line:
        box = SAGA_CREATURE_ART_BOX if "Creature" in type_line else SAGA_ART_BOX
    elif card.frame == "2003" and card.layout == "flip":
        box = FLIP_ART_BOX
    elif card.frame == "2015" and is_aftermath(card):
        box = AFTERMATH_ART_BOX
    elif card.frame == "2015" and is_meld_result(card):
        walker = "Planeswalker" in type_line
        box = MELD_PLANESWALKER_ART_BOX if walker else MELD_RESULT_ART_BOX
    elif card.layout not in USUAL_ART_LAYOUTS:
        return None
    elif card.frame == "future":
        found = future_art_box(card)
        if found is None:
            return None
        box = found
    elif "Planeswalker" in type_line:
        found = planeswalker_art_box(card, front.oracle_text if front else "")
        if found is None:
            return None
        box = art_box_across(found) if art_runs_to_sides(card) else found
    elif art_runs_to_sides(card):
        box = BORDERLESS_ART_BOX
    else:
        found = ART_BOXES.get(card.frame or "")
        if found is None:
            return None
        box = found
    return list(box)


def art_runs_to_sides(card: Card) -> bool:
    """A printing in the modern frame whose artwork runs out to the card's
    sides: a borderless or extended-art one, or an Attraction"""
    effects = card.raw.get("frame_effects") or []
    return card.frame == "2015" and (
        card.raw.get("border_color") == "borderless"
        or "extendedart" in effects
        or "Attraction" in card.type_line
    )


def art_box_across(
    box: tuple[float, float, float, float],
) -> tuple[float, float, float, float]:
    """An art box's top and height, as wide as the card"""
    _, top, _, height = box
    return (0.0, top, 1.0, height)


def art_past_crop(card: Card) -> bool:
    """Whether the card's art box runs out past Scryfall's art crop, so
    the app cuts its artwork from the large picture: a melded card's, or
    one as wide as the card (art_runs_to_sides: a borderless,
    extended-art or Attraction printing) but a saga's"""
    box = art_box(card)
    across = box is not None and box[0] == 0.0 and box[2] == 1.0
    return is_meld_result(card) or across


def future_art_box(card: Card) -> tuple[float, float, float, float] | None:
    """A card in the "future" frame's art box by where its picture comes
    from, None for a printing not measured"""
    raw = card.raw
    if raw.get("set") in MODERN_CUT_FUTURE_SETS:
        return ART_BOXES["2015"]
    from_future_sight = raw.get("set") == FUTURE_SIGHT_SET or str(
        raw.get("collector_number", "")
    ).startswith(FUTURE_SIGHT_ON_THE_LIST)
    if not from_future_sight:
        return None
    return FUTURE_SIGHT_FULL_ART_BOX if raw.get("full_art") else FUTURE_SIGHT_ART_BOX


def planeswalker_art_box(
    card: Card, oracle_text: str
) -> tuple[float, float, float, float] | None:
    """A planeswalker's art box by its frame, None for a frame not
    measured"""
    if card.frame == "2015":
        if has_long_text(oracle_text):
            return PLANESWALKER_LONG_TEXT_ART_BOX
        return PLANESWALKER_ART_BOX
    if card.frame == "2003":
        return OLD_PLANESWALKER_ART_BOX
    if card.frame == "1997":
        return ART_BOXES["1997"]
    return None


# Double-faced layouts whose back has its frame's usual art box, or a
# saga's or a planeswalker's, as art_box knows them: a battle's back
# too, upright in the usual frame, looked at on 2026-12-17.
BACK_ART_LAYOUTS = {"transform", "modal_dfc", "battle"}


# Where to read on a card's picture, as shares of its width and height:
# the text box, below the type line and above the artist's credit, the
# same on every frame but those of TEXT_COLUMNS. Measured on Scryfall's pictures on 2026-11-12.
TEXT_LEFT, TEXT_RIGHT = 0.07, 0.93
TEXT_TOP, TEXT_BOTTOM = 0.60, 0.94
# Before Sixth Edition, a creature's type line read "Summon" and its
# creature type, which for some was the name: "Summon Ball Lightning".
# Such a printing has its type line read too.
SUMMON_UNTIL = "1999-04-21"
TYPE_LINE_TOP = 0.55
# That type line by itself, as left, top, right and bottom: see
# name_in_text.summon_type_line. Read a second time a little taller, which reads some
# Tesseract misses in the first: "Summon Bird" on Welkin Hawk. Measured on
# Scryfall's pictures on 2026-11-18.
SUMMON_TYPE_LINES = (
    (0.07, TYPE_LINE_TOP, 0.93, TEXT_TOP),
    (0.07, 0.54, 0.93, 0.605),
)
# A saga has its text in a column left of its artwork, a class and a case
# right of it: the column's left and right. The type line is below both.
# Measured on Scryfall's pictures on 2026-11-14.
TEXT_COLUMNS = {"saga": (0.07, 0.50), "class": (0.50, 0.93), "case": (0.50, 0.93)}
COLUMN_TOP, COLUMN_BOTTOM = 0.11, 0.84
# Their type line, as left, top, right and bottom
LOW_TYPE_LINE = (0.07, 0.84, 0.93, 0.905)
# Cards with a second, smaller spell printed on their one side, in a box
# of its own in half the text box - its name, mana cost and type line
# above its text: on the left for an adventure (an omen too, which
# Scryfall counts as one), on the right for a prepare card. The other
# half has the main part's text. Each part is asked about by itself
# (see part_of), and the whole text box is read for its name: its own
# half first. The halves' left and right, for the main part and the
# spell. Measured on Scryfall's pictures on 2026-11-16.
PART_COLUMNS = {
    "adventure": ((0.50, 0.93), (0.07, 0.50)),
    "prepare": ((0.07, 0.50), (0.50, 0.93)),
}
# Where the spell's text starts, below its type line
SPELL_TEXT_TOP = 0.72
# Each half's text box on a flip card, the upright one's first, between its
# name bar and its type line. The flipped half's is on the picture turned
# around, as that half reads: so is everything read there (see
# is_flipped_half). Measured on 2026-12-19 on all 20.
FLIP_TEXT_AREAS: tuple[tuple[float, float, float, float], ...] = (
    (0.07, 0.121, 0.93, 0.250),
    (0.07, 0.149, 0.93, 0.274),
)
# A planeswalker's type line sits right below its artwork, higher than
# other cards', and moves up with it when the abilities take this many
# lines or more. Its type there is nearly always a word of its name:
# "Legendary Planeswalker — Teferi". So the type line is read with the
# text, from the artwork's bottom: as in PLANESWALKER_ART_BOX and
# PLANESWALKER_LONG_TEXT_ART_BOX.
PLANESWALKER_LONG_TEXT_LINES = 4
PLANESWALKER_TEXT_TOP = 0.552
PLANESWALKER_LONG_TEXT_TOP = 0.483
# A transform card's back prints its type line in white on gold, which
# Tesseract misses when reading it with the darker text below. When the
# type isn't found there, the type line is read again by itself, this
# tall from the same top, enlarged in color: that finds it on Ajani,
# Nacatl Avenger and Tamiyo, Seasoned Scholar, where grayscale doesn't.
# Measured on Scryfall's pictures on 2026-11-17.
PLANESWALKER_TYPE_LINE_HEIGHT = 0.075
# A part of the picture: its left, top, right and bottom
Area = tuple[float, float, float, float]


def is_summon_printing(card: Card) -> bool:
    """A creature printed with a "Summon" type line"""
    released = card.raw.get("released_at") or ""
    return "Creature" in card.type_line and released < SUMMON_UNTIL


def name_in_low_type_line(card: Card) -> bool:
    """A saga, class or case with a word of its name in its type line:
    Urza's Saga, whose type line ends "Urza's Saga" too"""
    if card.layout not in TEXT_COLUMNS:
        return False
    type_words = {normalize(word) for word in card.type_line.split()}
    return any(
        len(part) >= 4 and part in type_words
        for part in (normalize(word) for word in card.name.split())
    )


def is_planeswalker(card: Card) -> bool:
    return "Planeswalker" in card.type_line


def has_long_text(oracle_text: str) -> bool:
    """A planeswalker's abilities take so many lines that its artwork is
    shorter"""
    return len(oracle_text.splitlines()) >= PLANESWALKER_LONG_TEXT_LINES


def part_of(card: Card, part: int) -> Card:
    """One part of a card in PART_COLUMNS as a card by itself, 0 for the
    main part and 1 for the spell: its own name, mana cost, type line and
    text, with both parts in its card_faces still, as both are printed."""
    raw = {**card.raw, **card.raw["card_faces"][part]}
    one = Card.from_raw(raw)
    # Card.from_raw takes the first face's mana cost for a card with faces
    one.mana_cost = raw.get("mana_cost") or None
    return one


def part_index(card: Card) -> int | None:
    """Which part of a card in PART_COLUMNS this is (see part_of): 0 for
    the main part, 1 for the spell. None for any other card, and for such
    a card as a whole."""
    return face_index(card) if card.layout in PART_COLUMNS else None


def flip_index(card: Card) -> int | None:
    """Which half of a flip card this is (see part_of): 0 for the upright
    one, 1 for the flipped one. None for any other card, and for a flip
    card as a whole."""
    return face_index(card) if card.layout == "flip" else None


def is_flipped_half(card: Card) -> bool:
    """A flip card's half printed upside down: its text is read, and its
    name bar measured, on the picture turned around"""
    return flip_index(card) == 1


def face_index(card: Card) -> int | None:
    """Which of its card's faces this part is, None for the whole card"""
    names = [face.get("name") for face in card.raw.get("card_faces") or []]
    return names.index(card.name) if card.name in names else None


def turned_around(box: list[float]) -> list[float]:
    """A box, as [left, top, width, height], on the picture turned around:
    from a flipped half as it reads to the picture as stored, or back"""
    left, top, width, height = box
    return [
        round(value, 4) for value in (1 - left - width, 1 - top - height, width, height)
    ]


def areas_to_read(card: Card) -> list[Area]:
    """Where the name may be printed outside the title bar: the text
    first, then a type line apart from it - or, for a part of a card
    with two (see part_of), its own half of the text box first, then the
    other part's. A flip card's half: its own text box only."""
    half = flip_index(card)
    if half is not None:
        return [FLIP_TEXT_AREAS[half]]
    part = part_index(card)
    if part is not None:
        tops = (TEXT_TOP, SPELL_TEXT_TOP)
        columns = PART_COLUMNS[card.layout]
        return [
            (columns[i][0], tops[i], columns[i][1], TEXT_BOTTOM)
            for i in (part, 1 - part)
        ]
    if is_planeswalker(card):
        long_text = has_long_text(card.raw.get("oracle_text") or "")
        top = PLANESWALKER_LONG_TEXT_TOP if long_text else PLANESWALKER_TEXT_TOP
        return [(TEXT_LEFT, top, TEXT_RIGHT, TEXT_BOTTOM)]
    column = TEXT_COLUMNS.get(card.layout)
    if column is None:
        top = TYPE_LINE_TOP if is_summon_printing(card) else TEXT_TOP
        return [(TEXT_LEFT, top, TEXT_RIGHT, TEXT_BOTTOM)]
    areas: list[Area] = [(column[0], COLUMN_TOP, column[1], COLUMN_BOTTOM)]
    if name_in_low_type_line(card):
        areas.append(LOW_TYPE_LINE)
    return areas


def planeswalker_type_line(text_area: Area) -> Area:
    """A planeswalker's type line by itself, at the top of the area read
    for its text (see areas_to_read)"""
    left, top, right, _ = text_area
    return (left, top, right, top + PLANESWALKER_TYPE_LINE_HEIGHT)


# Where the name sits in the title bar of each kind of card front, as
# shares of the card's width and height, measured on Scryfall's pictures
# on 2026-11-12: where the name starts, its top and height, where the
# mana cost ends on the right, and the width of one mana symbol. The top
# and height leave a little of the title bar above and below the
# letters, which the app paints the name over with.
@dataclass(frozen=True)
class NameArea:
    left: float
    top: float
    height: float
    cost_right: float
    symbol: float


NAME_AREAS = {
    "1993": NameArea(0.075, 0.033, 0.058, 0.918, 0.050),
    "1997": NameArea(0.085, 0.048, 0.046, 0.918, 0.046),
    "2003": NameArea(0.080, 0.050, 0.054, 0.918, 0.047),
    "2015": NameArea(0.080, 0.052, 0.051, 0.928, 0.0515),
}
# A planeswalker's title bar has another shape, thinner and higher, with
# its mana cost further in. Measured on 2026-11-15 on the five on the
# lists then, all in the modern frame. An older frame's planeswalker
# gets no name box.
PLANESWALKER_NAME_AREAS = {
    "2015": NameArea(0.072, 0.042, 0.040, 0.921, 0.0485),
}
# The small title bar of an adventure's or prepare card's spell, by
# layout (see PART_COLUMNS), in the modern frame. Measured
# on 2026-11-16 on the six on the lists then and Jadzi, Steward of Fate:
# the bar is a little taller on an adventure, but the letters sit in
# the same rows on all of them.
SPELL_NAME_AREAS = {
    "adventure": NameArea(0.080, 0.637, 0.032, 0.479, 0.0435),
    "prepare": NameArea(0.514, 0.637, 0.032, 0.931, 0.0445),
}
# Each half's name bar on a flip card, in the 2003 frame, the only one they
# are in: the upright one's, and the flipped one's on the picture turned
# around, as it reads. Both are thinner than a normal card's and sit lower,
# and start right where the first letter may: further left, the cover took
# its colors from the bar's dark rim, and was streaked.
# Their `cost_right` is 4 pixels past where the mana cost ends, so that the
# cover reaches the end of the longest names, which end right beside it:
# Homura, Human Ascendant, Rune-Tail, Kitsune Ascendant. Measured on
# 2026-12-19 on all 20, whose letters sit in the same rows.
FLIP_NAME_AREAS = {
    "2003": (
        NameArea(0.084, 0.0691, 0.0382, 0.926, 0.049),
        NameArea(0.084, 0.1000, 0.0382, 0.926, 0.049),
    ),
}


# Where a half's name sits on a split card printed sideways, on its
# picture as stored: in a title bar running up the card's left side,
# from the bar's lower end up to the mana cost at its top. All as shares
# of the card's width and height, for the second half, whose bar is the
# upper one: the bar's left and width, where its mana cost starts at the
# top and how far down each symbol takes it, and where its name starts
# at the bottom. The first half's bar is the same, `first_lower` lower.
@dataclass(frozen=True)
class SidewaysNameArea:
    left: float
    width: float
    cost_top: float
    symbol: float
    bottom: float
    first_lower: float


# By frame (see split_frame), the same with fuse or without. Chosen by
# painting over both names of every split card shown in each: on
# 2026-12-18 no letter left, at most a faint dot of a tail, on 43 in the
# modern frame, 23 in the 2003 one and Life // Death in the 1997 one.
# Trial // Error, the only one shown from Commander 2016, has the 2003
# frame's bars.
SIDEWAYS_NAME_AREAS = {
    "1997": SidewaysNameArea(0.051, 0.058, 0.0533, 0.0385, 0.457, 0.4805),
    "2003": SidewaysNameArea(0.077, 0.057, 0.0558, 0.0353, 0.4645, 0.4815),
    "c16": SidewaysNameArea(0.077, 0.057, 0.0558, 0.0353, 0.4645, 0.4815),
    "2015": SidewaysNameArea(0.077, 0.0555, 0.0529, 0.0366, 0.440, 0.460),
}
# A Room's bars sit elsewhere in the modern frame, the only one Rooms are
# in. Chosen in the same way on 2026-12-19, on all 28 shown. Its
# `cost_top` is 3 pixels above where the cost starts, so that the cover
# reaches the end of the longest names, which end right beside the cost:
# Porcelain Gallery, Restricted Office.
ROOM_NAME_AREA = SidewaysNameArea(0.058, 0.0555, 0.0523, 0.0356, 0.438, 0.457)
# A hybrid mana symbol ({B/G}) is drawn wider than the others. Measured on
# 2026-12-18 on the 25 split cards shown with one, all in the modern frame.
SIDEWAYS_HYBRID_SYMBOL = 0.044
# Room left between the mana cost and the name's area, as a share of the
# card's height
SIDEWAYS_NAME_GAP = 0.005
# Layouts with one name, in a title bar like a normal card's. A saga,
# class or case has its text beside its artwork, which TEXT_COLUMNS
# knows.
ONE_NAME_LAYOUTS = {"normal", *TEXT_COLUMNS}
# Frame effects with an icon left of the name: where the name starts then
NAME_AFTER_ICON = {"lesson": 0.165, "tombstone": 0.105}
# A transform card's front shows its own name only, after an icon telling
# which side is up: where the name starts then. Measured on Scryfall's
# pictures on 2026-11-14. A modal double-faced card's sides have their
# icon there too, and the same left edge: measured on 2026-11-17 on the
# three on the lists then.
TRANSFORM_NAME_LEFT = 0.16
# Frame effects whose transform back has its icon left of the name too,
# as the front: a sun and moon, Fable of the Mirror-Breaker's fan, and
# the like. Without one, the back's icon (a triangle pointing down) is
# on the right, where a mana cost would be, and the name starts where a
# normal card's does: so on four of the seven backs on the lists on
# 2026-11-15, Delver of Secrets' and Ajani, Nacatl Pariah's among them.
LEFT_ICON_BACKS = {
    "sunmoondfc",
    "compasslanddfc",
    "originpwdfc",
    "mooneldrazidfc",
    "waxingandwaningmoondfc",
    "fandfc",
}
# Where that icon on the right starts. Measured on Scryfall's pictures
# on 2026-11-15, the same on a planeswalker's back.
BACK_ICON_RIGHT_LEFT = 0.85
# Room left between the name's area and the mana cost, or the title
# bar's rounded end on a card without one
NAME_GAP = 0.02


def split_frame(card: Card) -> str:
    """Which of the measures by frame a split card goes by: its frame's,
    but Commander 2016's own for its two. They are in the modern frame,
    laid out almost as in the 2003 one."""
    if card.frame == "2015" and card.raw.get("set") == "c16":
        return "c16"
    return card.frame or ""


def sideways_name_area(card: Card) -> SidewaysNameArea | None:
    """The measures of a sideways split card's title bars, None for a
    frame not measured"""
    if card.frame == "2015" and "Room" in card.type_line:
        return ROOM_NAME_AREA
    return SIDEWAYS_NAME_AREAS.get(split_frame(card))


def sideways_name_box(
    area: SidewaysNameArea, mana_cost: str | None, half: int
) -> list[float]:
    """A half's name's box, from just below its mana cost down to its
    bar's lower end, 0 for the first half and 1 for the second"""
    symbols = re.findall(r"\{[^}]*\}", mana_cost or "")
    cost = sum(
        SIDEWAYS_HYBRID_SYMBOL if "/" in symbol else area.symbol for symbol in symbols
    )
    lower = area.first_lower if half == 0 else 0
    top = area.cost_top + cost + SIDEWAYS_NAME_GAP + lower
    bottom = area.bottom + lower
    return [round(value, 4) for value in (area.left, top, area.width, bottom - top)]


def face_of(card: Card, side: int) -> Card:
    """One side of a double-faced card as a card by itself, 0 for the
    front and 1 for the back. A transform card's picture shows only that
    side's name, text and type line - a normal card's or, like Fable of
    the Mirror-Breaker's front, a saga's. The other side's name is
    nowhere on it. Nor on a modal double-faced card's: the strip at its
    bottom left shows the other side's type and mana cost or ability,
    never its name."""
    raw = {key: value for key, value in card.raw.items() if key != "card_faces"}
    face = card.raw["card_faces"][side]
    layout = "saga" if "Saga" in face.get("type_line", "") else "normal"
    return Card.from_raw({**raw, **face, "layout": layout})


def title_name_box(
    card: Card, name_left: float | None = None, name_right: float | None = None
) -> list[float] | None:
    """Where the name sits in the title bar, or None for a card whose
    title bar isn't measured, or that prints more than one name.
    `name_left` is where the name starts after an icon not among the
    frame effects, and `name_right` where an icon in the mana cost's
    place starts: a transform card's."""
    raw = card.raw
    # One name on one side: a split card has two. Of an adventure or a
    # prepare card, only its main part's (see part_of), whose title bar
    # is a normal card's: its spell's is spell_part's.
    one_name = card.layout in ONE_NAME_LAYOUTS or part_index(card) == 0
    if not one_name or raw.get("lang") != "en":
        return None
    area = title_area(card)
    if area is None:
        return None
    left = max(
        [area.left]
        + ([name_left] if name_left is not None else [])
        + [
            NAME_AFTER_ICON[effect]
            for effect in raw.get("frame_effects") or []
            if effect in NAME_AFTER_ICON
        ]
    )
    return box_before_cost(area, left, card.mana_cost, name_right)


def flip_name_box(half: Card) -> list[float] | None:
    """Where a flip card's half (see part_of) has its name, on the picture
    as stored. None for a frame not measured, or a printing not in
    English."""
    index = flip_index(half)
    areas = FLIP_NAME_AREAS.get(half.frame or "")
    if index is None or areas is None or half.raw.get("lang") != "en":
        return None
    area = areas[index]
    box = box_before_cost(area, area.left, half.mana_cost)
    return turned_around(box) if is_flipped_half(half) else box


def box_before_cost(
    area: NameArea, left: float, mana_cost: str | None, name_right: float | None = None
) -> list[float]:
    """The name's box in a title bar, from `left` up to just before the
    mana cost, or before an icon starting at `name_right`"""
    right = (
        cost_left(area, mana_cost) if name_right is None else name_right
    ) - NAME_GAP
    return [round(value, 4) for value in (left, area.top, right - left, area.height)]


def title_area(card: Card) -> NameArea | None:
    """The measures of the card's title bar, or None for a frame not
    measured"""
    areas = PLANESWALKER_NAME_AREAS if "Planeswalker" in card.type_line else NAME_AREAS
    return areas.get(card.frame or "")


def cost_left(area: NameArea, mana_cost: str | None) -> float:
    """Where the mana cost starts in a title bar: its symbols, one beside
    the other, end at the bar's `cost_right`"""
    symbols = len(re.findall(r"\{[^}]*\}", mana_cost or ""))
    return area.cost_right - symbols * area.symbol


# Room added to each side of the mana cost's measured box, as shares of
# the card's width: a symbol's shadow falls to its left, and its rim may
# end a little past the measure, as scans differ. Chosen on 2026-11-22
# by painting over the cost of 118 cards on the lists, in every frame.
COST_LEFT_PAD = 0.01
COST_RIGHT_PAD = 0.004
# The 1997 frame's mana symbols, measured again for covering them on
# 2026-11-22, on the 48 cards of that frame on the lists then: 0.052 of
# the card's width apart, not NAME_AREAS' 0.046, and the last one's rim
# ends at 0.926, not 0.918. NAME_AREAS is near enough to end a name
# before them, not to cover them: the first of three symbols started
# up to 0.018 further left.
COST_AREAS = {"1997": replace(NAME_AREAS["1997"], cost_right=0.926, symbol=0.052)}


# Where the power and toughness sit in the box at the bottom right of
# each kind of card front, as shares of the card's width and height:
# left, top, width, height. Inside the box's light middle, which the app
# paints over them with, and wide enough for two digits on each side
# (Emrakul, the Promised End's 13/13). Chosen on 2026-11-22 by painting
# over them on the 202 cards in these frames on the lists then and 192
# more drawn at random from every card: the box sits up to 0.003 higher
# or lower from one scan to the next. The older frames print them on
# the frame itself, with no box around them, and aren't measured.
POWER_TOUGHNESS_BOXES = {
    "2003": (0.765, 0.902, 0.138, 0.036),
    "2015": (0.8, 0.9, 0.118, 0.0368),
}


# Where the type line sits in its bar below the artwork, as shares of
# the card's width and height: left, top and height. It runs right up to
# a little before the set symbol, which stays in sight: where that starts
# is measured once per set (see set_symbols.py), as the symbols' widths
# differ - the longest lines run to 0.84 of the width ("Legendary
# Enchantment Creature — Spider") and the widest symbols start at 0.80
# (M20's), so no edge fits every card. Chosen on 2026-11-22 by painting
# over the 196 creatures in this frame on the lists then and 120 more
# drawn at random from every card: all clean but one Mystery Booster 2
# playtest card in a frame of its own. The 2003 frame's set symbols fill
# the bar's height, so the rows above and below the line, which it is
# painted from, run through them: about one card in six was left with a
# smear.
CREATURE_TYPE_LINES = {"2015": (0.078, 0.569, 0.043)}
# Room left between the type line's cover and its set symbol, as a share
# of the card's width: 3 pixels of Scryfall's 488-pixel-wide picture,
# which the cover's right side takes its colors from (beforeSymbol in
# the app's nameFill.ts). The longest lines end about 3 pixels before
# the symbol (Kogla and Yidaro's, Jin-Gitaxias, Progress Tyrant's), so
# they are still covered, and on some scans of a set the symbol starts
# up to 2 pixels further left than on the one measured.
SYMBOL_GAP = 0.006


def horizontal_sides(card: Card) -> list[bool]:
    """Which sides are printed sideways: both halves of a split card
    (Fire // Ice, the Rooms), and a battle's front. An aftermath card is
    split too, but only its second half is turned, the other way: its
    side counts as upright (see ExportCard's aftermath)."""
    sides = len(card.image_sides())
    if card.layout == "split" and not is_aftermath(card):
        return [True] * sides
    if card.layout == "battle":
        return [side == 0 for side in range(sides)]
    return [False] * sides
