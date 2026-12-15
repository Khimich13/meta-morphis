import json
from datetime import date, datetime, timezone
from typing import Any

import pytest
from pytest import MonkeyPatch

from meta_morphis import config
from meta_morphis.meta import topdeck
from meta_morphis.meta.topdeck import count_topdeck_cards, player_deck
from meta_morphis.utils.http import RequestUnavailable

TODAY = date(2026, 12, 14)


def _at(day: date) -> int:
    """Noon of the day in UTC, in Unix seconds, as TopDeck's `startDate`"""
    return int(
        datetime(day.year, day.month, day.day, 12, tzinfo=timezone.utc).timestamp()
    )


def _day(seconds: int) -> date:
    return datetime.fromtimestamp(seconds, timezone.utc).date()


def _event(tid: str, day: date, *players: dict[str, Any]) -> dict[str, Any]:
    return {"TID": tid, "startDate": _at(day), "standings": list(players)}


def _answering(
    monkeypatch: MonkeyPatch, events: list[dict[str, Any]], fail: bool = False
) -> list[dict[str, Any]]:
    """Answers each search with the events that started in its days.
    The calls made, each with its body and headers."""
    monkeypatch.setenv(config.TOPDECK_KEY_VARIABLE, "the-key")
    calls: list[dict[str, Any]] = []

    def fake(method: str, url: str, **kwargs: Any) -> str:
        calls.append({"method": method, "url": url, **kwargs})
        if fail:
            raise RequestUnavailable("server error 500 after 3 attempts")
        body = kwargs["json"]
        found = [e for e in events if body["start"] <= e["startDate"] < body["end"]]
        return json.dumps(found)

    monkeypatch.setattr(topdeck, "request_with_retries", fake)
    return calls


def test_no_key_counts_nothing(monkeypatch: MonkeyPatch) -> None:
    calls = _answering(monkeypatch, [])
    monkeypatch.delenv(config.TOPDECK_KEY_VARIABLE)

    assert count_topdeck_cards(TODAY) is None
    assert calls == []


def test_the_month_is_asked_for_a_few_days_at_a_time(monkeypatch: MonkeyPatch) -> None:
    calls = _answering(monkeypatch, [])

    count_topdeck_cards(TODAY)

    # 30 days, 6 at a time, each from the start of its first day to the
    # start of the day after its last, in UTC
    days = [
        (_day(call["json"]["start"]), _day(call["json"]["end"] - 1)) for call in calls
    ]
    assert days == [
        (date(2026, 11, 15), date(2026, 11, 20)),
        (date(2026, 11, 21), date(2026, 11, 26)),
        (date(2026, 11, 27), date(2026, 12, 2)),
        (date(2026, 12, 3), date(2026, 12, 8)),
        (date(2026, 12, 9), date(2026, 12, 14)),
    ]
    first = calls[0]
    assert first["method"] == "POST"
    assert first["url"] == config.TOPDECK_URL
    assert first["headers"]["Authorization"] == "the-key"
    assert first["json"]["game"] == "Magic: The Gathering"
    assert first["json"]["format"] == "EDH"
    assert first["json"]["participantMin"] == config.TOPDECK_MIN_PLAYERS
    assert first["json"]["columns"] == ["decklist"]
    assert first["min_delay"] == config.TOPDECK_PAUSE


def test_every_deck_with_a_list_is_counted(monkeypatch: MonkeyPatch) -> None:
    kraum = {
        "deckObj": {
            "Commanders": {"Kraum, Ludevic's Opus": {"id": "k", "count": 1}},
            "Mainboard": {"Sol Ring": {"id": "s", "count": 1}},
        }
    }
    text = {"decklist": "~~Commanders~~\nTymna the Weaver\n\n~~Mainboard~~\n1 Sol Ring"}
    elsewhere = {"decklist": "https://moxfield.com/decks/abc"}
    none = {"decklist": None}
    _answering(
        monkeypatch,
        [
            _event("a", date(2026, 12, 1), kraum, text, elsewhere),
            _event("b", date(2026, 12, 12), text),
            # No list at all: its day isn't the newest decks'
            _event("c", date(2026, 12, 14), none),
        ],
    )

    count = count_topdeck_cards(TODAY)

    assert count is not None
    assert [(e.name, e.percent) for e in count.cards] == [
        ("Sol Ring", 100.0),
        ("Tymna the Weaver", 66.7),
        ("Kraum, Ludevic's Opus", 33.3),
    ]
    assert count.decks_to == date(2026, 12, 12)


def test_an_event_found_twice_is_counted_once(monkeypatch: MonkeyPatch) -> None:
    event = _event("a", date(2026, 12, 1), {"decklist": "1 Sol Ring"})
    monkeypatch.setenv(config.TOPDECK_KEY_VARIABLE, "the-key")
    monkeypatch.setattr(
        topdeck, "request_with_retries", lambda *args, **kwargs: json.dumps([event])
    )

    count = count_topdeck_cards(TODAY)

    assert count is not None
    assert [(e.name, e.percent) for e in count.cards] == [("Sol Ring", 100.0)]


@pytest.mark.parametrize("answer", ["not json", '{"error": "no"}', None])
def test_a_search_that_fails_counts_nothing(
    monkeypatch: MonkeyPatch, answer: str | None
) -> None:
    monkeypatch.setenv(config.TOPDECK_KEY_VARIABLE, "the-key")
    monkeypatch.setattr(topdeck, "request_with_retries", lambda *args, **kwargs: answer)

    assert count_topdeck_cards(TODAY) is None


def test_a_search_that_cant_be_made_counts_nothing(monkeypatch: MonkeyPatch) -> None:
    calls = _answering(monkeypatch, [], fail=True)

    assert count_topdeck_cards(TODAY) is None
    # No month with a piece missing: it stops at the first
    assert len(calls) == 1


def test_a_lists_text_is_read_line_by_line() -> None:
    text = (
        "~~Commanders~~\n"
        "Kraum, Ludevic's Opus\n"
        "1 Tymna the Weaver\n"
        "\n"
        "~~Mainboard~~\n"
        "1x Sol Ring\n"
        "1 Mana Crypt (2XM) 270\n"
        "Sideboard:\n"
        "1 Sol Ring\n"
    )

    assert player_deck({"decklist": text}) == {
        "Kraum, Ludevic's Opus": 1,
        "Tymna the Weaver": 1,
        "Sol Ring": 2,
        "Mana Crypt": 1,
    }


def test_deck_obj_is_read_before_the_text() -> None:
    player = {
        "deckObj": {"Mainboard": {"Sol Ring": 1, "Bad": {"count": "1"}}},
        "decklist": "1 Mana Crypt",
    }

    assert player_deck(player) == {"Sol Ring": 1}


@pytest.mark.parametrize(
    "player",
    [
        None,
        {},
        {"decklist": None, "deckObj": None},
        {"decklist": "  https://moxfield.com/decks/abc"},
        {"decklist": "~~Mainboard~~\n"},
        {"deckObj": {"Commanders": {}, "Mainboard": {}}},
    ],
)
def test_no_list_is_no_deck(player: Any) -> None:
    assert player_deck(player) is None


def test_only_the_most_played_are_kept(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setattr(config, "TOPDECK_KEPT_CARDS", 2)
    _answering(
        monkeypatch,
        [
            _event(
                "a",
                date(2026, 12, 1),
                {"decklist": "1 Sol Ring\n1 Mana Vault\n1 Opposition"},
                {"decklist": "1 Sol Ring\n1 Mana Vault"},
                {"decklist": "1 Sol Ring"},
            )
        ],
    )

    count = count_topdeck_cards(TODAY)

    assert count is not None
    assert [e.name for e in count.cards] == ["Sol Ring", "Mana Vault"]
