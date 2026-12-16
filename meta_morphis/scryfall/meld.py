"""The back of a card that melds: half of the card it melds into.

Two cards meld into one (Bruna, the Fading Light and Gisela, the Broken
Blade into Brisela, Voice of Nightmares), printed in halves on their
backs. Scryfall has no picture of those backs, only the melded card's
whole picture, so the app shows a half of that one, turned as the back
prints it (see MeldBack).

Which half goes with which card was read off Card Kingdom's photos of
the backs on 2026-12-16 (Bruna and Gisela, Midnight Scavengers and Graf
Rats, The Mightstone and Weakstone and Urza, Lord Protector, and Fang,
Fearless l'Cie, from four sets): the card whose collector number the
melded card shares, with a "b", carries the bottom half (Bruna 15 and
Brisela 15b), and its partner the top half, with the name.
"""

import re
from dataclasses import dataclass
from typing import Any, Literal

# The printings of each melded card, by its name: only what meld_back
# reads of them, kept while Scryfall's file is read
MeldResults = dict[str, list[dict[str, Any]]]


@dataclass(frozen=True)
class MeldBack:
    """A card's back, as half of the melded card's picture. Every half
    is printed turned a quarter clockwise, so it reads with the card
    turned a quarter counterclockwise."""

    # The melded card's picture, of the printing in the card's own set,
    # and the same larger (None if Scryfall has none)
    picture: str
    large: str | None
    # Which half of it: "top" holds the name, "bottom" the text box
    half: Literal["top", "bottom"]


def keep_meld_result(printing: dict[str, Any], results: MeldResults) -> None:
    """Keeps a printing of a melded card, as Scryfall names it among the
    cards it relates, for meld_back. Any other printing is passed over."""
    if not is_meld_result_printing(printing):
        return
    uris = printing.get("image_uris") or {}
    if not (uris.get("grid") or uris.get("normal")):
        return
    results.setdefault(printing["name"], []).append(
        {
            key: printing.get(key)
            for key in ("set", "collector_number", "border_color", "image_uris")
        }
    )


def meld_back(printing: dict[str, Any], results: MeldResults) -> MeldBack | None:
    """The back of a printing of a card that melds, from the melded
    card's printings in `results`: the one of the same set and border.
    A set may hold more than one (Final Fantasy's Ragnarok, Divine
    Deliverance, four times): the card carrying the bottom half shares
    its collector number, and its partner, with the top half, is printed
    nearest it. None for any other card, the melded card itself too, or
    when its set has no printing of the melded card."""
    if printing.get("layout") != "meld" or is_meld_result_printing(printing):
        return None
    into = next(
        (
            part.get("name")
            for part in printing.get("all_parts") or []
            if part.get("component") == "meld_result"
        ),
        None,
    )
    same_set = [
        result
        for result in results.get(into or "", [])
        if result["set"] == printing.get("set")
        and result["border_color"] == printing.get("border_color")
    ]
    if not same_set:
        return None
    number = str(printing.get("collector_number", ""))
    # 15 and 15b, or a promo's 15s and 15bs
    shared = re.sub(r"^(\d+)", r"\1b", number)
    bottom = next((r for r in same_set if r["collector_number"] == shared), None)
    if bottom is not None:
        return _back(bottom, "bottom")
    nearest = min(
        same_set,
        key=lambda result: abs(
            _number_of(str(result["collector_number"])) - _number_of(number)
        ),
    )
    return _back(nearest, "top")


def is_meld_result_printing(printing: dict[str, Any]) -> bool:
    """A printing of a card melded from two others (Brisela, Voice of
    Nightmares): Scryfall names it the meld result among the cards it
    relates"""
    return printing.get("layout") == "meld" and any(
        part.get("component") == "meld_result"
        and part.get("name") == printing.get("name")
        for part in printing.get("all_parts") or []
    )


def _number_of(collector_number: str) -> int:
    """The number a collector number starts with: 99 for 99b"""
    digits = re.match(r"\d+", collector_number)
    return int(digits.group()) if digits else 0


def _back(result: dict[str, Any], half: Literal["top", "bottom"]) -> MeldBack:
    uris = result["image_uris"]
    # "grid" is the WebP version of "normal", as for every picture
    return MeldBack(uris.get("grid") or uris["normal"], uris.get("large"), half)
