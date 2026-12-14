"""A format's most played cards, counted from the decklists Magic Online
publishes at https://www.mtgo.com/decklists. The rank, deck % and copies
are this project's own count, not another site's statistics.

mtgo.com has a page for each month that links its events by name,
"modern-challenge-32-2026-12-1312861758": the format, the event, then
its day and its id run together. Each event has a page of its own with
its decks as JSON. Once a run, the first format's count lists the
months of the last DECKLISTS_LOOKBACK_DAYS days and downloads the events
not saved yet of every format counted, of the DECKLISTS_DAYS days that
end on the newest day listed. Each format then counts its events of the
DECKLISTS_DAYS days that end on the newest day saved, and the days
before them are deleted.

Each event is saved in DECKLISTS_DIR under its day and its name, in the
shape of fbettega's archive of these decklists, read until December
2026: "Decks", each with "Mainboard" and "Sideboard" lines of "CardName"
and "Count". So the events saved from the archive keep counting until
their days are over. Today's and yesterday's events are downloaded
again on every run: a League's page fills in through its day, as more
players go 5-0.

Those days end on the newest day with an event rather than today.
While mtgo.com posts nothing, a month's page comes with no events
(November 2026's did, more than once on 2026-12-14), or its events'
pages can't be read, the lists stay as full as on the last day.

MTGO publishes the top finishers of its Challenges and only the
undefeated League decks, so the counts describe winning decks.
"""

import json
import logging
import re
import shutil
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from enum import Enum, auto
from pathlib import Path
from typing import Any

from meta_morphis import config
from meta_morphis.models.meta import MetaEntry
from meta_morphis.utils.http import RequestUnavailable, request_with_retries
from meta_morphis.utils.text import normalize_name

log = logging.getLogger(__name__)

# One deck: the copies of each card in it, main deck and sideboard
# together, keyed by the card's name as the list spells it
Deck = dict[str, int]

# An event's link on a month page. Its name has letters, digits and
# dashes only, so it is safe as a file's name.
_EVENT_LINK = re.compile(r'href="/decklist/([a-z0-9-]+)"')
# The day an event's name ends with, run together with the event's id
_EVENT_DAY = re.compile(r"-(\d{4})-(\d{2})-(\d{2})\d+$")
# What starts the JSON of an event's decks, on its page
_EVENT_DATA = "window.MTGO.decklists.data ="

# Each decklists folder brought up to date in this run, for the day,
# and whether that worked: every format is counted in one run, from one
# download of them all
_updated: dict[tuple[Path, date], bool] = {}


@dataclass
class DeckCount:
    """A format's count of its decks"""

    # Every card played, most played first - see rank_cards
    cards: list[MetaEntry]
    # The newest day with an event saved, of any format, which the
    # counted days end on: every deck up to it was counted. The same day
    # for every format, today while mtgo.com is posting events, and
    # still while none can be downloaded. None with no decks.
    decks_to: date | None


class _Got(Enum):
    """What came of downloading an event"""

    # Saved
    DECKS = auto()
    # Its page had no decks: mtgo.com gave up building it, or hasn't
    # posted them yet
    NO_DECKS = auto()
    # It could not be downloaded, or its decks read; logged
    NOTHING = auto()


def count_meta_cards(
    format_name: str,
    today: date | None = None,
    folder: Path = config.DECKLISTS_DIR,
) -> DeckCount | None:
    """Every card played in the format's decks of the DECKLISTS_DAYS days
    that end on the newest day with an event saved. None when mtgo.com's
    month pages can't be read.
    """
    today = today or datetime.now(timezone.utc).date()
    if (folder, today) not in _updated:
        _updated[(folder, today)] = _update(folder, today)
    if not _updated[(folder, today)]:
        return None

    # Of any format: a format with few events, such as Premodern, can go
    # days without one
    saved = _saved_events(folder)
    newest = max((_day_of(path) for path in saved), default=None)
    days = set(_days_ending(newest, config.DECKLISTS_DAYS)) if newest else set()
    decks: list[Deck] = []
    events = 0
    for path in saved:
        if _day_of(path) in days and _is_of_format(path, format_name):
            event_decks = _read_decks(folder / path)
            decks.extend(event_decks)
            events += bool(event_decks)
    log.info(
        f"Counted {len(decks)} {format_name} decks from {events} events "
        f"of the {config.DECKLISTS_DAYS} days to {newest}, the newest day "
        "with an event saved"
    )
    return DeckCount(rank_cards(decks), newest if decks else None)


def _update(folder: Path, today: date) -> bool:
    """Downloads to `folder` the events of every format counted, of the
    DECKLISTS_DAYS days that end on the newest day with an event, listed
    or saved: those not saved yet, and today's and yesterday's again.
    Then deletes the days before those counted. False when mtgo.com's
    month pages can't be read, which then holds for the rest of the run."""
    listed = _list_events(_days_ending(today, config.DECKLISTS_LOOKBACK_DAYS))
    if listed is None:
        return False
    # Saved too: a month page may list nothing
    newest = max(_day_of(path) for path in [*listed, *_saved_events(folder)])
    days = set(_days_ending(newest, config.DECKLISTS_DAYS))
    formats = [name for name in config.FORMATS if name not in config.EDHREC_FORMATS]
    # A League's page fills in through its day
    changing = {today, today - timedelta(days=1)}
    wanted = [
        path
        for path in listed
        if _day_of(path) in days
        and any(_is_of_format(path, name) for name in formats)
        and (_day_of(path) in changing or not (folder / path).exists())
    ]
    downloaded = _download_all(wanted, folder)
    log.info(f"Downloaded {downloaded} of {len(wanted)} events from mtgo.com")

    # The days counted end on the newest day with an event saved: the
    # same day, unless mtgo.com lists events whose pages can't be read.
    # Then the lists stay as full as on the last day read, and that day,
    # which the app shows, stops, so the daily run reports it - see
    # DECKS_STALE_AFTER_DAYS.
    saved = [_day_of(path) for path in _saved_events(folder)]
    if saved:
        _delete_old_days(folder, _days_ending(max(saved), config.DECKLISTS_DAYS)[0])
    return True


def rank_cards(decks: list[Deck]) -> list[MetaEntry]:
    """The cards of these decks, most played first. `percent` is the
    share of decks with the card in the main deck or the sideboard, and
    `avg_copies` the mean of its copies there, the two added together,
    in the decks that play it. A tie goes to more copies, then by name.

    Names are compared by normalize_name, so "Lórien Revealed" and
    "Lorien Revealed" are one card; the first spelling seen is kept.
    """
    names: dict[str, str] = {}
    playing: dict[str, int] = {}
    copies: dict[str, int] = {}
    for deck in decks:
        # Its copies of each card, however the deck spells its name
        in_deck: dict[str, int] = {}
        for name, count in deck.items():
            key = normalize_name(name)
            names.setdefault(key, name)
            in_deck[key] = in_deck.get(key, 0) + count
        for key, count in in_deck.items():
            playing[key] = playing.get(key, 0) + 1
            copies[key] = copies.get(key, 0) + count

    def avg(key: str) -> float:
        return copies[key] / playing[key]

    order = sorted(playing, key=lambda key: (-playing[key], -avg(key), key))
    return [
        MetaEntry(
            name=names[key],
            rank=rank,
            percent=round(100 * playing[key] / len(decks), 1),
            avg_copies=round(avg(key), 1),
        )
        for rank, key in enumerate(order, start=1)
    ]


def _days_ending(last: date, count: int) -> list[date]:
    """`count` days, oldest first, `last` last"""
    return [last - timedelta(days=back) for back in reversed(range(count))]


def _list_events(days: list[date]) -> list[str] | None:
    """The events of these days, of every format, as paths under
    DECKLISTS_DIR ("2026/12/13/pauper-challenge-32-2026-12-1312861761.json").
    None if a month's page can't be read, or none lists an event: then
    mtgo.com is down, or its pages have changed.

    mtgo.com gives up building a month's page after 30 s too, and then
    sends it with no events, as it did November 2026's on 2026-12-14. So
    a month of the last DECKLISTS_DAYS days listing none is asked for
    again, as an event's page is - see DECKLISTS_RETRY_AFTER.
    """
    months = sorted({(day.year, day.month) for day in days})
    recent = {(day.year, day.month) for day in days[-config.DECKLISTS_DAYS :]}
    try:
        names = {month: _month_events(*month) for month in months}
        for _ in range(config.DECKLISTS_RETRIES):
            empty = sorted(month for month in recent if not names[month])
            if not empty:
                break
            log.info(
                f"mtgo.com listed no event for {_months(empty)}; asking "
                f"again in {config.DECKLISTS_RETRY_AFTER} s"
            )
            time.sleep(config.DECKLISTS_RETRY_AFTER)
            for month in empty:
                names[month] = _month_events(*month)
    except RequestUnavailable as e:
        log.warning(f"mtgo.com's list of events could not be read ({e})")
        return None
    empty = sorted(month for month in recent if not names[month])
    if empty:
        log.warning(
            f"mtgo.com listed no event for {_months(empty)}; the events "
            "saved before are still counted"
        )

    wanted = set(days)
    paths = [
        f"{on:%Y/%m/%d}/{name}.json"
        for month in months
        for name in names[month]
        if (on := _day_in_name(name)) in wanted
    ]
    if not paths:
        log.warning(
            f"mtgo.com lists no event in the last {len(days)} days: "
            "its pages may have changed"
        )
        return None
    return sorted(paths)


def _months(months: list[tuple[int, int]]) -> str:
    """Months as they are logged, such as 2026-11, 2026-12"""
    return ", ".join(f"{year}-{month:02}" for year, month in months)


def _month_events(year: int, month: int) -> list[str]:
    """The names of the events mtgo.com lists for the month, of every
    format"""
    page = _get(f"decklists/{year}/{month:02}")
    # No page for a month, as for one not begun
    names = list(dict.fromkeys(_EVENT_LINK.findall(page or "")))
    odd = [name for name in names if _day_in_name(name) is None]
    if odd:
        log.warning(
            f"Leaving out {len(odd)} event(s) of {year}-{month:02} with no "
            f"day in the name, such as {odd[0]}"
        )
    return names


def _day_in_name(name: str) -> date | None:
    """The day of an event, from its name:
    "pauper-challenge-32-2026-12-1312861761" is 2026-12-13"""
    found = _EVENT_DAY.search(name)
    if not found:
        return None
    try:
        return date(*(int(part) for part in found.groups()))
    except ValueError:
        return None


def _is_of_format(path: str, format_name: str) -> bool:
    """Whether an event's path under DECKLISTS_DIR is of the format.
    The format is the start of the event's name, so "modern-" is not
    "premodern-"."""
    return path.rsplit("/", 1)[-1].startswith(f"{format_name}-")


def _day_of(path: str) -> date:
    """The day of an event, from its path under DECKLISTS_DIR:
    "2026/12/13/pauper-challenge-32-....json" is 2026-12-13"""
    year, month, day = path.split("/")[:3]
    return date(int(year), int(month), int(day))


def _saved_events(folder: Path) -> list[str]:
    """The events saved in `folder`, as paths under it"""
    paths: list[str] = []
    for file in sorted(folder.glob("*/*/*/*.json")):
        path = file.relative_to(folder).as_posix()
        try:
            _day_of(path)
        except ValueError:
            continue
        paths.append(path)
    return paths


def _get(path: str) -> str | None:
    """One page of mtgo.com, or None if it has no such page"""
    return request_with_retries(
        "GET",
        config.DECKLISTS_URL + path,
        headers=config.DECKLISTS_HEADERS,
        timeout=config.DECKLISTS_TIMEOUT,
        min_delay=config.DECKLISTS_PAUSE,
    )


def _download_all(paths: list[str], folder: Path) -> int:
    """Saves these events in `folder`, asking again, a little later, for
    those mtgo.com sent no decks for - see DECKLISTS_RETRY_AFTER. How
    many were saved. One left out is tried again on the next run."""
    saved = 0
    later = paths
    for attempt in range(1 + config.DECKLISTS_RETRIES):
        if attempt:
            log.info(
                f"mtgo.com sent no decks for {len(later)} event(s); asking "
                f"again in {config.DECKLISTS_RETRY_AFTER} s"
            )
            time.sleep(config.DECKLISTS_RETRY_AFTER)
        no_decks: list[str] = []
        for path in later:
            got = _download(path, folder)
            if got is _Got.DECKS:
                saved += 1
            elif got is _Got.NO_DECKS:
                no_decks.append(path)
        later = no_decks
        if not later:
            break
    for path in later:
        _not_downloaded(path, folder, "mtgo.com sent no decks for it")
    return saved


def _not_downloaded(path: str, folder: Path, why: str) -> None:
    """Logs an event not downloaded, and what is counted in its place"""
    if (folder / path).exists():
        log.info(f"Counting the copy of {path} saved before - {why}")
    else:
        log.warning(f"Leaving out {path} for now - {why}")


def _download(path: str, folder: Path) -> _Got:
    """Saves one event to `folder`/`path`, in place of the copy saved
    before, if any"""
    name = path.rsplit("/", 1)[-1].removesuffix(".json")
    try:
        page = _get(f"decklist/{name}")
    except RequestUnavailable as e:
        _not_downloaded(path, folder, f"it could not be downloaded ({e})")
        return _Got.NOTHING
    if page is None:
        _not_downloaded(path, folder, "mtgo.com no longer has it")
        return _Got.NOTHING
    decks = _page_decks(page)
    if decks is None:
        return _Got.NO_DECKS
    file = folder / path
    file.parent.mkdir(parents=True, exist_ok=True)
    temp = file.with_name(file.name + ".part")
    temp.write_text(json.dumps({"Decks": decks}), encoding="utf-8")
    temp.replace(file)
    return _Got.DECKS


def _page_decks(page: str) -> list[dict[str, Any]] | None:
    """The decks on an event's page, in the shape they are saved in -
    see the top of this file. None when the page has none: mtgo.com
    sends its list of events in place of a page it gave up on, and a
    Challenge's page can have its standings before its decks."""
    start = page.find(_EVENT_DATA)
    if start < 0:
        return None
    try:
        data, _ = json.JSONDecoder().raw_decode(
            page[start + len(_EVENT_DATA) :].lstrip()
        )
        listed = data["decklists"]
    except (ValueError, KeyError, TypeError):
        return None
    if not isinstance(listed, list):
        return None
    return [
        {
            "Mainboard": _saved_lines(deck.get("main_deck")),
            "Sideboard": _saved_lines(deck.get("sideboard_deck")),
        }
        for deck in listed
        if isinstance(deck, dict)
    ]


def _saved_lines(lines: Any) -> list[dict[str, Any]]:
    """A deck's card lines as they are saved: {"CardName": "Wear/Tear",
    "Count": 2} from mtgo.com's {"qty": "2", "card_attributes":
    {"card_name": "Wear/Tear", ...}, ...}. A line of another shape is
    kept as it reads, for _card_line to leave out."""
    saved: list[dict[str, Any]] = []
    for line in lines if isinstance(lines, list) else []:
        if not isinstance(line, dict):
            saved.append({})
            continue
        attributes = line.get("card_attributes")
        name = attributes.get("card_name") if isinstance(attributes, dict) else None
        qty = line.get("qty")
        count = (
            int(qty)
            if isinstance(qty, str) and qty.isascii() and qty.isdigit()
            else qty
        )
        saved.append({"CardName": name, "Count": count})
    return saved


def _delete_old_days(folder: Path, first_day: date) -> None:
    """Deletes the days before `first_day`, of every format, and the
    year and month folders left empty"""
    for day_folder in sorted(folder.glob("*/*/*")):
        try:
            year, month, day = (int(part) for part in day_folder.parts[-3:])
            on = date(year, month, day)
        except ValueError:
            continue
        if on < first_day and day_folder.is_dir():
            shutil.rmtree(day_folder)
    for empty in sorted(folder.glob("*/*"), reverse=True) + sorted(folder.glob("*")):
        if empty.is_dir() and not any(empty.iterdir()):
            empty.rmdir()


def _read_decks(file: Path) -> list[Deck]:
    """The decks of one event's file. A file that can't be read, and a
    deck or card line of the wrong shape, is left out and logged."""
    try:
        event = json.loads(file.read_text(encoding="utf-8"))
        listed = event["Decks"]
        if not isinstance(listed, list):
            raise TypeError("Decks is not a list")
    except (OSError, json.JSONDecodeError, KeyError, TypeError) as e:
        log.warning(f"Leaving out {file.name} - it could not be read ({e!r})")
        return []

    decks: list[Deck] = []
    bad = 0
    for listed_deck in listed:
        deck = _deck(listed_deck)
        if deck:
            decks.append(deck)
        else:
            bad += 1
    if bad:
        log.warning(f"Left out {bad} unreadable deck(s) of {file.name}")
    return decks


def _deck(listed: Any) -> Deck | None:
    """One deck's cards, main deck and sideboard added together. None if
    it isn't a deck: not an object, or with no readable card line."""
    if not isinstance(listed, dict):
        return None
    deck: Deck = {}
    for part in ("Mainboard", "Sideboard"):
        lines = listed.get(part)
        for line in lines if isinstance(lines, list) else []:
            card = _card_line(line)
            if card:
                name, count = card
                deck[name] = deck.get(name, 0) + count
    return deck or None


def _card_line(line: Any) -> tuple[str, int] | None:
    if not isinstance(line, dict):
        return None
    name, count = line.get("CardName"), line.get("Count")
    # bool is an int too
    if not isinstance(name, str) or not name.strip():
        return None
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        return None
    return name.strip(), count
