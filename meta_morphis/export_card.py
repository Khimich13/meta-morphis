"""What the app gets for each card: an ExportCard, built from Scryfall's
data by build_card, with where its artwork, name, mana cost and the like
are on its picture (card_layout.py) and where its name is in the text box
(name_in_text.py), and what filters pick it by. export.py writes these
into the app's files.
"""

import re
from collections.abc import Mapping
from types import MappingProxyType
from typing import NamedTuple, TypedDict

from meta_morphis import config
from meta_morphis.card_layout import (
    AFTERMATH_HALF_ART_BOXES,
    AFTERMATH_HALF_CROPS,
    BACK_ART_LAYOUTS,
    BACK_ICON_RIGHT_LEFT,
    COST_AREAS,
    COST_LEFT_PAD,
    COST_RIGHT_PAD,
    CREATURE_TYPE_LINES,
    LEFT_ICON_BACKS,
    ONE_NAME_LAYOUTS,
    PART_COLUMNS,
    POWER_TOUGHNESS_BOXES,
    SIDEWAYS_HALF_ART_BOXES,
    SPELL_NAME_AREAS,
    SPLIT_HALF_CROPS,
    SYMBOL_GAP,
    TRANSFORM_NAME_LEFT,
    art_box,
    art_past_crop,
    box_before_cost,
    cost_left,
    face_of,
    flip_name_box,
    horizontal_sides,
    is_aftermath,
    is_meld_result,
    part_of,
    sideways_name_area,
    sideways_name_box,
    split_frame,
    title_area,
    title_name_box,
)
from meta_morphis.models.card import Card, ImageSide
from meta_morphis.models.card_face import CardFace
from meta_morphis.name_in_text import ReadText, may_show_name_in_text, never_read
from meta_morphis.scryfall.artwork import by_artwork_only, keeps_art_box
from meta_morphis.set_symbols import SetSymbols, symbol_set
from meta_morphis.utils.text import normalize


class ArtFrom(TypedDict):
    # A picture of a side, and where the artwork sits on it, as [left,
    # top, width, height] shares: the app cuts the artwork from it. The
    # side's large picture, or for a split card's half, Scryfall's crop
    # of both halves' artwork.
    picture: str
    box: list[float]


class BackSide(TypedDict):
    # The back side's artwork alone, and who painted it
    art: str
    artist: str
    # Where the artwork sits on the back's picture, as art_box on the
    # front's. None when not measured for its kind of card.
    art_box: list[float] | None
    # As ExportCard's art_from
    art_from: ArtFrom | None
    # Where the name sits on the back's picture, as ExportCard's
    # name_box and name_text_boxes: only a transform or modal
    # double-faced card's back, which shows only its own name
    name_box: list[float] | None
    name_text_boxes: list[list[float]]
    # The back's own type, as ExportCard's type: Insectile Aberration's
    # "creature" on Delver of Secrets
    type: str


class SpellPart(TypedDict):
    # The spell's name: Petty Theft on Brazen Borrower
    name: str
    # Where its name sits on the card's picture, as ExportCard's name_box
    # and name_text_boxes, for the question about the spell alone, with
    # the main part's name left in sight. None when it can't be covered
    # everywhere it shows: then the spell is never asked about.
    name_box: list[float] | None
    name_text_boxes: list[list[float]]
    # Its own type, as ExportCard's type: "instant" or "sorcery"
    type: str


class CostPart(TypedDict):
    # The mana cost, as Scryfall writes it: "{1}{U}{U}"
    mana_cost: str
    # Where it sits in the title bar on the front picture, as [left, top,
    # width, height]: the app paints over it to ask what the card costs
    box: list[float]


class PowerToughness(TypedDict):
    # As printed, always whole numbers (see power_toughness): "2" and "3"
    # on a 2/3
    power: str
    toughness: str
    # Where they sit in the box at the bottom right of the front picture,
    # as [left, top, width, height]: the app paints over them to ask
    # what they are
    box: list[float]


class CreatureType(TypedDict):
    # As the type line prints them after the dash: ["Goblin", "Warrior"]
    # on a Goblin Warrior
    types: list[str]
    # Where the type line sits on the front picture, up to a little
    # before its set symbol, as [left, top, width, height]: the app paints
    # over it to ask what the types are
    box: list[float]


class CardHalf(TypedDict):
    # The half's name: Wear on Wear // Tear, Tok-Tok, Volcano Born on the
    # flip card Akki Lavarunner // Tok-Tok, Volcano Born
    name: str
    # Where its name sits on the card's picture, as stored - upright,
    # with the halves' writing running up the side - as [left, top,
    # width, height], for the question about this half alone, with the
    # other half's name left in sight. None when it isn't measured, or
    # may be printed in a split card's text box too, and always on an
    # aftermath card: then the half is asked about by its artwork only.
    name_box: list[float] | None
    # Where else the name is printed, as ExportCard's name_text_boxes: only
    # on a flip card, whose text is read for it
    name_text_boxes: list[list[float]]
    # Where the other half's name sits, on a flip card where it would give
    # this half's away: Erayo's Essence beside Erayo, Soratami Ascendant
    # (see names_alike). Covered with this half's then, and so is the
    # other's in its text, among name_text_boxes. None on every other card.
    other_name_box: list[float] | None
    # Its own type, as ExportCard's type: "instant" on Wear, "Room" on a
    # Room's door
    type: str
    # Where the app cuts its artwork from: its part of the card's `art`,
    # which holds both halves' (see card_layout.SPLIT_HALF_CROPS). None on a
    # flip card, whose halves share the one artwork.
    art_from: ArtFrom | None
    # Where its artwork sits on the card's picture as stored, where the
    # artwork lands after an answer, as ExportCard's art_box: on a card
    # printed sideways and an aftermath card's second half, the artwork's
    # shape turned. The same for both halves of a flip card. None on a
    # special or joke printing (see build_card).
    art_box: list[float] | None


class Played(NamedTuple):
    """How much one format plays one card, from the format's count of
    its decks - see get_count"""

    # Its place in the count, 1 for the most played. A name in the count
    # that is no card, such as a misspelling, keeps its place, so a
    # place may be skipped.
    rank: int
    # The share of decks that play it, in percent: 45.2. None for a format
    # ranked by EDHREC (EDHREC_FORMATS), which counts no decks.
    percent: float | None


class ExportCard(TypedDict):
    oracle_id: str
    name: str
    # One picture per physical side: two for a double-faced card. On a
    # card that melds, the second is the whole melded card, of which its
    # back shows half (see meld_half).
    images: list[str]
    # The same pictures larger, which the app loads only when the player
    # zooms into the card; empty when Scryfall lacks one for any side
    large_images: list[str]
    # Where the artwork sits on the front picture, as shares of its width
    # and height: [left, top, width, height]. The app flies the artwork
    # into it after a right answer. None for a card without a single art
    # box, such as a split card, or a kind not measured, as a special or
    # joke printing's (see build_card).
    art_box: list[float] | None
    # Where the name sits on the front picture, as [left, top, width,
    # height]: the app paints over it to ask which card it is from the
    # full picture. None when the name might show elsewhere on the card
    # and can't be covered there, or the printing's frame isn't measured
    # (see build_card): then the card is asked about by its artwork only.
    name_box: list[float] | None
    # Where else the name is printed on the front picture, in the text
    # box, as a list of [left, top, width, height]: one box for each
    # line a name runs over. The app paints over these too. Empty when
    # name_box is None.
    name_text_boxes: list[list[float]]
    # The front side's artwork alone, and who painted it. Scryfall asks
    # for the artist to be named wherever the artwork is shown by itself.
    art: str
    artist: str
    # Where the app cuts the front's artwork from instead, for a side
    # whose `art` catches text around it (see OWN_CROPS), or a melded or
    # borderless card's, whose `art` leaves off the artwork's sides. The app shows
    # `art` when it can't. None for every other card.
    art_from: ArtFrom | None
    # For each picture in `images`: whether that side is printed sideways,
    # to be read with the card turned a quarter clockwise. The app turns
    # it the right way up when there is room, in landscape.
    horizontal: list[bool]
    # An aftermath card (Rags // Riches): upright, but for its second half,
    # printed on the card's bottom half turned a quarter the other way
    # from a split card's, to be read with the card turned a quarter
    # counterclockwise. The large view turns it that way, in landscape.
    # Questions ask about either half (see halves).
    aftermath: bool
    # A flip card (Akki Lavarunner // Tok-Tok, Volcano Born, Kamigawa's
    # 20): its second half is printed upside down on its one side, so a
    # question about that half shows the card turned around (see halves)
    flip: bool
    # A card melded from two others (Brisela, Voice of Nightmares): those
    # two, as Scryfall lists them. Nothing on its picture names them, and
    # it has no back to turn to, so the large view names them under it.
    # Empty for every other card.
    melded_from: list[str]
    # One of the two (Bruna, the Fading Light): the card they meld into,
    # printed in halves on their backs, which the app doesn't show. The
    # large view names it under the card. None for every other card.
    melds_into: str | None
    # Which half of the melded card's picture, the second of `images`,
    # its back shows: "top", with the name, or "bottom", with the text
    # box (see scryfall/meld.py). Each is printed turned a quarter
    # clockwise, so the back reads turned a quarter counterclockwise, as
    # an aftermath card's second half. None for every other card, and for
    # one whose set has no printing of the melded card: no back to show.
    # Questions never ask about the back: it is half a card.
    meld_half: str | None
    # A double-faced card's back side, which a question may show instead
    # of the front: by its artwork, or a transform or modal double-faced
    # card's by its full picture too. None for a card with one side, or
    # whose back lacks its artwork or artist.
    back: BackSide | None
    # The second, smaller spell printed on an adventure or prepare card
    # (see card_layout.PART_COLUMNS), which a question may ask about
    # instead of the main part, by its full picture only: the artwork is
    # the main part's. Then name_box and name_text_boxes are the main
    # part's alone, and its spell's name stays in sight when it is asked.
    # None for every other card.
    spell: SpellPart | None
    # The two halves of a split card printed sideways (Wear // Tear, the
    # Rooms) or of an aftermath card (Commit // Memory), first half
    # first, in a frame whose artwork is measured (see split_halves). A
    # question asks about one half: by its part of `art` - the first
    # half's on the left - or by the full picture with its name covered.
    # Then name_box is None: the card has no one name to cover. The app
    # places a sideways card's buttons by the second half's art_box too.
    # A flip card's two halves as well, the upright one first, which share
    # the one artwork (see flip_halves). None for every other card, which
    # is asked about whole.
    halves: list[CardHalf] | None
    # The type of what the question about the full picture asks for (see
    # main_type): the front's on a double-faced card, the main part's on
    # one with a spell. "Name the creature"
    type: str
    # The mana cost, for the question about it (see cost_part). None for
    # a card not asked about its cost.
    cost: CostPart | None
    # The power and toughness, for the question about them (see
    # power_toughness). None for a card not asked about them.
    power_toughness: PowerToughness | None
    # The creature types, for the question about them (see
    # creature_type). None for a card not asked about them.
    creature_type: CreatureType | None
    # The rest is what the app's filters pick cards by, and its lists
    # sort them by, also in the search file (export_search.py).
    # The card's own colors, not its color identity, as letters in
    # COLOR_ORDER: "UR" on Fire // Ice, "" on a colorless card. A
    # double-faced card's are its front's, as it is in hand: Westvale
    # Abbey is colorless, though its back is black.
    colors: str
    # Scryfall's mana value: both halves added up on a split card, the
    # front's on a double-faced card. Written 3, not 3.0.
    mana_value: float
    # Every face's whole type line, joined by " // " as Scryfall joins
    # them: "Legendary Creature — Goblin Warrior", "Creature — Giant //
    # Instant — Adventure". The Type line filter finds a word on any face
    # (Adventure, a back's Werewolf); the Types filter reads the front's.
    type_line: str
    # The formats of FORMATS it is legal in, in that order
    legal_in: list[str]
    # The day it was first printed, e.g. "1993-08-05"; a day still to
    # come on a card being previewed. None if Scryfall gives no day.
    first_printed: str | None
    # EDHREC's rank, which Scryfall's data carries: 1 for the most
    # played in Commander. None for a card EDHREC doesn't rank.
    edhrec_rank: int | None
    # How much each format plays it, by format: only the formats whose
    # count has it, so {} for a card no format plays
    played: dict[str, Played]


# How much each format plays each card, by format and oracle id - see
# played_cards in export.py
PlayedCards = Mapping[str, Mapping[str, Played]]
# No format's count: every card played nowhere
NOT_PLAYED: PlayedCards = MappingProxyType({})

# The colors in the order Magic writes them: "UR", never "RU"
COLOR_ORDER = "WUBRG"


def image_urls(card: Card) -> list[str]:
    urls: list[str] = []
    for side in card.image_sides():
        # "grid" is the WebP version of "normal" - same picture, smaller file
        url = side.image_uris.get("grid") or side.image_uris.get("normal")
        if url:
            urls.append(url)
    return urls


def large_image_urls(card: Card) -> list[str]:
    urls = [side.image_uris.get("large") for side in card.image_sides()]
    # All sides or none, so the app never mixes sizes on one card
    return [url for url in urls if url] if all(urls) else []


def name_boxes(
    card: Card, read_text: ReadText = never_read, side: int = 0
) -> tuple[list[float] | None, list[list[float]]]:
    """Where the name sits on a side's picture, 0 for the front and 1 for
    a transform or modal double-faced card's back, for the question
    "which card is this?"
    asked with the full card: in the title bar, [left, top, width,
    height] up to just before the mana cost, and wherever `read_text`
    finds it in the text box. (None, []) when the name can't be covered
    everywhere it shows: then the question is never asked about this
    side.
    """
    name_left = name_right = None
    if card.layout == "transform":
        effects = set(card.raw.get("frame_effects") or [])
        if side == 0 or effects & LEFT_ICON_BACKS:
            name_left = TRANSFORM_NAME_LEFT
        else:
            name_right = BACK_ICON_RIGHT_LEFT
        card = face_of(card, side)
    elif card.layout == "modal_dfc":
        # Its icon is on the left on both sides
        name_left = TRANSFORM_NAME_LEFT
        card = face_of(card, side)
    elif side:
        # A battle's back isn't measured
        return None, []
    elif card.layout in PART_COLUMNS:
        # The main part alone: its spell is asked about by itself
        card = part_of(card, 0)
    return with_text_boxes(card, title_name_box(card, name_left, name_right), read_text)


def with_text_boxes(
    card: Card, title: list[float] | None, read_text: ReadText
) -> tuple[list[float] | None, list[list[float]]]:
    """The name's box in its title bar, and where `read_text` finds it in
    the text box too, when it may be printed there: (None, []) when it
    can't be covered there"""
    if title is None or not may_show_name_in_text(card):
        return title, []
    in_text = read_text(card)
    if in_text is None:
        return None, []
    return title, in_text


# The card types a question names, first the one taken from a type line
# with more than one: "Artifact Creature" is asked as a creature
MAIN_TYPES = [
    "Creature",
    "Land",
    "Planeswalker",
    "Battle",
    "Artifact",
    "Enchantment",
    "Instant",
    "Sorcery",
]


def main_type(type_line: str) -> str:
    """The one type a question names a card or a part of it by, from its
    type line: "creature", "land", ... in the order of MAIN_TYPES, and
    "Room" for a Room's door, which as an enchantment would sound wrong.
    "card" for a type line without any of these, or none at all."""
    types: set[str] = set()
    subtypes: set[str] = set()
    for part in type_line.split("//"):
        kinds, _, subs = part.partition("—")
        types.update(kinds.split())
        subtypes.update(subs.split())
    if "Room" in subtypes:
        return "Room"
    return next((kind.lower() for kind in MAIN_TYPES if kind in types), "card")


def front_type(card: Card) -> str:
    """The type the question about the front's full picture names (see
    main_type): the first face's on a card with faces, but a split card
    asked about whole names both halves'"""
    faces = card.raw.get("card_faces") or []
    if faces and card.layout != "split":
        return main_type(faces[0].get("type_line") or "")
    return main_type(card.type_line)


def spell_part(
    card: Card, read_text: ReadText = never_read, measured: bool = True
) -> SpellPart | None:
    """An adventure's or prepare card's spell, for the question about it
    alone (see card_layout.PART_COLUMNS); None for every other card. Its
    name isn't placed on a picture that isn't `measured` (see
    build_card)."""
    if card.layout not in PART_COLUMNS or len(card.raw.get("card_faces") or []) != 2:
        return None
    spell = part_of(card, 1)
    raw = spell.raw
    in_frame = measured and card.frame == "2015"
    area = SPELL_NAME_AREAS[card.layout] if in_frame else None
    title = None
    if area is not None and raw.get("lang") == "en":
        title = box_before_cost(area, area.left, spell.mana_cost)
    title, in_text = with_text_boxes(spell, title, read_text)
    return {
        "name": shown_name(spell.name),
        "name_box": title,
        "name_text_boxes": in_text,
        "type": main_type(spell.type_line),
    }


def split_halves(
    card: Card, art: str, measured: bool = True, has_art_box: bool = True
) -> list[CardHalf] | None:
    """A split card's two halves, printed sideways or an aftermath
    card's, each asked about by itself (see ExportCard's halves), in a
    frame whose artwork is measured: for an aftermath card, the modern
    one only. None for every other card. Each half's artwork is cut
    from `art`, the card's crop of both. Their names aren't placed on a
    picture that isn't `measured`, nor their artwork without
    `has_art_box` (see build_card)."""
    faces = card.raw.get("card_faces") or []
    aftermath = is_aftermath(card)
    sideways = all(horizontal_sides(card))
    if not (sideways or aftermath) or len(faces) != 2:
        return None
    by_frame = AFTERMATH_HALF_ART_BOXES if aftermath else SIDEWAYS_HALF_ART_BOXES
    art_boxes = by_frame.get(split_frame(card))
    if art_boxes is None:
        return None
    crops = AFTERMATH_HALF_CROPS if aftermath else SPLIT_HALF_CROPS
    halves: list[CardHalf] = []
    for index in (0, 1):
        half = part_of(card, index)
        other = faces[1 - index].get("oracle_text") or ""
        in_text = may_show_name_in_text(half) or half.name.lower() in other.lower()
        # An aftermath half's name isn't measured: asked by its artwork only
        area = None if aftermath else sideways_name_area(card)
        box = None
        if (
            measured
            and area is not None
            and card.raw.get("lang") == "en"
            and not in_text
        ):
            box = sideways_name_box(area, half.mana_cost, index)
        halves.append(
            {
                "name": shown_name(half.name),
                "name_box": box,
                "name_text_boxes": [],
                "other_name_box": None,
                "type": main_type(half.type_line),
                "art_from": {"picture": art, "box": list(crops[index])},
                "art_box": list(art_boxes[index]) if has_art_box else None,
            }
        )
    return halves


def flip_halves(
    card: Card,
    read_text: ReadText = never_read,
    measured: bool = True,
    has_art_box: bool = True,
) -> list[CardHalf] | None:
    """A flip card's two halves, the upright one and the one printed upside
    down, each asked about by itself (see ExportCard's halves): by the
    artwork they share, or by the full picture with its name covered. None
    for every other card. `measured` and `has_art_box` as for
    split_halves."""
    if card.layout != "flip" or len(card.raw.get("card_faces") or []) != 2:
        return None
    parts = [part_of(card, index) for index in (0, 1)]
    covers = [
        with_text_boxes(half, flip_name_box(half) if measured else None, read_text)
        for half in parts
    ]
    alike = names_alike(parts[0].name, parts[1].name)
    halves: list[CardHalf] = []
    for index, half in enumerate(parts):
        title, in_text = covers[index]
        other_title = None
        if alike:
            other_title, other_in_text = covers[1 - index]
            # Either name left in sight would give the other away
            if title is None or other_title is None:
                title, other_title, in_text = None, None, []
            else:
                in_text = [*in_text, *other_in_text]
        halves.append(
            {
                "name": shown_name(half.name),
                "name_box": title,
                "name_text_boxes": in_text,
                "other_name_box": other_title,
                "type": main_type(half.type_line),
                "art_from": None,
                "art_box": art_box(card) if has_art_box else None,
            }
        )
    return halves


def names_alike(one: str, other: str) -> bool:
    """Two names share a word of 4 letters or more, with "'s" or without:
    Erayo, Soratami Ascendant and Erayo's Essence, Kitsune Mystic and
    Autumn-Tail, Kitsune Sage. Beside one of them, the other is easily
    picked out of four answers."""
    first, second = (
        {normalize(re.sub(r"['’]s$", "", word)) for word in name.split()}
        for name in (one, other)
    )
    return any(len(word) >= 4 for word in first & second)


def cost_part(card: Card) -> CostPart | None:
    """The card's mana cost and where it sits in its title bar, for the
    question about the cost: asked, for now, only of a card with one
    side and one cost (see ONE_NAME_LAYOUTS) in a frame whose title bar
    is measured. None for any other card, and for one without a cost:
    a land, or a card cast only by suspend."""
    if card.layout not in ONE_NAME_LAYOUTS or not card.mana_cost:
        return None
    area = title_area(card)
    if area is None:
        return None
    # No planeswalker is measured in the frames of COST_AREAS
    area = COST_AREAS.get(card.frame or "", area)
    left = cost_left(area, card.mana_cost) - COST_LEFT_PAD
    right = area.cost_right + COST_RIGHT_PAD
    box = (left, area.top, right - left, area.height)
    return {"mana_cost": card.mana_cost, "box": [round(value, 4) for value in box]}


# Layouts with one side and one power and toughness, in their box
# (card_layout.POWER_TOUGHNESS_BOXES): an adventure's or prepare card's
# are its main part's
POWER_TOUGHNESS_LAYOUTS = {"normal", "adventure", "prepare"}
WHOLE_NUMBER = re.compile(r"[0-9]+")


def power_toughness(card: Card) -> PowerToughness | None:
    """The card's power and toughness, and where they sit, for the
    question about them: asked only of a card with one side (see
    POWER_TOUGHNESS_LAYOUTS) in a frame whose box is measured, and only
    when both are whole numbers - not Tarmogoyf's */1+*. None for any
    other card, and for a spacecraft, which prints them in its text box
    beside a station ability."""
    box = POWER_TOUGHNESS_BOXES.get(card.frame or "")
    faces = card.gameplay_faces()
    if box is None or card.layout not in POWER_TOUGHNESS_LAYOUTS or not faces:
        return None
    front = faces[0]
    if "Spacecraft" in front.type_line:
        return None
    power, toughness = front.power or "", front.toughness or ""
    if not (WHOLE_NUMBER.fullmatch(power) and WHOLE_NUMBER.fullmatch(toughness)):
        return None
    return {"power": power, "toughness": toughness, "box": list(box)}


# No set's symbol measured: no question about a creature's types
NO_SYMBOLS: SetSymbols = MappingProxyType({})


def creature_types(card: Card) -> list[str] | None:
    """The creature types the card can be asked: those of a creature with
    one side (see POWER_TOUGHNESS_LAYOUTS) in a frame whose type line is
    measured. None for any other card, and for one whose name gives its
    types away (see name_gives_types)."""
    faces = card.gameplay_faces()
    if (
        card.frame not in CREATURE_TYPE_LINES
        or card.layout not in POWER_TOUGHNESS_LAYOUTS
        or not faces
    ):
        return None
    front = faces[0]
    kinds, _, after = front.type_line.partition("—")
    types = after.split()
    if "Creature" not in kinds.split() or not types:
        return None
    if name_gives_types(front.name, types):
        return None
    return types


def creature_type(card: Card, symbols: SetSymbols = NO_SYMBOLS) -> CreatureType | None:
    """The card's creature types and where its type line sits, for the
    question about them, up to a little before its set symbol, which
    `symbols` says the place of. None for a card not asked about them
    (see creature_types), and for one of a set whose symbol isn't
    measured."""
    types = creature_types(card)
    symbol = symbols.get(symbol_set(card))
    if types is None or symbol is None:
        return None
    left, top, height = CREATURE_TYPE_LINES[card.frame or ""]
    box = [left, top, symbol - SYMBOL_GAP - left, height]
    return {"types": types, "box": [round(value, 4) for value in box]}


def name_gives_types(name: str, types: list[str]) -> bool:
    """Every one of the types starts a word of the name, ignoring case
    and accents: Goblin King is a Goblin, Ravenous Rats a Rat. Asked, the
    question would answer itself, and a right answer would move the card
    up a level for nothing. A name holding only some of them still leaves
    a question: Goblin Warchief, a Goblin Warrior, might be a Goblin
    Scout."""
    words = [normalize(word) for word in re.split(r"[\s-]+", name)]
    return all(
        any(word.startswith(normalize(kind)) for word in words) for kind in types
    )


# Sides whose artwork from Scryfall catches text around it, cut by the
# app from the side's large picture instead, at the side's art box.
# Found on 2026-11-15 by comparing the shape of every card's artwork from
# Scryfall with its art box: only Summon: Esper Maduin's, whose frame
# has the artwork lower than a saga's (see
# card_layout.SAGA_CREATURE_ART_BOX), was
# off - Scryfall cuts it as a saga's, with text above and below.
OWN_CROPS = {"Summon: Esper Maduin"}


def art_from(side: ImageSide, box: list[float] | None, cut: bool) -> ArtFrom | None:
    """Where the app cuts this side's artwork from, for one to `cut`: in
    OWN_CROPS, or a melded or borderless card (see card_layout.art_past_crop)"""
    picture = side.image_uris.get("large")
    if not cut or box is None or picture is None:
        return None
    return {"picture": picture, "box": box}


def meld_names(card: Card, component: str) -> list[str]:
    """The names of the cards a meld card relates to of one kind, as
    Scryfall lists them in all_parts: "meld_part" for the two melded
    together, "meld_result" for the card they make"""
    if card.layout != "meld":
        return []
    return [
        part["name"]
        for part in card.raw.get("all_parts") or []
        if part.get("component") == component
    ]


def melded_from(card: Card) -> list[str]:
    """The two cards a melded card is made from: Bruna, the Fading Light
    and Gisela, the Broken Blade for Brisela, Voice of Nightmares. Empty
    for every other card."""
    return meld_names(card, "meld_part") if is_meld_result(card) else []


def melds_into(card: Card) -> str | None:
    """The card one of two melds into with the other: Brisela, Voice of
    Nightmares for Bruna, the Fading Light. None for every other card,
    the melded card itself too."""
    if is_meld_result(card):
        return None
    results = meld_names(card, "meld_result")
    return results[0] if results else None


# Names that read oddly on an answer button, shown shorter in the app:
# for each side's name, the name the app gets. Final Fantasy's summons
# print "Summon:" before the name - and only Summon: Esper Maduin was on
# the lists on 2026-11-15, where the word alone told it apart.
SHOWN_NAMES = {"Summon: Esper Maduin": "Esper Maduin"}


def shown_name(name: str) -> str:
    """The card's name for the app: each side's, joined by " // " as
    Scryfall does, with the names in SHOWN_NAMES shortened"""
    return " // ".join(SHOWN_NAMES.get(side, side) for side in name.split(" // "))


def back_side(
    card: Card,
    read_text: ReadText = never_read,
    measured: bool = True,
    has_art_box: bool = True,
) -> BackSide | None:
    """A double-faced card's back, for questions about its artwork, and
    a transform or modal double-faced card's about its full picture
    too; None for a card with
    one side, or a back without artwork or artist, or whose artwork is
    of another printing. Nothing is placed on a picture that isn't
    `measured` (see build_card): then only its artwork is asked, and the
    back keeps its art box only with `has_art_box`, as the front does."""
    sides = card.image_sides()
    if len(sides) < 2:
        return None
    back = sides[1]
    art = back.image_uris.get("art") or back.image_uris.get("art_crop")
    if not art or not back.artist or card.id not in art:
        return None
    face = face_of(card, 1)
    box = art_box(face) if has_art_box and card.layout in BACK_ART_LAYOUTS else None
    title, in_text = name_boxes(card, read_text, side=1) if measured else (None, [])
    return {
        "art": art,
        "artist": back.artist,
        "art_box": box,
        # A borderless back's artwork runs out past Scryfall's cut, as a
        # borderless front's does (Jurassic Park, the back of Welcome to . . .)
        "art_from": art_from(back, box, face.name in OWN_CROPS or art_past_crop(face)),
        "name_box": title,
        "name_text_boxes": in_text,
        "type": main_type(face.type_line),
    }


def own_colors(front: CardFace) -> str:
    """The colors of a card's front, in COLOR_ORDER: Scryfall gives them
    in any order"""
    return "".join(color for color in COLOR_ORDER if color in front.colors)


def legal_in(card: Card) -> list[str]:
    """The formats of FORMATS the card is legal in, in that order"""
    legalities = card.raw.get("legalities")
    if not isinstance(legalities, dict):
        return []
    return [name for name in config.FORMATS if legalities.get(name) == "legal"]


def edhrec_rank(card: Card) -> int | None:
    rank = card.raw.get("edhrec_rank")
    return rank if isinstance(rank, int) else None


def build_card(
    card: Card,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
    played: PlayedCards = NOT_PLAYED,
) -> ExportCard | None:
    # Without an id the app can't tell cards apart, without its pictures
    # and artist it can't show or ask about the card, and without a mana
    # value the filters can't place it - leave such a card out. None
    # lacked a mana value on 2026-12-01: Scryfall gives every card one.
    images = image_urls(card)
    sides = card.image_sides()
    if not card.oracle_id or not images or not sides or card.cmc is None:
        return None
    front = sides[0]
    # "art" is the WebP version of "art_crop"
    art = front.image_uris.get("art") or front.image_uris.get("art_crop")
    if not art or not front.artist:
        return None
    # The full card shown after answering must be the same printing as
    # the artwork asked about. Scryfall's picture links carry the
    # printing's id, so both links must contain this card's id.
    if card.id not in art or not all(card.id in image for image in images):
        return None
    # A card shown in a special or joke printing, whose frame changes
    # from set to set (see by_artwork_only), has nothing placed on its
    # picture: it is asked about by its artwork only, the art box left
    # out too, so a right answer doesn't fly the artwork to a wrong place,
    # but for the kinds whose artwork is still where a box says
    # (keeps_art_box): borderless and extended art, the "future" frame,
    # Unfinity's, a promo set apart only by its stamp.
    measured = not by_artwork_only(card.raw)
    title, in_text = name_boxes(card, read_text) if measured else (None, [])
    has_art_box = measured or keeps_art_box(card.raw)
    front_box = art_box(card) if has_art_box else None
    faces = card.gameplay_faces()
    front_name = faces[0].name if len(sides) > 1 and faces else card.name
    # A whole number as one, so the file has 3 rather than 3.0
    mana_value = float(card.cmc)
    if mana_value.is_integer():
        mana_value = int(mana_value)
    oracle_id = card.oracle_id
    large_images = large_image_urls(card)
    horizontal = horizontal_sides(card)
    # A card that melds: the melded card's picture as its second side,
    # whose half the app shows. Upright as stored, turned as it is read
    # (see meld_half), so not marked sideways.
    meld = card.meld_back
    if meld:
        images = [*images, meld.picture]
        # All sides or none, as large_image_urls gives them
        large_images = (
            [*large_images, meld.large] if large_images and meld.large else []
        )
        horizontal = [*horizontal, False]
    return {
        "oracle_id": oracle_id,
        "name": shown_name(card.name),
        "images": images,
        "large_images": large_images,
        "art_box": front_box,
        "name_box": title,
        "name_text_boxes": in_text,
        "art": art,
        "artist": front.artist,
        # A melded or borderless card's artwork runs out past Scryfall's cut
        "art_from": art_from(
            front, front_box, front_name in OWN_CROPS or art_past_crop(card)
        ),
        "horizontal": horizontal,
        "aftermath": is_aftermath(card),
        "flip": card.layout == "flip",
        "melded_from": melded_from(card),
        "melds_into": melds_into(card),
        "meld_half": meld.half if meld else None,
        "back": back_side(card, read_text, measured, has_art_box),
        "spell": spell_part(card, read_text, measured),
        "halves": split_halves(card, art, measured, has_art_box)
        or flip_halves(card, read_text, measured, has_art_box),
        "type": front_type(card),
        "cost": cost_part(card) if measured else None,
        "power_toughness": power_toughness(card) if measured else None,
        "creature_type": creature_type(card, symbols) if measured else None,
        "colors": own_colors(faces[0]),
        "mana_value": mana_value,
        "type_line": " // ".join(face.type_line for face in faces),
        "legal_in": legal_in(card),
        "first_printed": card.first_printed,
        "edhrec_rank": edhrec_rank(card),
        "played": {
            format_name: by_card[oracle_id]
            for format_name, by_card in played.items()
            if oracle_id in by_card
        },
    }
