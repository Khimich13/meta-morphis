"""Chooses which printing of a card the app shows: the newest printing of
the artwork that appears on the most printings - the art a player has
most likely seen.
"""

import re
from typing import Any

# The joke sets - Unglued, Unhinged, Unfinity and the like - and most
# playtest cards. Their frames break the rules card_layout.py measures
# by, so a card shown in one is asked about by its artwork only (see
# by_artwork_only). Most of their cards are in no format; Unfinity's
# without an acorn are, 119 of them on 2026-12-15 (Clowning Around in
# Pauper, "_____ Goblin" in cEDH).
FUNNY_SET_TYPE = "funny"


def choose_printing(printings: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The printing the app shows, of those a player could meet at a table
    (is_table_printing), chosen by _choose: of those whose frame
    card_layout.py measures, or, for a card with none, of all of them -
    and then the card is asked about by its artwork only (see
    by_artwork_only). So on 2026-12-15 were 305 legal cards printed only
    in special versions - borderless, promo, "future" frame, most in
    Commander decks and Secret Lair - and 119 printed only in Unfinity.
    None if no printing has the pictures to show.
    """
    at_table = [printing for printing in printings if is_table_printing(printing)]
    measured = [printing for printing in at_table if not by_artwork_only(printing)]
    return _choose(measured) or _choose(at_table)


def _choose(printings: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Group the printings by artwork, take the artwork printed most often -
    the older one when two are printed equally often, since it has been in
    players' hands longer - and return the newest printing of it, which is
    usually the best scan, passing over one whose scan is off - artwork
    cut wrong, or an etched foil - while the artwork has another. Of two
    printed the same day, the first by set code and then by collector
    number - see _in_set_order. None if no printing has the pictures to
    show.
    """
    by_artwork: dict[str, list[dict[str, Any]]] = {}
    for printing in printings:
        artwork = _illustration_id(printing)
        if artwork is None or not _has_pictures(printing):
            continue
        by_artwork.setdefault(artwork, []).append(printing)

    if not by_artwork:
        return None

    most_printed = min(
        by_artwork.values(),
        key=lambda group: (-len(group), min(_released(p) for p in group)),
    )
    scanned_well = [p for p in most_printed if not scan_is_off(p)]
    # max() keeps the first of the newest, so the order decides a tie
    in_order = sorted(scanned_well or most_printed, key=_in_set_order)
    return max(in_order, key=_released)


# The fields of a printing that choose_printing and the functions below
# read, at its top and on each of its faces. To choose among every
# card's printings, read_every_card keeps only these, so all of
# Scryfall's card data fits in memory: a field read here must be added
# here, or read_every_card chooses as if the printing lacked it.
CHOICE_FIELDS = (
    "id",
    "games",
    "lang",
    "promo",
    "digital",
    "border_color",
    "oversized",
    "set_type",
    "frame",
    "frame_effects",
    "full_art",
    "illustration_id",
    "image_uris",
    "set",
    "collector_number",
    "released_at",
    # Not read by choose_printing, but kept for the sets a card was
    # printed in and its rarities there (see _printed_in in bulk.py), as
    # set and set_type are
    "set_name",
    "rarity",
)
FACE_CHOICE_FIELDS = ("illustration_id", "image_uris")


def for_choosing(printing: dict[str, Any]) -> dict[str, Any]:
    """The printing with only the fields choose_printing reads"""
    kept = {key: printing[key] for key in CHOICE_FIELDS if key in printing}
    faces = printing.get("card_faces")
    if isinstance(faces, list):
        kept["card_faces"] = [
            {key: face[key] for key in FACE_CHOICE_FIELDS if key in face}
            for face in faces
            if isinstance(face, dict)
        ]
    return kept


def is_table_printing(printing: dict[str, Any]) -> bool:
    """A printing a player could meet at a table: paper and English only,
    and none of the cards no tournament allows - gold-bordered and
    oversized cards, and memorabilia. Scryfall's card data also has cards
    from sets printed only in another language, such as Renaissance in
    French.
    """
    return (
        "paper" in (printing.get("games") or [])
        and printing.get("lang") == "en"
        and not printing.get("digital")
        and printing.get("border_color") != "gold"
        and not printing.get("oversized")
        and printing.get("set_type") != "memorabilia"
    )


def is_special_version(printing: dict[str, Any]) -> bool:
    """A promo, or a printing in a showcase, borderless, extended-art,
    full-art or "future" frame"""
    effects = printing.get("frame_effects") or []
    return (
        bool(printing.get("promo"))
        or printing.get("border_color") == "borderless"
        or printing.get("frame") == "future"
        or "showcase" in effects
        or "extendedart" in effects
        or bool(printing.get("full_art"))
    )


def by_artwork_only(printing: dict[str, Any]) -> bool:
    """A printing whose frame card_layout.py doesn't measure, so a card
    shown in it is asked about by its artwork only: a special version,
    whose frame changes from set to set, or one of a joke set
    (FUNNY_SET_TYPE)"""
    return is_special_version(printing) or printing.get("set_type") == FUNNY_SET_TYPE


def keeps_art_box(printing: dict[str, Any]) -> bool:
    """A printing asked by its artwork only (by_artwork_only) whose
    artwork Scryfall still cuts where card_layout.py's art boxes say, so
    the card keeps its box: a right answer flies the artwork into place
    and the card's buttons go in its corner (#90). Matched on every card
    shown of each kind, on 2026-12-15 and 2026-12-16:
    - a joke set's printing in the black-bordered modern frame: Unfinity's
      cards and its four showcase ones. Its Attractions' artwork fills the
      card's top half but is cut at the usual box: art_box gives them a
      box as wide as the card (card_layout.art_runs_to_sides) and the app
      cuts their artwork from the large picture.
    - the "future" frame, whose own boxes art_box knows.
    - a borderless printing, from twenty sets, or an extended-art one,
      from three: art_box gives them a box as wide as the card
      (card_layout.art_runs_to_sides), or a saga's.
    - a promo set apart only by its stamp, in its frame and at its box:
      March of the Machine Commander's and Murders at Karlov Manor's
      prerelease cards, a Grand Prix one, the 1993 frame's three, a
      Buy-a-Box planeswalker.
    Left out, as none is shown to measure: a promo, showcase or full-art
    printing in a frame of its own, and a silver-bordered joke card.
    Checked on 2026-12-17: every printing shown has its box."""
    effects = printing.get("frame_effects") or []
    if printing.get("frame") == "future":
        return True
    if printing.get("border_color") == "borderless" or "extendedart" in effects:
        return True
    if printing.get("set_type") == FUNNY_SET_TYPE:
        return (
            printing.get("frame") == "2015" and printing.get("border_color") == "black"
        )
    return (
        bool(printing.get("promo"))
        and not printing.get("full_art")
        and "showcase" not in effects
    )


# The timeshifted sets, which reprint in the old frame artwork first
# printed in a modern frame. Scryfall cut the artwork of most of these
# printings with the modern frame's rectangle: the cut has strips of the
# frame at the sides, leaves off the art's top, and doesn't match the
# app's art box for the old frame. Measured on 2026-11-12 by the shape of
# every one of them: 94 of 122 in tsr, 25 of 40 in h1r, 1 of 16 in h2r.
# No field tells which, so all of them give way to another printing of
# the artwork, which players have also seen in its own frame.
ART_CUT_FOR_MODERN_FRAME_SETS = {"tsr", "h1r", "h2r"}


def scan_is_off(printing: dict[str, Any]) -> bool:
    """The printing's scan is one choose_printing passes over while its
    artwork has another printing"""
    # An etched foil (e.g. Multiverse Legends' Thalia, Ragavan, Kaheera)
    # is scanned grey and grainy, its frame dark and metallic
    etched = "etched" in (printing.get("frame_effects") or [])
    art_cut_for_modern_frame = (
        printing.get("frame") == "1997"
        and printing.get("set") in ART_CUT_FOR_MODERN_FRAME_SETS
    )
    return etched or art_cut_for_modern_frame


def _illustration_id(printing: dict[str, Any]) -> str | None:
    # A double-faced card has an artwork per face; the front's is the
    # one the quiz shows
    if "illustration_id" in printing:
        value: str = printing["illustration_id"]
        return value
    faces = printing.get("card_faces") or []
    if faces and "illustration_id" in faces[0]:
        front: str = faces[0]["illustration_id"]
        return front
    return None


def _has_pictures(printing: dict[str, Any]) -> bool:
    if "image_uris" in printing:
        return True
    faces = printing.get("card_faces") or []
    return bool(faces) and all("image_uris" in face for face in faces)


def _in_set_order(printing: dict[str, Any]) -> tuple[str, int, int]:
    """By set code, then by collector number, then the plain number before
    a marked one: 133 before 133★. Within a set this puts the regular
    card first, as a set numbers its special versions after its regular
    cards: Priest of Titania's 286 in Modern Horizons 3 before its retro
    frame 428. Between sets it is the order Scryfall's search listed
    printings of the same day in, which chose the printings before its
    card data file did. The file comes in no useful order of its own.
    """
    number = printing.get("collector_number", "")
    digits = re.match(r"\d+", number)
    # A number without digits, if there ever is one, comes last
    value = int(digits.group()) if digits else 10**9
    return printing.get("set", ""), value, len(number)


def _released(printing: dict[str, Any]) -> str:
    # YYYY-MM-DD, so comparing the text compares the dates
    value: str = printing.get("released_at", "")
    return value
