"""Writes the card data the web app reads: one <format>.json per format,
every card in cards/ - see export_every_card - and a short row for each
of those in search.json - see export_search.py. Each card in the first
two is an ExportCard, built in export_card.py.

Run with: uv run python -m meta_morphis.export
"""

import json
import logging
import os
import re
import time
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, TypedDict

from meta_morphis import config
from meta_morphis.export_card import (
    NO_SYMBOLS,
    NOT_PLAYED,
    ExportCard,
    Played,
    PlayedCards,
    build_card,
    creature_types,
    image_urls,
)
from meta_morphis.export_search import build_search, write_search
from meta_morphis.meta.saved_count import SavedCount, read_count
from meta_morphis.meta.service import get_count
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
from meta_morphis.scryfall.artwork import FUNNY_SET_TYPE, by_artwork_only
from meta_morphis.scryfall.bulk import (
    bulk_file_age,
    read_cards,
    read_every_card,
    read_every_printing,
    update_bulk_file,
)
from meta_morphis.scryfall.known_values import changed_values
from meta_morphis.scryfall.sets import fetch_parent_sets
from meta_morphis.set_symbols import SetSymbols, symbol_left, symbol_set
from meta_morphis.utils.files import write_json
from meta_morphis.utils.text import card_count, normalize_name

log = logging.getLogger(__name__)


class FormatsFile(TypedDict):
    # The formats the app can offer: those that have a file
    formats: list[str]


class ExportFile(TypedDict):
    format: str
    # The day every deck up to was counted, the newest with a Magic
    # Online event, e.g. "2026-11-19", which the app shows; None if it
    # isn't known
    decks_to: str | None
    # Every card the format's count has, the most played first (see
    # pick_cards): the app cuts its lists of most played cards from them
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
    played: PlayedCards = NOT_PLAYED,
) -> ExportFile:
    """The format's file of these cards, in their order: the most played
    first. `played` is what each card's `played` is taken from."""
    # The app tells cards apart by oracle id, so each may appear only once.
    # Two names in the count can still lead to one card, e.g. an old
    # spelling and the new one after Scryfall renamed it: the first is kept.
    kept: dict[str, tuple[Card, ExportCard]] = {}
    for card in cards:
        built = build_card(card, read_text, symbols, played)
        if built is None:
            log.warning(
                f"Leaving out '{card.name}' - no oracle id, picture, artist or "
                "mana value, or pictures of different printings"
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

    exported = [built for _, built in kept.values()]
    return {"format": format_name, "decks_to": decks_to, "cards": exported}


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
    can be asked their types (see creature_types), in a frame that is
    measured (see by_artwork_only): each measured on the
    picture of its card with the shortest type line, whose text is far
    from the symbol, or of the next when that one can't be, up to
    MEASURE_TRIES; None for a set none of those could be measured on. A
    set whose picture couldn't be downloaded is left out, to be tried
    again on the next run."""
    by_set: dict[str, list[Card]] = {}
    for card in cards:
        # A borderless or joke printing's set symbol isn't where its
        # set's regular cards have it
        in_measured_frame = not by_artwork_only(card.raw)
        asked = in_measured_frame and creature_types(card) is not None
        if asked and image_urls(card):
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


def pick_cards(meta: list[MetaEntry], cards: dict[str, Card]) -> list[Card]:
    """Every card of the format's count, the most played first. `meta` is
    the count, and `cards` the cards read_cards found for its names. Left
    out: a name with no card (logged by read_cards), basic lands, and a
    second name of a card already picked, such as its name on Magic
    Online.
    """
    picked: list[Card] = []
    seen: set[str] = set()
    for entry in meta:
        card = cards.get(normalize_name(entry.name))
        if card is None or is_basic_land(card) or card.id in seen:
            continue
        seen.add(card.id)
        picked.append(card)
    return picked


def played_cards(
    counts: dict[str, SavedCount], cards: dict[str, Card]
) -> dict[str, dict[str, Played]]:
    """How much each format plays each card, by format and oracle id: each
    card's place in its count, basic lands too. `cards` is what read_cards
    found for the counts' names. A card two names lead to, such as its own
    and its name on Magic Online, keeps the first, as pick_cards does."""
    played: dict[str, dict[str, Played]] = {}
    for format_name, count in counts.items():
        by_card = played.setdefault(format_name, {})
        for rank, entry in enumerate(count.cards, start=1):
            card = cards.get(normalize_name(entry.name))
            if card and card.oracle_id and card.oracle_id not in by_card:
                by_card[card.oracle_id] = Played(rank, entry.percent)
    return played


def export_format(
    format_name: str,
    count: SavedCount,
    cards: dict[str, Card],
    out_dir: Path,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
    played: PlayedCards = NOT_PLAYED,
) -> Path:
    """Exports a format's file, e.g. pauper.json: every card of `count`,
    the format's count of its decks - see pick_cards. `cards` are the
    cards from read_cards, each in the printing it is shown with, and
    `played` what played_cards found."""
    _check_count_age(format_name, count)
    on_file = pick_cards(count.cards, cards)
    data = build_export(
        format_name, on_file, count.decks_to, read_text, symbols, played
    )
    if len(data["cards"]) < config.EXPORT_MIN_CARDS:
        raise RuntimeError(
            f"Only {len(data['cards'])} usable cards for {format_name}, "
            f"expected at least {config.EXPORT_MIN_CARDS} - not writing the file"
        )
    previous = _names_in_file(out_dir / f"{format_name}.json")
    path = write_export(data, out_dir)
    log.info(f"Wrote {path}: {card_count(len(data['cards']))}")
    if previous is not None:
        top = config.LOGGED_MOST_PLAYED
        names = [card["name"] for card in data["cards"]]
        _log_list_changes(format_name, previous[:top], names[:top])
    return path


def _names_in_file(path: Path) -> list[str] | None:
    """The card names in a format's file from an earlier run, in its
    order, or None if there is none, or it can't be read"""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return [str(card["name"]) for card in data["cards"]]
    except (OSError, ValueError, KeyError, TypeError):
        return None


def list_changes(before: list[str], after: list[str]) -> tuple[list[str], list[str]]:
    """The card names that entered and that left a list, each in list
    order. Names are compared by normalize_name, so a change of spelling
    or accents alone isn't counted as a different card.
    """
    before_keys = {normalize_name(name) for name in before}
    after_keys = {normalize_name(name) for name in after}
    entered = [name for name in after if normalize_name(name) not in before_keys]
    left = [name for name in before if normalize_name(name) not in after_keys]
    return entered, left


def _log_list_changes(format_name: str, before: list[str], after: list[str]) -> None:
    """Logs the cards that entered and left the format's LOGGED_MOST_PLAYED
    most played, `before` and `after` this run"""
    top = f"{format_name}'s {config.LOGGED_MOST_PLAYED} most played"
    entered, left = list_changes(before, after)
    if not entered and not left:
        log.info(f"No change in {top}")
        return
    if entered:
        log.info(f"{card_count(len(entered))} entered {top}: {', '.join(entered)}")
    if left:
        log.info(f"{card_count(len(left))} left {top}: {', '.join(left)}")


# Cards of a kind without an art box named in its line on the export's
# report, to look at: the first few by name
NO_ART_BOX_EXAMPLES = 3


def without_art_box(cards: list[Card]) -> list[str]:
    """The lines of the export's report on cards shown upright without an
    art box: their kinds, the most cards first, with a few of each by
    name. The app places their buttons by a guess, and fades their
    artwork in after an answer instead of flying it into place. Each kind
    measured in card_layout.py takes a line away (#90); a new one shows
    a kind of card a new set has brought."""
    by_kind: dict[str, list[str]] = {}
    for card in cards:
        by_kind.setdefault(printing_kind(card), []).append(card.name)
    if not by_kind:
        return []
    lines = [f"No art box on {card_count(len(cards))} shown upright (#90):"]
    for kind, names in sorted(
        by_kind.items(), key=lambda item: (-len(item[1]), item[0])
    ):
        # Not commas, which some names have
        examples = "; ".join(sorted(names)[:NO_ART_BOX_EXAMPLES])
        more = "; ..." if len(names) > NO_ART_BOX_EXAMPLES else ""
        lines.append(f"- {len(names)}: {kind} ({examples}{more})")
    return lines


def buttons_by_guess(built: ExportCard) -> bool:
    """Whether a side of the card shown upright has no art box to place
    its buttons by, as the app's CardPicture places them: the front by
    its own box, the back by its own or else the front's"""
    horizontal, front_box = built["horizontal"], built["art_box"]
    if not horizontal[0] and front_box is None:
        return True
    back = built["back"]
    back_upright = len(horizontal) > 1 and not horizontal[1]
    back_box = back["art_box"] if back else None
    return back_upright and back_box is None and front_box is None


def printing_kind(card: Card) -> str:
    """The card's layout and its printing's frame, with what sets the
    printing apart from a plain one, and a kind its layout doesn't name:
    "normal, 2015 frame, borderless", "mutate, 2015 frame", "normal, 2015
    frame, joke, Attraction", "split, 2015 frame, aftermath" """
    raw = card.raw
    words = [card.layout, f"{card.frame} frame"]
    if raw.get("set_type") == FUNNY_SET_TYPE:
        words.append("joke")
    if raw.get("border_color") == "borderless":
        words.append("borderless")
    effects = raw.get("frame_effects") or []
    words += [effect for effect in ("showcase", "extendedart") if effect in effects]
    if raw.get("full_art"):
        words.append("full art")
    if raw.get("promo"):
        words.append("promo")
    # Kinds whose layout doesn't name them
    if "Planeswalker" in card.type_line:
        words.append("planeswalker")
    if "Attraction" in card.type_line:
        words.append("Attraction")
    if "Aftermath" in card.keywords:
        words.append("aftermath")
    return ", ".join(words)


# The first two characters of an oracle id, which name its card's file.
# Scryfall's oracle ids are UUIDs; anything else is left out rather than
# made into a file name.
FILE_KEY = re.compile(r"[0-9a-f]{2}")


def build_every_card(
    cards: Iterable[Card],
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
    played: PlayedCards = NOT_PLAYED,
) -> dict[str, list[ExportCard]]:
    """Every card the app can ask about, by the file it goes in - see
    FILE_KEY - each file's cards sorted by name. Left out, as from the
    formats' files: basic lands, and cards build_card leaves out. Also a
    name shared by more than one card, which the app couldn't tell apart
    when it is entered."""
    by_name: dict[str, list[ExportCard]] = {}
    unusable: list[str] = []
    no_art_box: list[Card] = []
    for card in cards:
        if is_basic_land(card):
            continue
        built = build_card(card, read_text, symbols, played)
        if built is None or not FILE_KEY.match(built["oracle_id"]):
            unusable.append(card.name)
            continue
        by_name.setdefault(normalize_name(built["name"]), []).append(built)
        if buttons_by_guess(built):
            no_art_box.append(card)
    if unusable:
        log.warning(
            f"Leaving out {card_count(len(unusable))} with no oracle id, picture, "
            "artist or mana value, or pictures of different printings: "
            + ", ".join(sorted(unusable))
        )
    report_on_run_page("Cards without an art box", without_art_box(no_art_box))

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
    played: PlayedCards = NOT_PLAYED,
) -> dict[str, list[ExportCard]]:
    """Writes every card to EVERY_CARD_DIR in `out_dir`, for the player's
    own lists: 00.json to ff.json (CardsFile), by the first two
    characters of the oracle id. The app finds a card in the search file
    (see export_search.py), by its name or by filters, and loads only
    that card's file.

    Each file is swapped in whole, so a run that stops halfway leaves
    every file readable, and the old search file names only cards that
    are still in their file: a card's file never changes, as its oracle
    id doesn't. Files of an earlier run that this one has no cards for
    are removed. Fails with fewer than EXPORT_MIN_EVERY_CARD, writing
    nothing. Returns the cards written, by file, for the search file.
    """
    files = build_every_card(cards, read_text, symbols, played)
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
    # index.json among them, the index of names a run before 2026-12-08
    # wrote, before names were found in the search file
    for old in cards_dir.glob("*.json"):
        if old.stem not in files:
            old.unlink()
    log.info(f"Wrote {cards_dir}: {card_count(count)} in {len(files)} files")
    return files


def _check_count_age(format_name: str, count: SavedCount) -> None:
    """Fails if the format's decks were last counted longer ago than
    EXPORT_STALE_AFTER - see config.py"""
    age = int(time.time()) - count.counted_at
    if age > config.EXPORT_STALE_AFTER:
        raise RuntimeError(
            f"The {format_name} decks were last counted "
            f"{age // config.DAY} days ago - not publishing their file. "
            "Counting them has failed since (the warnings above say why), "
            "or no newer count was sent - see send_counts.py."
        )


@dataclass
class FormatsExported:
    """What export_all did"""

    # The formats whose file failed, in the order of the formats
    failed: list[str]
    # How much each format plays each card, for every card's data - see
    # played_cards. Also of a format whose count is too old for its
    # file: the run fails all the same, and decks of a few days ago
    # still tell what is played.
    played: dict[str, dict[str, Played]]


def export_all(
    formats: list[str],
    out_dir: Path,
    counts_dir: Path,
    bulk_path: Path,
    read_text: ReadText = never_read,
    symbols: SetSymbols = NO_SYMBOLS,
) -> FormatsExported:
    """Exports each format's file on its own: one that fails keeps the
    file it had, and the others are still written. Then removes the
    files the export no longer writes, and writes formats.json.

    Every format's decks are counted first, each count saved in
    `counts_dir` - see get_count - so Scryfall's card data (`bulk_path`)
    is read only once, for the names in all of them; an EDHREC_FORMATS
    format reads it once more before, for its ranks.
    """
    # A run killed while write_json was writing - out of memory, or over
    # the time limit - leaves its half-written .tmp file, and the daily
    # run publishes this directory as it is. So clear those out first.
    for stray in out_dir.rglob("*.tmp"):
        log.warning(f"Removing {stray} left by an interrupted run")
        stray.unlink()

    failed: set[str] = set()
    counts: dict[str, SavedCount] = {}
    for format_name in formats:
        try:
            counts[format_name] = get_count(counts_dir, format_name, bulk_path)
        except Exception:
            # With the full error, so the log says why
            log.exception(
                f"Could not count the {format_name} decks - keeping its "
                "previous file, if any"
            )
            failed.add(format_name)

    played: dict[str, dict[str, Played]] = {}
    try:
        names = {entry.name for count in counts.values() for entry in count.cards}
        cards = read_cards(bulk_path, names)
        played = played_cards(counts, cards)
    except Exception:
        log.exception(
            "Could not read Scryfall's card data - keeping every format's previous file"
        )
        failed.update(formats)
        counts = {}

    for format_name, count in counts.items():
        try:
            export_format(
                format_name, count, cards, out_dir, read_text, symbols, played
            )
        except Exception:
            log.exception(
                f"Could not export {format_name} - keeping its previous file, if any"
            )
            failed.add(format_name)

    remove_old_files(out_dir, formats)
    write_formats(out_dir, formats)
    return FormatsExported(
        # In the order of the formats, not of the steps they failed at
        failed=[name for name in formats if name in failed],
        played=played,
    )


def remove_old_files(out_dir: Path, formats: list[str]) -> None:
    """Removes the files in `out_dir` that the export no longer writes,
    so they aren't published with the app: a format's lists of
    creatures, spells and lands, which its one file replaced in
    December 2026, or the file of a format no longer in `formats`"""
    kept = {"formats.json", config.SEARCH_FILE, *(f"{name}.json" for name in formats)}
    for path in sorted(out_dir.glob("*.json")):
        if path.name not in kept:
            log.info(f"Removing {path}, which the export no longer writes")
            path.unlink()


def write_formats(out_dir: Path, formats: list[str]) -> Path:
    """Lists the formats that have a file, new or kept from before: one
    that has never been exported isn't offered"""
    out_dir.mkdir(parents=True, exist_ok=True)
    data: FormatsFile = {
        "formats": [name for name in formats if (out_dir / f"{name}.json").exists()]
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
    for every card and not only those the formats play: mostly a new set's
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
    run's page"""
    report_on_run_page("Cards asked only by their artwork", summary)


def report_on_run_page(heading: str, lines: list[str]) -> None:
    """Logs the lines, and on GitHub Actions also puts them on the run's
    page, as part of its job summary, under the heading. Nothing for no
    lines."""
    for line in lines:
        log.info(line)
    step_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if lines and step_summary:
        with open(step_summary, "a", encoding="utf-8") as file:
            file.write("\n".join([f"### {heading}", *lines]))
            file.write("\n")


def main() -> int:
    """Exit code 1 if any format failed, Scryfall's card data or a
    format's decks are old, or Scryfall's data has values the export
    doesn't know, or lacks ones it does. The files that could be written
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
        # Before the formats' files, a new set's symbol, for the question
        # about a creature's types. Every card is read again below rather
        # than kept, which would hold it in memory while those are built.
        try:
            symbols = measure_new_symbols(
                read_every_card(config.BULK_PATH).values(), known_symbols
            )
        except Exception:
            log.exception(
                "Could not measure new sets' symbols - their creatures aren't "
                "asked their types"
            )
        exported = export_all(
            config.FORMATS,
            config.EXPORT_DIR,
            config.COUNTS_DIR,
            config.BULK_PATH,
            read_text,
            symbols,
        )
        failed = exported.failed
        # After the formats' files, so their cards' pictures were read and
        # saved.
        # Every card's picture is read by hand, by read_every_picture.py,
        # which takes hours; here only those it hasn't read, for a while.
        try:
            every_card = read_every_card(config.BULK_PATH)
            cards = list(every_card.values())
            not_read = read_new_pictures(
                cards, read_text, config.NEW_PICTURES_TIME_LIMIT
            )
            files = export_every_card(
                cards, config.EXPORT_DIR, read_text.saved, symbols, exported.played
            )
        except Exception:
            log.exception("Could not export every card - keeping the previous files")
            failed.append("every card")
        else:
            # Only after the every-card files are written, so each card in
            # the search file can be loaded from them
            try:
                search = build_search(
                    (card for in_file in files.values() for card in in_file),
                    every_card,
                    fetch_parent_sets(),
                )
                write_search(search, config.EXPORT_DIR)
            except Exception:
                log.exception(
                    "Could not write the search file - keeping the previous one"
                )
                failed.append("the search file")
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
                f"Picture not read yet on {not_read} {sides} of cards no "
                "format plays, asked only by the artwork: run read_every_picture.py "
                "and commit name_in_text.json"
            )
        report_left_out(summary)

    old_data = _bulk_file_is_old(config.BULK_PATH)
    old_decks = _decks_are_old(config.COUNTS_DIR, config.FORMATS)
    if failed:
        log.error(f"Failed to export: {', '.join(failed)}")
    # Last, as it only reports: if it fails, everything else is done
    changed = _scryfall_has_changed(config.BULK_PATH)
    return 1 if failed or old_data or old_decks or changed else 0


def _bulk_file_is_old(path: Path) -> bool:
    """Logs an error if Scryfall's card data is older than
    SCRYFALL_STALE_AFTER - see config.py. A missing file has already
    failed every format."""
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


def _scryfall_has_changed(path: Path) -> bool:
    """Logs an error, and lists the values on the run's page, if
    Scryfall's card data has a value the export doesn't know, or no
    longer has one it does - see known_values.py. A missing file has
    already failed every format."""
    if not path.exists():
        return False
    lines = changed_values(read_every_printing(path))
    if not lines:
        return False
    log.error(
        "Scryfall's card data no longer matches the values the export knows, "
        "so some cards may show wrong. Once each is handled, change its list "
        "in known_values.py:"
    )
    report_on_run_page("Scryfall's data has changed", lines)
    return True


def _decks_are_old(
    counts_dir: Path, formats: list[str], today: date | None = None
) -> bool:
    """Logs an error if any format's newest counted decks are more than
    DECKS_STALE_AFTER_DAYS before today - see config.py. It reads the
    saved counts, so a count reused from an earlier run is checked too.
    A format ranked by EDHREC has no such day, and one with no count has
    already failed."""
    # In UTC, as mtgo.com's days are - see count_meta_cards
    today = today or datetime.now(timezone.utc).date()
    # The formats by their day: since every format's decks end on the
    # newest day with an event, usually one line for them all
    old: dict[str, list[str]] = {}
    for format_name in formats:
        count = read_count(counts_dir, format_name)
        if count is None or count.decks_to is None:
            continue
        age = (today - date.fromisoformat(count.decks_to)).days
        if age > config.DECKS_STALE_AFTER_DAYS:
            old.setdefault(count.decks_to, []).append(format_name)
    for day, names in old.items():
        age = (today - date.fromisoformat(day)).days
        log.error(
            f"The {', '.join(names)} decks were counted only to {day}, "
            f"{age} days ago - no newer decks were counted. "
            "Their files are still published, showing that day."
        )
    return bool(old)


if __name__ == "__main__":
    raise SystemExit(main())
