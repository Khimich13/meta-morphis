from dataclasses import dataclass, field
from typing import Any

from meta_morphis.models.card_face import CardFace
from meta_morphis.scryfall.meld import MeldBack


def layout_of(raw: dict[str, Any]) -> str:
    """The card's layout as Scryfall gives it, but "battle" for a battle:
    Scryfall gave battles a layout of their own, and by 2026-12-17 gives
    them "transform", like any card that turns over. A battle's front is
    printed sideways, its name down its side, so it can't be measured
    like a transform card's (see card_layout.horizontal_sides)."""
    layout = raw.get("layout") or "normal"
    faces = raw.get("card_faces") or []
    if layout == "transform" and faces:
        front_types = (faces[0].get("type_line") or "").split(" — ")[0]
        if "Battle" in front_types.split():
            return "battle"
    return layout


def oracle_id_of(raw: Any) -> str | None:
    """The oracle_id in a card's Scryfall JSON: None when it has none."""
    # JSON that isn't an object (`null`, a list), or a face that isn't
    # one, has no oracle_id
    try:
        oracle_id = raw.get("oracle_id")
        # A reversible card has no oracle_id of its own - each face
        # carries one, the same on both
        faces = raw.get("card_faces")
        if oracle_id is None and isinstance(faces, list) and faces:
            oracle_id = faces[0].get("oracle_id")
    except AttributeError:
        return None
    return oracle_id if isinstance(oracle_id, str) else None


@dataclass(frozen=True)
class PrintedIn:
    """A set a card was printed in, for the filter that picks cards by
    set: one with cards of its own, not a promo or token set (see
    SET_TYPES_LEFT_OUT in scryfall/bulk.py)"""

    # Scryfall's code for it: "blb"
    code: str
    # "Bloomburrow"
    name: str
    # The day the card's earliest printing in it came out, e.g.
    # "2024-08-02": a set's day is the one most of its cards have (see
    # search_sets in export_search.py)
    released_at: str
    # An expansion or a core set (MAIN_SET_TYPES in scryfall/bulk.py):
    # the filter offers these first
    main: bool
    # The card's rarities in it, for the filter by rarity: a letter each
    # (RARITY_LETTERS in scryfall/bulk.py), in that order. Nearly always
    # one; "rm" when one printing is rare and another mythic, as some of
    # The List's and Secret Lair's are.
    rarities: str


@dataclass
class ImageSide:
    """One physical side of a card that has its own picture: two for a
    transform or modal double-faced card, one for everything else -
    a split or adventure card is two faces printed on a single side.
    """

    image_uris: dict[str, str]
    artist: str | None


@dataclass
class Card:
    id: str
    name: str
    mana_cost: str | None
    type_line: str
    faces: list[CardFace]
    raw: dict[str, Any]
    oracle_id: str | None = None
    layout: str = "normal"
    # The printing's frame design, e.g. "1997" or "2015"
    frame: str | None = None
    cmc: float | None = None
    color_identity: list[str] = field(default_factory=list)
    keywords: list[str] = field(default_factory=list)
    scryfall_uri: str | None = None
    image_uris: dict[str, str] | None = None
    # The card's own gameplay fields as a face, for a card without
    # `card_faces` - lets gameplay_faces() treat every layout the same.
    single_face: CardFace | None = None
    # The day the card was first printed, e.g. "1993-08-05", the earliest
    # of all its printings. Set by read_cards and read_every_card, which
    # read them all; a printing alone doesn't say.
    first_printed: str | None = None
    # A card that melds: its back, half of the card it melds into, from
    # that card's printing in the same set. Set by read_cards and
    # read_every_card, which read the melded card's printings too.
    meld_back: MeldBack | None = None
    # Every set it was printed in, sorted by code. Set by read_cards and
    # read_every_card, as first_printed is.
    printed_in: list[PrintedIn] = field(default_factory=list)

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> "Card":
        faces: list[CardFace] = []

        # Build CardFace objects if present
        if "card_faces" in raw:
            for face in raw["card_faces"]:
                faces.append(CardFace.from_raw(face, raw))

        # Determine mana_cost
        if faces:
            mana_cost = faces[0].mana_cost
        else:
            mana_cost = raw.get("mana_cost")

        single_face = None
        if not faces:
            single_face = CardFace.from_raw(
                {**raw, "type_line": raw.get("type_line", "")}, raw
            )

        cmc = raw.get("cmc")
        # A reversible card - the same card on both sides - has its mana
        # value on each face only
        if cmc is None and faces:
            cmc = raw["card_faces"][0].get("cmc")

        return cls(
            id=raw["id"],
            name=raw["name"],
            mana_cost=mana_cost,
            type_line=raw.get("type_line", ""),
            faces=faces,
            raw=raw,
            oracle_id=oracle_id_of(raw),
            layout=layout_of(raw),
            frame=raw.get("frame"),
            cmc=cmc,
            color_identity=raw.get("color_identity") or [],
            keywords=raw.get("keywords") or [],
            scryfall_uri=raw.get("scryfall_uri"),
            image_uris=raw.get("image_uris"),
            single_face=single_face,
        )

    def gameplay_faces(self) -> list[CardFace]:
        """Every face a player can cast or read: the card itself when it
        has a single face, otherwise each of `card_faces` in print order.
        """
        if self.faces:
            return self.faces
        return [self.single_face] if self.single_face else []

    def image_sides(self) -> list[ImageSide]:
        # Transform and modal DFCs carry images per face and none at the
        # top level; split, adventure and flip cards are the reverse.
        sides = [
            ImageSide(face.image_uris, face.artist)
            for face in self.faces
            if face.image_uris
        ]
        if sides:
            return sides
        if self.image_uris:
            # Faces already fall back to the card-level artist
            faces = self.gameplay_faces()
            artist = faces[0].artist if faces else None
            return [ImageSide(self.image_uris, artist)]
        return []

    def __str__(self) -> str:
        output = (
            f"Name: {self.name}\n"
            f"Type Line: {self.type_line}\n"
            f"Mana Cost: {self.mana_cost}\n"
        )
        for face in self.faces:
            output += f"{face}"

        return output
