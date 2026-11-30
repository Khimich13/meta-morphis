"""Writes the card data the web app reads: one <format>.json per format,
and every card in cards/ - see export_every_card. Each card in them is
an ExportCard, built in export_card.py.

Run with: uv run python -m meta_morphis.export
"""

import json
import logging
import os
import re
import sqlite3
import time
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, TypedDict

from meta_morphis import config
from meta_morphis.db.connection import get_connection
from meta_morphis.db.init_db import init_db
from meta_morphis.export_card import (
    NO_SYMBOLS,
    ExportCard,
    build_card,
    creature_types,
    image_urls,
)
from meta_morphis.meta.repo import get_decks_to, get_meta_timestamp
from meta_morphis.meta.service import get_meta_cards
from meta_morphis.models.card import Card
from meta_morphis.models.meta import MetaEntry
from meta_morphis.name_in_text import (
    NameInText,
    NotDownloaded,
    Picture,
    ReadText,
    fetch_game_words,
    never_read,
    saved_key,
)
from meta_morphis.scryfall.bulk import (
    bulk_file_age,
    read_cards,
    read_every_card,
    update_bulk_file,
)
from meta_morphis.set_symbols import SetSymbols, symbol_left, symbol_set
from meta_morphis.utils.text import card_count, normalize_name

log = logging.getLogger(__name__)


class FormatsFile(TypedDict):
    # The formats the app can offer: those whose "all" list has a file
    formats: list[str]
    # For each of those formats, the lists that have a file, e.g.
    # {"pauper": ["all", "creatures", "spells", "lands"]}
    lists: dict[str, list[str]]


class ExportFile(TypedDict):
    format: str
    # The day of the newest decks the list was counted from, e.g.
    # "2026-11-19", which the app shows; None if it isn't known
    decks_to: str | None
    cards: list[ExportCard]


class CardsFile(TypedDict):
    # One file of every card (see export_every_card): the cards whose
    # oracle id starts with the file's name, sorted by name
    cards: list[ExportCard]


def build_export(
    format_name: str,
    cards: list[Card],
    decks_to: str | None,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
) -> ExportFile:
    # The app tells cards apart by oracle id, so each may appear only once.
    # Two names on the list can still lead to one card, e.g. an old
    # spelling and the new one after Scryfall renamed it: the first is kept.
    kept: dict[str, tuple[Card, ExportCard]] = {}
    for card in cards:
        built = build_card(card, read_text, symbols)
        if built is None:
            log.warning(
                f"Leaving out '{card.name}' - no oracle id, picture or artist, "
                "or pictures of different printings"
            )
            continue
        oracle_id = built["oracle_id"]
        other = kept.get(oracle_id)
        if other:
            log.warning(
                f"Leaving out '{card.name}' - the same card as '{other[0].name}'"
            )
            continue
        kept[oracle_id] = (card, built)

    # Sorted so the file doesn't reshuffle between runs
    exported = sorted((built for _, built in kept.values()), key=lambda c: c["name"])
    return {"format": format_name, "decks_to": decks_to, "cards": exported}


def write_json(path: Path, data: object) -> None:
    """Writes the whole file under a temporary name first, then swaps it
    in for the old one. A run that stops halfway - killed, or the disk
    full - leaves the old file whole, never a cut-off one the app can't
    read. The temporary file is removed below when the write fails; one
    left by a killed run is removed by export_all at the start of the
    next.
    """
    temp = path.with_name(path.name + ".tmp")
    try:
        temp.write_text(
            json.dumps(data, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        temp.replace(path)
    finally:
        # Gone already after the swap; after a failed write, don't leave
        # the half-written file to be published
        temp.unlink(missing_ok=True)


def load_name_in_text(path: Path) -> dict[str, Any]:
    """The pictures read on earlier runs - see name_in_text.py"""
    if not path.exists():
        return {}
    results: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return results


def load_set_symbols(path: Path) -> dict[str, float | None]:
    """The sets' symbols measured on earlier runs - see set_symbols.py"""
    if not path.exists():
        return {}
    symbols: dict[str, float | None] = json.loads(path.read_text(encoding="utf-8"))
    return symbols


# How many of a set's cards are tried, the shortest type lines first,
# before it is taken as one that can't be measured
MEASURE_TRIES = 3


def measure_new_symbols(
    cards: Iterable[Card], symbols: SetSymbols
) -> dict[str, float | None]:
    """`symbols` with the sets added that it lacks, of the creatures that
    can be asked their types (see creature_types): each measured on the
    picture of its card with the shortest type line, whose text is far
    from the symbol, or of the next when that one can't be, up to
    MEASURE_TRIES; None for a set none of those could be measured on. A
    set whose picture couldn't be downloaded is left out, to be tried
    again on the next run."""
    by_set: dict[str, list[Card]] = {}
    for card in cards:
        if creature_types(card) is not None and image_urls(card):
            code = symbol_set(card)
            if code not in symbols:
                by_set.setdefault(code, []).append(card)
    measured = dict(symbols)
    for code, candidates in sorted(by_set.items()):
        candidates.sort(
            key=lambda card: (len(card.gameplay_faces()[0].type_line), card.name)
        )
        left: float | None = None
        downloaded = True
        for card in candidates[:MEASURE_TRIES]:
            try:
                left = symbol_left(Picture(image_urls(card)[0]).content())
            except (NotDownloaded, OSError):
                downloaded = False
                break
            if left is not None:
                break
        if left is not None or downloaded:
            measured[code] = left
        if left is None and downloaded:
            log.warning(
                f"Could not measure the set symbol of '{code}': its creatures "
                "aren't asked their types"
            )
    new = len(measured) - len(symbols)
    if new:
        log.info(f"Measured the set symbols of {new} new sets")
    return measured


def write_export(data: ExportFile, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{data['format']}.json"
    write_json(path, data)
    return path


def is_basic_land(card: Card) -> bool:
    """Plains, Snow-Covered Island, Wastes and so on: "Basic" is a word of
    their type line before the dash, e.g. "Basic Snow Land — Island".
    Asking which card a basic land's artwork belongs to teaches nothing.
    """
    return "Basic" in card.type_line.split("—")[0].split()


def card_kind(card: Card) -> str:
    """The list a card is on besides "all": "lands", "creatures" or
    "spells", by its front's types. A land is a land even if it is also
    a creature (Dryad Arbor) and a creature even with a spell on its
    other side (Bonecrusher Giant), and everything else is a spell. This
    sorts every card on MTGGoldfish's lists of November 2026 as they did.
    """
    front = card.faces[0].type_line if card.faces else card.type_line
    types = front.split("—")[0].split()
    if "Land" in types:
        return "lands"
    if "Creature" in types:
        return "creatures"
    return "spells"


def pick_cards(meta: list[MetaEntry], cards: dict[str, Card], kind: str) -> list[Card]:
    """The LIST_SIZE most played cards of this kind, most played first:
    "all" is creatures and spells. `meta` is the format's count of its
    decks, and `cards` the cards read_cards found for its names. Left
    out, so the next card takes the place: a name with no card (logged
    by read_cards), basic lands, and a second name of a card already
    picked, such as its name on Magic Online.
    """
    picked: list[Card] = []
    seen: set[str] = set()
    for entry in meta:
        card = cards.get(normalize_name(entry.name))
        if card is None or is_basic_land(card):
            continue
        on_list = (
            card_kind(card) != "lands" if kind == "all" else card_kind(card) == kind
        )
        if not on_list or card.id in seen:
            continue
        seen.add(card.id)
        picked.append(card)
        if len(picked) == config.LIST_SIZE:
            break
    return picked


def export_format(
    conn: sqlite3.Connection,
    format_name: str,
    kind: str,
    meta: list[MetaEntry],
    cards: dict[str, Card],
    out_dir: Path,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
) -> Path:
    """Exports one list of one format, e.g. "pauper" and "lands", to a
    file named after the list - see list_name in config.py. `meta` is the
    format's count of its decks, and `cards` the cards from read_cards,
    each in the printing it is shown with - see pick_cards."""
    name = config.list_name(format_name, kind)
    _check_count_age(conn, format_name)
    on_list = pick_cards(meta, cards, kind)
    data = build_export(
        name, on_list, get_decks_to(conn, format_name), read_text, symbols
    )
    if len(data["cards"]) < config.EXPORT_MIN_CARDS:
        raise RuntimeError(
            f"Only {len(data['cards'])} usable cards for {name}, "
            f"expected at least {config.EXPORT_MIN_CARDS} - not writing the file"
        )
    previous = _names_in_file(out_dir / f"{name}.json")
    path = write_export(data, out_dir)
    log.info(f"Wrote {path}: {card_count(len(data['cards']))}")
    if previous is not None:
        _log_list_changes(name, previous, [card["name"] for card in data["cards"]])
    return path


def _names_in_file(path: Path) -> list[str] | None:
    """The card names in a list's file from an earlier run, or None if
    there is none, or it can't be read"""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return [str(card["name"]) for card in data["cards"]]
    except (OSError, ValueError, KeyError, TypeError):
        return None


def list_changes(before: list[str], after: list[str]) -> tuple[list[str], list[str]]:
    """The card names that entered and that left the list, each in list
    order. Names are compared by normalize_name, so a change of spelling
    or accents alone isn't counted as a different card.
    """
    before_keys = {normalize_name(name) for name in before}
    after_keys = {normalize_name(name) for name in after}
    entered = [name for name in after if normalize_name(name) not in before_keys]
    left = [name for name in before if normalize_name(name) not in after_keys]
    return entered, left


def _log_list_changes(name: str, before: list[str], after: list[str]) -> None:
    entered, left = list_changes(before, after)
    if not entered and not left:
        log.info(f"The {name} list did not change")
        return
    if entered:
        log.info(
            f"{card_count(len(entered))} entered the {name} list: {', '.join(entered)}"
        )
    if left:
        log.info(f"{card_count(len(left))} left the {name} list: {', '.join(left)}")


# The first two characters of an oracle id, which name its card's file.
# Scryfall's oracle ids are UUIDs; anything else is left out rather than
# made into a file name.
FILE_KEY = re.compile(r"[0-9a-f]{2}")


def build_every_card(
    cards: Iterable[Card],
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
) -> dict[str, list[ExportCard]]:
    """Every card the app can ask about, by the file it goes in - see
    FILE_KEY - each file's cards sorted by name. Left out, as on the
    format lists: basic lands, and cards build_card leaves out. Also a
    name shared by more than one card, which the app couldn't tell apart
    when it is entered."""
    by_name: dict[str, list[ExportCard]] = {}
    unusable: list[str] = []
    for card in cards:
        if is_basic_land(card):
            continue
        built = build_card(card, read_text, symbols)
        if built is None or not FILE_KEY.match(built["oracle_id"]):
            unusable.append(card.name)
            continue
        by_name.setdefault(normalize_name(built["name"]), []).append(built)
    if unusable:
        log.warning(
            f"Leaving out {card_count(len(unusable))} with no oracle id, picture "
            f"or artist, or pictures of different printings: {', '.join(sorted(unusable))}"
        )

    files: dict[str, list[ExportCard]] = {}
    for same_name in by_name.values():
        if len(same_name) > 1:
            log.warning(
                f"Leaving out '{same_name[0]['name']}' - "
                f"{len(same_name)} cards have that name"
            )
            continue
        [built] = same_name
        files.setdefault(built["oracle_id"][:2], []).append(built)
    for file_cards in files.values():
        file_cards.sort(key=lambda c: c["name"])
    return dict(sorted(files.items()))


def export_every_card(
    cards: Iterable[Card],
    out_dir: Path,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
) -> Path:
    """Writes every card to EVERY_CARD_DIR in `out_dir`, for the player's
    own lists: index.json with the names in each file, e.g. {"00":
    ["Abrade", ...], "01": [...]}, and the cards themselves in 00.json to
    ff.json (CardsFile). The app looks a name up in the index and loads
    only that card's file.

    Each file is swapped in whole, the index last, so a run that stops
    halfway leaves every file readable, and the old index names only
    cards that are still in their file: a card's file never changes, as
    its oracle id doesn't. Files of an earlier run that this one has no
    cards for are removed. Fails with fewer than EXPORT_MIN_EVERY_CARD,
    writing nothing. Returns the index's path.
    """
    files = build_every_card(cards, read_text, symbols)
    count = sum(len(file_cards) for file_cards in files.values())
    if count < config.EXPORT_MIN_EVERY_CARD:
        raise RuntimeError(
            f"Only {card_count(count)} usable in Scryfall's data, expected at "
            f"least {config.EXPORT_MIN_EVERY_CARD} - not writing every card's files"
        )
    cards_dir = out_dir / config.EVERY_CARD_DIR
    cards_dir.mkdir(parents=True, exist_ok=True)
    for key, file_cards in files.items():
        data: CardsFile = {"cards": file_cards}
        write_json(cards_dir / f"{key}.json", data)
    index = cards_dir / "index.json"
    write_json(
        index,
        {
            key: [card["name"] for card in file_cards]
            for key, file_cards in files.items()
        },
    )
    for old in cards_dir.glob("*.json"):
        if old != index and old.stem not in files:
            old.unlink()
    log.info(f"Wrote {cards_dir}: {card_count(count)} in {len(files)} files")
    return index


def _check_count_age(conn: sqlite3.Connection, format_name: str) -> None:
    """Fails if the format's decks were last counted longer ago than
    EXPORT_STALE_AFTER - see config.py"""
    counted = get_meta_timestamp(conn, format_name)
    if counted is None:
        raise RuntimeError(f"The {format_name} decks were never counted")
    age = int(time.time()) - counted
    if age > config.EXPORT_STALE_AFTER:
        raise RuntimeError(
            f"The {format_name} decks were last counted "
            f"{age // config.DAY} days ago - not publishing their lists. "
            "The warnings above say why counting failed."
        )


def export_all(
    conn: sqlite3.Connection,
    formats: list[str],
    kinds: list[str],
    out_dir: Path,
    bulk_path: Path,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
) -> list[str]:
    """Exports each list of each format on its own: one that fails keeps
    the file it had, and the others are still written. Then writes
    formats.json. Returns the lists that failed.

    Every format's decks are counted first, so Scryfall's card data
    (`bulk_path`) is read only once, for the names in all of them; an
    EDHREC_FORMATS format reads it once more before, for its ranks. Each
    format's lists are then picked from its count - see pick_cards.
    """
    # A run killed while write_json was writing - out of memory, or over
    # the time limit - leaves its half-written .tmp file, and the daily
    # run publishes this directory as it is. So clear those out first.
    for stray in out_dir.rglob("*.tmp"):
        log.warning(f"Removing {stray} left by an interrupted run")
        stray.unlink()

    all_lists = [(format_name, kind) for format_name in formats for kind in kinds]
    failed: set[tuple[str, str]] = set()
    counts: dict[str, list[MetaEntry]] = {}
    for format_name in formats:
        try:
            counts[format_name] = get_meta_cards(conn, format_name, bulk_path)
        except Exception:
            # With the full error, so the log says why
            log.exception(
                f"Could not count the {format_name} decks - keeping the previous "
                f"files of the {format_name} lists, if any"
            )
            failed.update((format_name, kind) for kind in kinds)

    try:
        names = {entry.name for meta in counts.values() for entry in meta}
        cards = read_cards(bulk_path, names)
    except Exception:
        log.exception(
            "Could not read Scryfall's card data - keeping every list's previous file"
        )
        failed.update(all_lists)
        counts = {}

    for format_name, meta in counts.items():
        for kind in kinds:
            try:
                export_format(
                    conn, format_name, kind, meta, cards, out_dir, read_text, symbols
                )
            except Exception:
                name = config.list_name(format_name, kind)
                log.exception(
                    f"Could not export {name} - keeping its previous file, if any"
                )
                failed.add((format_name, kind))

    write_formats(out_dir, formats, kinds)
    # In the order of the lists, not of the steps they failed at
    return [config.list_name(*key) for key in all_lists if key in failed]


def write_formats(out_dir: Path, formats: list[str], kinds: list[str]) -> Path:
    """Lists what has a card file, new or kept from before - a list that
    has never been exported isn't offered, and a format only once its
    "all" list has a file.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    lists = {
        format_name: [
            kind
            for kind in kinds
            if (out_dir / f"{config.list_name(format_name, kind)}.json").exists()
        ]
        for format_name in formats
    }
    available = [name for name in formats if "all" in lists[name]]
    data: FormatsFile = {
        "formats": available,
        "lists": {name: lists[name] for name in available},
    }
    path = out_dir / "formats.json"
    write_json(path, data)
    return path


def sides_to_read(cards: Iterable[Card]) -> dict[str, Card]:
    """Every side the export may read for its name in the text box, as
    the export builds each card, by saved_key: a double-faced card's
    sides and an adventure's spell each count by themselves"""
    sides: dict[str, Card] = {}

    def record(card: Card) -> None:
        sides.setdefault(saved_key(card), card)

    for card in cards:
        if not is_basic_land(card):
            build_card(card, record)
    return sides


def read_new_pictures(
    cards: Iterable[Card], read_text: NameInText, time_limit: float
) -> int:
    """Reads the pictures of the sides not read yet by this READER_VERSION,
    for every card and not only those on the lists: mostly a new set's
    cards, which read_every_picture.py hasn't met. One Tesseract a core,
    starting none after `time_limit` seconds, so a run with thousands to
    read - after READER_VERSION was raised without reading every card
    again - still ends in time. The results aren't committed, so the next
    run reads the same sides again, but from Tesseract's words saved in
    WORDS_DIR, which the daily run keeps. Returns how many sides are
    still not read."""
    sides = sides_to_read(cards)
    to_read = [card for _, card in sorted(sides.items()) if not read_text.is_read(card)]
    if not to_read or read_text.why_not_read:
        return len(to_read)
    log.info(f"Reading the pictures of {len(to_read)} sides not read yet")
    # Tesseract runs on several threads by itself: with many at a time
    # they crowd each other out (see read_every_picture.py)
    os.environ["OMP_THREAD_LIMIT"] = "1"
    deadline = time.monotonic() + time_limit

    def read(card: Card) -> None:
        if time.monotonic() < deadline:
            read_text(card)

    with ThreadPoolExecutor(os.cpu_count() or 4) as pool:
        list(pool.map(read, to_read))
    left = sum(not read_text.is_read(card) for card in to_read)
    log.info(f"Read {len(to_read) - left} of them, {left} left")
    return left


def report_left_out(summary: list[str]) -> None:
    """Logs the cards whose name in the text box couldn't be covered
    (NameInText.summary), and on GitHub Actions also puts them on the
    run's page, as its job summary"""
    for line in summary:
        log.info(line)
    step_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary and step_summary:
        with open(step_summary, "a", encoding="utf-8") as file:
            file.write("\n".join(["### Cards asked only by their artwork", *summary]))
            file.write("\n")


def main() -> int:
    """Exit code 1 if any format failed. The files that could be written
    are still there, so the daily run can publish them and then report
    the failure.
    """
    # Show this package's progress and warnings, one plain line each
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    read_text = NameInText(
        load_name_in_text(config.NAME_IN_TEXT_PATH),
        fetch_game_words(),
        config.WORDS_DIR,
    )
    known_symbols = load_set_symbols(config.SET_SYMBOLS_PATH)
    symbols = known_symbols
    not_read = 0
    try:
        update_bulk_file(config.BULK_PATH)
        # Before the lists, a new set's symbol, for the question about a
        # creature's types. Every card is read again below rather than
        # kept, which would hold it in memory while the lists are built.
        try:
            symbols = measure_new_symbols(
                read_every_card(config.BULK_PATH).values(), known_symbols
            )
        except Exception:
            log.exception(
                "Could not measure new sets' symbols - their creatures aren't "
                "asked their types"
            )
        with get_connection() as conn:
            init_db(conn)
            failed = export_all(
                conn,
                config.FORMATS,
                config.LIST_KINDS,
                config.EXPORT_DIR,
                config.BULK_PATH,
                read_text,
                symbols,
            )
        # After the lists, so their cards' pictures were read and saved.
        # Every card's picture is read by hand, by read_every_picture.py,
        # which takes hours; here only those it hasn't read, for a while.
        try:
            cards = list(read_every_card(config.BULK_PATH).values())
            not_read = read_new_pictures(
                cards, read_text, config.NEW_PICTURES_TIME_LIMIT
            )
            export_every_card(cards, config.EXPORT_DIR, read_text.saved, symbols)
        except Exception:
            log.exception("Could not export every card - keeping the previous files")
            failed.append("every card")
    finally:
        # Even after a failure: the pictures read so far took their time
        if read_text.changed:
            write_json(
                config.NAME_IN_TEXT_PATH, dict(sorted(read_text.results.items()))
            )
        if symbols != known_symbols:
            write_json(config.SET_SYMBOLS_PATH, dict(sorted(symbols.items())))
        summary = read_text.summary()
        if not_read:
            sides = "side" if not_read == 1 else "sides"
            summary.append(
                f"Picture not read yet on {not_read} {sides} of cards on no "
                "list, asked only by the artwork: run read_every_picture.py "
                "and commit name_in_text.json"
            )
        report_left_out(summary)

    old_data = _bulk_file_is_old(config.BULK_PATH)
    if failed:
        log.error(f"Failed to export: {', '.join(failed)}")
    return 1 if failed or old_data else 0


def _bulk_file_is_old(path: Path) -> bool:
    """Logs an error if Scryfall's card data is older than
    SCRYFALL_STALE_AFTER - see config.py. A missing file has already
    failed every list."""
    if not path.exists():
        return False
    age = bulk_file_age(path)
    if age <= config.SCRYFALL_STALE_AFTER:
        return False
    log.error(
        f"Scryfall's card data is {int(age // config.DAY)} days old - downloading "
        "it has failed since. The warnings above say why."
    )
    return True


if __name__ == "__main__":
    raise SystemExit(main())
