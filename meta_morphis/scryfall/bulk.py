"""Scryfall's card data, from its file of every printing: "Default cards"
(https://scryfall.com/docs/api/bulk-data). Scryfall makes a new one each
day; it is downloaded only when Scryfall has made a newer one than the
copy kept from the last run, and read once per run. Scryfall asks for
its bulk files, not its API, when looking up many cards.

The file is gzipped JSON Lines: one printing per line, about 120,000 of
them, 81 MB as downloaded and 657 MB unpacked. It is read a line at a
time, so it is never all in memory at once.
"""

import gzip
import json
import logging
import os
import time
import zlib
from collections.abc import Iterable, Iterator
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import Any

import requests

from meta_morphis import config
from meta_morphis.models.card import Card, PrintedIn, oracle_id_of
from meta_morphis.models.meta import MetaEntry
from meta_morphis.utils.http import RequestUnavailable
from meta_morphis.utils.text import card_count, normalize_name

from .artwork import choose_printing, for_choosing
from .client import fetch_bulk_info
from .meld import MeldResults, keep_meld_result, meld_back

log = logging.getLogger(__name__)

# Things in the file that aren't cards a deck can hold
NOT_CARDS = {"token", "double_faced_token", "art_series", "emblem"}
# Unfinity's sticker sheets, laid out as cards and named like them
# ("Ancestral Hot Dog Minotaur"): decks list them for the stickers their
# cards take, 10 of cEDH's 1,000 most played on 2026-12-15
STICKER_SHEET = "Stickers"

# What a format's entry in Scryfall's `legalities` says of a card that
# belongs to the game: allowed, or named to be kept out (the ante cards,
# Conspiracy's cards). A card no format names at all is one no deck can
# hold: most cards of the joke sets, a playtest card outside them
# (Mystery Booster 2's, about 120), a souvenir front card, a plane, a
# scheme, a Vanguard. Scryfall marks a new set's cards legal on its
# release day, so a card previewed before then waits until that day.
IN_A_FORMAT = {"legal", "restricted", "banned"}

# The kinds of set (Scryfall's set_type) whose printings say nothing of
# which sets a card is in, so the filter that picks cards by set leaves
# them out: promos (prerelease, store, judge promos...), tokens,
# memorabilia (gold-bordered World Championship decks, oversized cards),
# minigames and Vanguard. A new kind is reported by known_values.py.
SET_TYPES_LEFT_OUT = {"promo", "token", "memorabilia", "minigame", "vanguard"}
# The regular sets, which the filter by set offers before the others
# (Commander decks, Masters reprints, Secret Lair...): the expansions,
# and the core sets, Foundations and Magic 2010 to Core Set 2021
MAIN_SET_TYPES = {"expansion", "core"}
# Each rarity as the search file writes it, a letter, in this order (see
# PrintedIn.rarities). The filter by rarity offers the first four:
# "special" is the timeshifted cards of Time Spiral and the Masterpieces,
# which Scryfall's r:rare doesn't find either. A new rarity is reported
# by known_values.py.
RARITY_LETTERS = {
    "common": "c",
    "uncommon": "u",
    "rare": "r",
    "mythic": "m",
    "special": "s",
}

# How a name on a list matched a card: its full name ("Fire // Ice"),
# its front face (a decklist may name a double-faced card by its front),
# another face (the spell of an adventure card), or the name it has on
# Magic Online (see _mtgo_names). The first kind that matched any card
# decides, so a card's own name always wins over another's MTGO name.
FULL_NAME, FRONT_FACE, OTHER_FACE, MTGO_NAME = range(4)


def update_bulk_file(path: Path) -> None:
    """Downloads Scryfall's newest card data to `path` if it is newer than
    the copy there. The file's modification time is set to when Scryfall
    made it, which says how old the copy is. When Scryfall can't be
    reached, or the download fails, the copy there is kept.
    """
    try:
        info = fetch_bulk_info()
    except RequestUnavailable as e:
        log.warning(
            f"Could not ask Scryfall for its card data ({e}) - using the last copy"
        )
        return
    if info is None:
        log.warning("Scryfall has no card data file to offer - using the last copy")
        return
    try:
        url = str(info["jsonl_download_uri"])
        size = int(info["compressed_size"])
        made = datetime.fromisoformat(info["updated_at"]).timestamp()
    except (KeyError, TypeError, ValueError) as e:
        log.warning(
            f"Scryfall's answer about its card data was unusable ({e}) - using the last copy"
        )
        return

    if path.exists() and path.stat().st_mtime >= made:
        log.info("Scryfall's card data is up to date")
        return

    log.info(f"Downloading Scryfall's card data ({size / 1e6:.0f} MB)...")
    try:
        _download(url, size, path, made)
    except (requests.RequestException, OSError, EOFError, zlib.error, ValueError) as e:
        log.warning(
            f"Could not download Scryfall's card data ({e}) - using the last copy"
        )
        return
    log.info("Downloaded Scryfall's card data")


def _download(url: str, size: int, path: Path, made: float) -> None:
    """Downloads under a temporary name and checks the whole file unpacks
    before swapping it in, so a download cut short never replaces a good
    copy - the same as write_json in utils/files.py."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    try:
        with requests.get(
            url, headers=config.SCRYFALL_FILE_HEADERS, stream=True, timeout=60
        ) as response:
            response.raise_for_status()
            with temp.open("wb") as file:
                for chunk in response.iter_content(chunk_size=1 << 20):
                    file.write(chunk)
        if temp.stat().st_size != size:
            raise ValueError(f"got {temp.stat().st_size} bytes, Scryfall said {size}")
        # A damaged file fails here, with EOFError or a gzip error
        with gzip.open(temp, "rb") as unpacked:
            while unpacked.read(1 << 24):
                pass
        os.utime(temp, (made, made))
        temp.replace(path)
    finally:
        # Gone already after the swap
        temp.unlink(missing_ok=True)


def bulk_file_age(path: Path) -> float:
    """How long ago Scryfall made the copy at `path`, in seconds"""
    return time.time() - path.stat().st_mtime


def read_cards(path: Path, names: Iterable[str]) -> dict[str, Card]:
    """The card each name stands for, in the printing the app shows - see
    artwork.py - keyed by normalize_name of the name, each with the day it
    was first printed. A name with no card, or no printing to show, is
    left out and logged; so is one with more than one card, unless only
    one of them is in a format (IN_A_FORMAT): a playtest or souvenir card
    may share a real card's name, as Pick Your Poison's and Savage
    Lands' do.
    """
    wanted = {normalize_name(name): name for name in names}
    # For each name, the cards it matched, by how - see FULL_NAME
    matches: dict[str, list[set[str]]] = {}
    printings: dict[str, list[dict[str, Any]]] = {}
    # The cards matched that some format names
    in_formats: set[str] = set()
    # Every printing of a melded card, for its parts' backs: the melded
    # card is seldom on a list itself
    meld_results: MeldResults = {}
    unreadable = 0

    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            printing = _parse(line)
            if printing is None:
                unreadable += 1
                continue
            keep_meld_result(printing, meld_results)
            oracle_id = oracle_id_of(printing)
            if not oracle_id:
                continue
            found_by = (
                _names(printing)
                if _is_game_card(printing)
                else ((MTGO_NAME, name) for name in _mtgo_names(printing))
            )
            matched = False
            for how, name in found_by:
                key = normalize_name(name)
                if key in wanted:
                    matches.setdefault(key, [set() for _ in range(4)])[how].add(
                        oracle_id
                    )
                    matched = True
            if matched:
                _keep_printing(printing, oracle_id, printings)
                if _in_a_format(printing):
                    in_formats.add(oracle_id)

    if unreadable:
        log.warning(f"Skipped {unreadable} unreadable line(s) of Scryfall's card data")

    # The card each name stands for
    found_ids: dict[str, str] = {}
    for key, name in wanted.items():
        found = next((ids for ids in matches.get(key, []) if ids), set())
        # Only a tie is settled so: a card no format names yet, on the
        # lists before Scryfall marks it legal, is still found
        if len(found & in_formats) == 1:
            found = found & in_formats
        if not found:
            log.warning(
                f"Leaving out '{name}' - no card of that name in Scryfall's data"
            )
            continue
        if len(found) > 1:
            log.warning(f"Leaving out '{name}' - {len(found)} cards have that name")
            continue
        [found_ids[key]] = found

    # A card found only by its MTGO name has none of its paper printings
    # kept: their names didn't match. The file is in no particular order,
    # so they are read in a second pass, which takes as long as the first.
    unkept = set(found_ids.values()) - printings.keys()
    if unkept:
        _read_printings_of(path, unkept, printings)

    cards: dict[str, Card] = {}
    # One Card for each card, however many names lead to it
    shown: dict[str, Card] = {}
    for key, oracle_id in found_ids.items():
        name = wanted[key]
        if oracle_id not in shown:
            chosen = choose_printing(printings.get(oracle_id, []))
            if chosen is None:
                log.warning(f"Leaving out '{name}' - no printing to show")
                continue
            card = Card.from_raw(chosen)
            # Every printing of it was kept: the same day read_every_card finds
            card.first_printed = _first_printed(printings[oracle_id])
            card.printed_in = _printed_in(printings[oracle_id])
            card.meld_back = meld_back(chosen, meld_results)
            shown[oracle_id] = card
        cards[key] = shown[oracle_id]
    return cards


def read_every_card(path: Path) -> dict[str, Card]:
    """Every card in Scryfall's data, in the printing the app shows - see
    artwork.py - keyed by oracle id, each with the day it was first
    printed. Left out: a card no format names (IN_A_FORMAT), and one with
    no printing to show.

    The file is read twice. Holding all 120,000 printings whole until
    each card's is chosen takes 2.3 GB, so the first reading keeps only
    the fields choose_printing reads, and the second builds a Card from
    each chosen printing alone: 650 MB at most, and 17 s (measured
    2026-11-17).
    """
    printings: dict[str, list[dict[str, Any]]] = {}
    # The cards some format names
    in_formats: set[str] = set()
    # Every printing of a melded card, for its parts' backs
    meld_results: MeldResults = {}
    unreadable = 0
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            printing = _parse(line)
            if printing is None:
                unreadable += 1
                continue
            keep_meld_result(printing, meld_results)
            oracle_id = oracle_id_of(printing)
            if not oracle_id or not _is_game_card(printing):
                continue
            # As in read_cards, a printing a Card can't be built from is
            # never chosen
            if not _to_card(printing):
                continue
            printings.setdefault(oracle_id, []).append(for_choosing(printing))
            if _in_a_format(printing):
                in_formats.add(oracle_id)

    if unreadable:
        log.warning(f"Skipped {unreadable} unreadable line(s) of Scryfall's card data")

    # The id of each card's chosen printing, and the card it stands for
    chosen: dict[str, str] = {}
    first_printed: dict[str, str | None] = {}
    printed_in: dict[str, list[PrintedIn]] = {}
    no_printing = 0
    for oracle_id, its_printings in printings.items():
        if oracle_id not in in_formats:
            continue
        printing = choose_printing(its_printings)
        if printing is None:
            no_printing += 1
            continue
        chosen[printing["id"]] = oracle_id
        first_printed[oracle_id] = _first_printed(its_printings)
        printed_in[oracle_id] = _printed_in(its_printings)
    in_no_format = len(printings.keys() - in_formats)
    log.info(
        f"Found {card_count(len(chosen))} in Scryfall's data, leaving out "
        f"{in_no_format} in no format and {no_printing} with no printing to show"
    )
    del printings

    cards: dict[str, Card] = {}
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            printing = _parse(line)
            if printing is None or printing.get("id") not in chosen:
                continue
            card = _to_card(printing)
            if card:
                oracle_id = chosen[printing["id"]]
                card.first_printed = first_printed[oracle_id]
                card.printed_in = printed_in[oracle_id]
                card.meld_back = meld_back(printing, meld_results)
                cards[oracle_id] = card
    return cards


def read_every_printing(path: Path) -> Iterator[dict[str, Any]]:
    """Each printing in Scryfall's data as it is, one at a time, for
    known_values.py. An unreadable line is passed over: the readings
    above log how many there are."""
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            printing = _parse(line)
            if printing is not None:
                yield printing


def _first_printed(printings: Iterable[dict[str, Any]]) -> str | None:
    """The earliest day of a card's printings, promos and all, or None if
    none has a day. A day is written YYYY-MM-DD, so the least as text is
    the earliest."""
    days = (printing.get("released_at") for printing in printings)
    return min((day for day in days if isinstance(day, str) and day), default=None)


def _printed_in(printings: Iterable[dict[str, Any]]) -> list[PrintedIn]:
    """The sets of a card's printings, sorted by code, but those of
    SET_TYPES_LEFT_OUT: each with the day of the card's earliest printing
    in it and the rarities of all its printings there. A printing without
    a set's code, name or day is passed over; one of a rarity not in
    RARITY_LETTERS still counts for its set."""
    found: dict[str, PrintedIn] = {}
    # The rarity of each printing in a set, as Scryfall names it
    rarities: dict[str, set[Any]] = {}
    for printing in printings:
        if printing.get("set_type") in SET_TYPES_LEFT_OUT:
            continue
        code = printing.get("set")
        name = printing.get("set_name")
        day = printing.get("released_at")
        if not (
            isinstance(code, str)
            and code
            and isinstance(name, str)
            and name
            and isinstance(day, str)
            and day
        ):
            continue
        rarities.setdefault(code, set()).add(printing.get("rarity"))
        before = found.get(code)
        if before is None or day < before.released_at:
            main = printing.get("set_type") in MAIN_SET_TYPES
            found[code] = PrintedIn(code, name, day, main, rarities="")
    return [
        replace(
            found[code],
            rarities="".join(
                letter
                for rarity, letter in RARITY_LETTERS.items()
                if rarity in rarities[code]
            ),
        )
        for code in sorted(found)
    ]


def read_edhrec_ranks(path: Path, format_name: str, limit: int) -> list[MetaEntry]:
    """The `limit` cards legal in the format that EDHREC ranks highest,
    best first, by each card's `edhrec_rank` in Scryfall's data, "this
    card's overall rank/popularity on EDHREC". Every printing of a card
    has the same rank, and `rank` is EDHREC's own; there is no deck
    share or copies. Scryfall's legalities are keyed by the same format
    names as FORMATS, and a card no longer legal, such as one just
    banned, is left out.
    """
    # Each card's rank and name, by oracle id
    ranked: dict[str, tuple[int, str]] = {}
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            printing = _parse(line)
            if printing is None:
                continue
            oracle_id = oracle_id_of(printing)
            if not oracle_id or oracle_id in ranked:
                continue
            rank = printing.get("edhrec_rank")
            legalities = printing.get("legalities")
            if not isinstance(rank, int) or not isinstance(legalities, dict):
                continue
            name = _own_name(printing)
            if legalities.get(format_name) == "legal" and name:
                ranked[oracle_id] = (rank, name)
    best = sorted(ranked.values())[:limit]
    log.info(
        f"Took the {card_count(len(best))} legal in {format_name} that EDHREC "
        f"ranks highest, of {len(ranked)} ranked"
    )
    return [MetaEntry(name=name, rank=rank) for rank, name in best]


def _own_name(printing: dict[str, Any]) -> str | None:
    """The card's name, as read_cards finds it. A reversible printing,
    the same card on both sides, is named "Birds of Paradise // Birds of
    Paradise", which would find only that printing: its card's name is
    its front's."""
    name = printing.get("name")
    faces = printing.get("card_faces")
    if printing.get("layout") == "reversible_card" and isinstance(faces, list):
        front = faces[0] if faces else None
        name = front.get("name") if isinstance(front, dict) else None
    return name if isinstance(name, str) else None


def _parse(line: str) -> dict[str, Any] | None:
    try:
        printing = json.loads(line)
    except json.JSONDecodeError:
        return None
    return printing if isinstance(printing, dict) else None


def _is_game_card(printing: dict[str, Any]) -> bool:
    # Alchemy's rebalanced cards ("A-...") and other Arena-only cards
    # have no paper printing
    games = printing.get("games")
    return (
        printing.get("layout") not in NOT_CARDS
        and printing.get("type_line") != STICKER_SHEET
        and isinstance(games, list)
        and "paper" in games
    )


def _in_a_format(printing: dict[str, Any]) -> bool:
    """Whether some format names the card (IN_A_FORMAT). Legalities are
    the card's, the same on each of its printings."""
    legalities = printing.get("legalities")
    return isinstance(legalities, dict) and any(
        status in IN_A_FORMAT for status in legalities.values()
    )


def _names(printing: dict[str, Any]) -> Iterator[tuple[int, str]]:
    """The printing's names a list may use, each with how it matches"""
    name = printing.get("name")
    if isinstance(name, str):
        yield FULL_NAME, name
    faces = printing.get("card_faces")
    if not isinstance(faces, list):
        return
    for index, face in enumerate(faces):
        face_name = face.get("name") if isinstance(face, dict) else None
        if isinstance(face_name, str):
            yield (FRONT_FACE if index == 0 else OTHER_FACE), face_name


def _mtgo_names(printing: dict[str, Any]) -> Iterator[str]:
    """The names an English printing sold only on Magic Online has there,
    when they differ from the card's own: MTGO sells Universes Beyond
    cards under names of their own ("Through the Omenpaths"), so its
    decklists call Peter Parker "Surris, Spidersilk Innovator". Scryfall
    keeps that name as `printed_name`, of the card or of each face.
    """
    games = printing.get("games")
    if (
        printing.get("lang") != "en"
        or not isinstance(games, list)
        or "mtgo" not in games
        or "paper" in games
    ):
        return
    faces = printing.get("card_faces")
    parts = [printing, *(faces if isinstance(faces, list) else [])]
    for part in parts:
        if not isinstance(part, dict):
            continue
        printed = part.get("printed_name")
        if isinstance(printed, str) and printed != part.get("name"):
            yield printed


def _keep_printing(
    printing: dict[str, Any],
    oracle_id: str,
    printings: dict[str, list[dict[str, Any]]],
) -> None:
    """Keeps a printing the app may show its card in: one of a game card
    (_is_game_card) that a Card can be built from. One with a field
    missing, or of the wrong shape, is left out, so it is never chosen.
    """
    if _is_game_card(printing) and _to_card(printing):
        printings.setdefault(oracle_id, []).append(printing)


def _read_printings_of(
    path: Path, oracle_ids: set[str], printings: dict[str, list[dict[str, Any]]]
) -> None:
    """Keeps every printing of these cards, as read_cards keeps those of
    the cards it found by their own names"""
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            printing = _parse(line)
            if printing is None:
                continue
            oracle_id = oracle_id_of(printing)
            if oracle_id and oracle_id in oracle_ids:
                _keep_printing(printing, oracle_id, printings)


def _to_card(raw: dict[str, Any]) -> Card | None:
    # A missing field is a KeyError; a field of the wrong shape - `null`,
    # a list, card_faces: null - is a TypeError or AttributeError
    try:
        return Card.from_raw(raw)
    except (KeyError, TypeError, AttributeError):
        return None
