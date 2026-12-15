"""cEDH's most played cards, counted from the tournament decklists
TopDeck.gg's API gives (https://topdeck.gg/docs/tournaments-v2). Like
Magic Online's, the rank and share of decks are this project's own count
of the decks, not another site's statistics.

TopDeck runs most of cEDH's tournaments, and its API searches the
finished ones by game, format, days and players. Each run asks for the
events of the last TOPDECK_DAYS days, TOPDECK_DAYS_PER_CALL days at a
time, and counts every deck with a list: all the players' decks, not
only the winners' as Magic Online publishes, so the count says what cEDH
plays. Nothing is saved but the count, which get_count keeps for
META_REFRESH_RATE: the whole month is asked for again the next day, a
few calls.

A deck's list is "Decklist text or URL": TopDeck's own text, or a link
to a deck on another site, which isn't followed. When TopDeck has read
the text into cards it sends them as `deckObj` too, which is used first.
"""

import json
import logging
import os
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

from meta_morphis import config
from meta_morphis.utils.http import RequestUnavailable, request_with_retries

from .decklists import Deck, DeckCount, rank_cards

log = logging.getLogger(__name__)

# A line's count before the card's name: "1 ", "1x "
_COUNT = re.compile(r"^(\d+)x?\s+", re.IGNORECASE)
# A set code and collector number after the name: " (MH2) 123", " [MH2]"
_SET_CODE = re.compile(r"\s+[(\[][a-z0-9]{2,6}[)\]](\s.*)?$", re.IGNORECASE)


def count_topdeck_cards(today: date | None = None) -> DeckCount | None:
    """The TOPDECK_KEPT_CARDS cards played most in cEDH's decks of the
    TOPDECK_DAYS days that end today, from events of TOPDECK_MIN_PLAYERS
    players or more. None when there is no API key or a search fails: a
    month with a piece missing would count wrong."""
    key = os.environ.get(config.TOPDECK_KEY_VARIABLE, "").strip()
    if not key:
        log.warning(
            f"No TopDeck.gg API key: set {config.TOPDECK_KEY_VARIABLE} "
            "(a free key from https://topdeck.gg/developers)"
        )
        return None
    today = today or datetime.now(timezone.utc).date()
    first = today - timedelta(days=config.TOPDECK_DAYS - 1)

    events: dict[str, dict[str, Any]] = {}
    start = first
    while start <= today:
        end = min(start + timedelta(days=config.TOPDECK_DAYS_PER_CALL - 1), today)
        try:
            found = _search(key, start, end)
        except RequestUnavailable as e:
            log.warning(
                f"TopDeck.gg's events of {start} to {end} couldn't be read ({e})"
            )
            return None
        if found is None:
            log.warning(f"TopDeck.gg's answer for {start} to {end} wasn't a list")
            return None
        for event in found:
            # A day's end is the next day's start: an event there could
            # come twice
            tid = event.get("TID")
            events[tid if isinstance(tid, str) else f"#{len(events)}"] = event
        start = end + timedelta(days=1)

    decks: list[Deck] = []
    counted = 0
    no_list = 0
    newest: date | None = None
    for event in events.values():
        standings = event.get("standings")
        event_decks = []
        for player in standings if isinstance(standings, list) else []:
            deck = player_deck(player)
            if deck:
                event_decks.append(deck)
            else:
                no_list += 1
        if not event_decks:
            continue
        decks.extend(event_decks)
        counted += 1
        day = _day_of(event)
        if day is not None and (newest is None or day > newest):
            newest = day
    ranked = rank_cards(decks)
    log.info(
        f"Counted {len(decks)} cEDH decks from {counted} of {len(events)} events "
        f"of {config.TOPDECK_MIN_PLAYERS} players or more, in the "
        f"{config.TOPDECK_DAYS} days to {today}; {no_list} players had no "
        f"list or a link to another site. Keeping the most played "
        f"{config.TOPDECK_KEPT_CARDS} of {len(ranked)} cards"
    )
    return DeckCount(ranked[: config.TOPDECK_KEPT_CARDS], newest if decks else None)


def _search(key: str, first: date, last: date) -> list[dict[str, Any]] | None:
    """TopDeck's finished events from the start of `first` to the end of
    `last`, in UTC, each with its players' decklists. None if the answer
    isn't a list."""
    start = datetime(first.year, first.month, first.day, tzinfo=timezone.utc)
    end = datetime(last.year, last.month, last.day, tzinfo=timezone.utc)
    body = {
        "game": config.TOPDECK_GAME,
        "format": config.TOPDECK_FORMAT,
        "start": int(start.timestamp()),
        "end": int((end + timedelta(days=1)).timestamp()),
        "participantMin": config.TOPDECK_MIN_PLAYERS,
        "columns": ["decklist"],
    }
    text = request_with_retries(
        "POST",
        config.TOPDECK_URL,
        headers={**config.TOPDECK_HEADERS, "Authorization": key},
        json=body,
        timeout=config.TOPDECK_TIMEOUT,
        min_delay=config.TOPDECK_PAUSE,
    )
    if text is None:
        return None
    try:
        found = json.loads(text)
    except ValueError:
        return None
    if not isinstance(found, list):
        return None
    return [event for event in found if isinstance(event, dict)]


def _day_of(event: dict[str, Any]) -> date | None:
    """The day an event started, in UTC, from its `startDate` in Unix
    seconds"""
    start = event.get("startDate")
    if not isinstance(start, (int, float)) or isinstance(start, bool):
        return None
    try:
        return datetime.fromtimestamp(start, timezone.utc).date()
    except (OverflowError, OSError, ValueError):
        return None


def player_deck(player: Any) -> Deck | None:
    """A player's deck: the copies of each card, commanders included.
    From `deckObj` when TopDeck read the list into cards, else from the
    list's text. None with no list, or a link to a deck elsewhere."""
    if not isinstance(player, dict):
        return None
    return _deck_from_object(player.get("deckObj")) or _deck_from_text(
        player.get("decklist")
    )


def _deck_from_object(deck_obj: Any) -> Deck | None:
    """A deck from `deckObj`: {"Commanders": {"Kraum, Ludevic's Opus":
    {"count": 1, ...}}, "Mainboard": {"Sol Ring": {"count": 1, ...}}}.
    A card's entry may be its count alone."""
    if not isinstance(deck_obj, dict):
        return None
    deck: Deck = {}
    for part in deck_obj.values():
        if not isinstance(part, dict):
            continue
        for name, entry in part.items():
            count = entry.get("count") if isinstance(entry, dict) else entry
            if (
                isinstance(name, str)
                and name.strip()
                and isinstance(count, int)
                and not isinstance(count, bool)
                and count > 0
            ):
                deck[name.strip()] = deck.get(name.strip(), 0) + count
    return deck or None


def _deck_from_text(text: Any) -> Deck | None:
    """A deck from its list's text, a line a card, under headings such
    as "~~Commanders~~" and "~~Mainboard~~": "1 Sol Ring", "1x Sol Ring"
    or "Sol Ring", maybe with a set code after it. None for a link."""
    if not isinstance(text, str) or text.strip().lower().startswith("http"):
        return None
    deck: Deck = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("~~") or line.endswith(":"):
            continue
        found = _COUNT.match(line)
        count = int(found.group(1)) if found else 1
        name = _SET_CODE.sub("", line[found.end() if found else 0 :]).strip()
        if name and count > 0:
            deck[name] = deck.get(name, 0) + count
    return deck or None
