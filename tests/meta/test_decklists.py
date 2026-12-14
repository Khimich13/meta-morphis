import json
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from pytest import MonkeyPatch

from meta_morphis import config
from meta_morphis.meta import decklists
from meta_morphis.meta.decklists import count_meta_cards, rank_cards
from meta_morphis.models.meta import MetaEntry
from meta_morphis.utils.http import RequestUnavailable

TODAY = date(2026, 11, 22)
SITE = config.DECKLISTS_URL
# What mtgo.com sends in place of an event's page it gave up building:
# its list of events, with no decks
GAVE_UP = "<html><title>Decklists</title></html>"


def _name(event: str, day: str, event_id: int = 1) -> str:
    """An event's name as mtgo.com links it, its day and id run
    together: "pauper-challenge-2026-11-201\""""
    return f"{event}-{day}{event_id}"


def _path(name: str) -> str:
    """Where an event is saved, under the decklists folder"""
    day = name.rsplit("-", 3)
    year, month, rest = day[1], day[2], day[3]
    return f"{year}/{month}/{rest[:2]}/{name}.json"


def _deck(main: dict[str, int], side: dict[str, int] | None = None) -> dict[str, Any]:
    """A deck as an event's page has it"""

    def lines(cards: dict[str, int], sideboard: bool) -> list[dict[str, Any]]:
        return [
            {
                "qty": str(n),
                "sideboard": str(sideboard).lower(),
                "card_attributes": {"card_name": name, "rarity": "COMMON"},
            }
            for name, n in cards.items()
        ]

    return {
        "player": "someone",
        "main_deck": lines(main, False),
        "sideboard_deck": lines(side or {}, True),
    }


def _page(*decks: Any) -> str:
    """An event's page with these decks"""
    data = json.dumps({"description": "Challenge", "decklists": list(decks)})
    return (
        "<html><script>\n"
        f"    window.MTGO.decklists.data = {data};\n"
        "    window.MTGO.decklists.type = 'tournament';\n"
        "</script></html>"
    )


def _saved(folder: Path, name: str, *decks: dict[str, int]) -> Path:
    """An event saved before, in the shape of fbettega's archive"""
    file = folder / _path(name)
    file.parent.mkdir(parents=True, exist_ok=True)
    listed = [
        {"Mainboard": [{"CardName": c, "Count": n} for c, n in deck.items()]}
        for deck in decks
    ]
    file.write_text(json.dumps({"Decks": listed}))
    return file


class FakeMtgo:
    """mtgo.com's month pages and event pages. `events` has each event's
    page by its name, or the pages it sends in turn, the last one again
    and again."""

    def __init__(self) -> None:
        # None: listed, but its page is not found
        self.events: dict[str, str | list[str] | None] = {}
        # Months whose page lists no event, as when mtgo.com gives up
        # building it, and how many more times it does
        self.empty_months: dict[str, int] = {}
        self.calls: list[str] = []
        self.down = False

    def __call__(self, method: str, url: str, **kwargs: Any) -> str | None:
        self.calls.append(url)
        if self.down:
            raise RequestUnavailable("unexpected status 503")
        path = url.removeprefix(SITE)
        if path.startswith("decklists/"):
            month = path.removeprefix("decklists/").replace("/", "-")
            if self.empty_months.get(month, 0) > 0:
                self.empty_months[month] -= 1
                return '<ul class="decklists-list"></ul>'
            links = [
                f'<li><a href="/decklist/{name}" class="decklists-link">'
                for name in self.events
                if f"-{month}-" in name
            ]
            return f'<ul class="decklists-list">{"".join(links)}</ul>'
        if path.startswith("decklist/"):
            page = self.events.get(path.removeprefix("decklist/"))
            if isinstance(page, list):
                return page.pop(0) if len(page) > 1 else page[0]
            return page
        raise AssertionError(f"unexpected url {url}")

    def downloads(self) -> list[str]:
        prefix = f"{SITE}decklist/"
        return [
            url.removeprefix(prefix) for url in self.calls if url.startswith(prefix)
        ]

    def month_pages(self) -> list[str]:
        prefix = f"{SITE}decklists/"
        return [
            url.removeprefix(prefix) for url in self.calls if url.startswith(prefix)
        ]


def _next_run() -> None:
    """A new run, which downloads the events again"""
    decklists._updated.clear()


@pytest.fixture(autouse=True)
def _fresh_run(monkeypatch: MonkeyPatch) -> None:
    _next_run()
    # No real waits for pages to ask for again
    monkeypatch.setattr(config, "DECKLISTS_RETRY_AFTER", 0)


@pytest.fixture
def mtgo(monkeypatch: MonkeyPatch) -> FakeMtgo:
    fake = FakeMtgo()
    monkeypatch.setattr(decklists, "request_with_retries", fake)
    return fake


def test_rank_cards_counts_the_main_deck_and_sideboard_together() -> None:
    decks = [
        {"Hydroblast": 2, "Counterspell": 4},
        {"Hydroblast": 4},
        {"Counterspell": 2},
        {"Lightning Bolt": 4},
    ]
    ranked = rank_cards(decks)
    assert [(e.name, e.rank, e.percent, e.avg_copies) for e in ranked] == [
        # A tie in decks and copies goes by name
        ("Counterspell", 1, 50.0, 3.0),
        ("Hydroblast", 2, 50.0, 3.0),
        ("Lightning Bolt", 3, 25.0, 4.0),
    ]


def test_rank_cards_breaks_a_tie_by_copies() -> None:
    ranked = rank_cards([{"A": 1, "B": 4}, {"A": 1, "B": 2}])
    assert [e.name for e in ranked] == ["B", "A"]


def test_rank_cards_counts_spellings_of_one_name_as_one_card() -> None:
    ranked = rank_cards(
        [{"Lórien Revealed": 2, "Lorien Revealed": 1}, {"Lorien Revealed": 3}]
    )
    assert len(ranked) == 1
    [entry] = ranked
    assert entry.name == "Lórien Revealed"
    # Played in both decks, not counted as three
    assert entry.percent == 100.0
    assert entry.avg_copies == 3.0


def test_rank_cards_counts_a_split_card_as_one_card() -> None:
    # The archive's spelling, then Magic Online's own
    ranked = rank_cards([{"Wear // Tear": 1}, {"Wear/Tear": 2}])
    assert [(e.name, e.percent) for e in ranked] == [("Wear // Tear", 100.0)]


def test_rank_cards_of_no_decks_is_empty() -> None:
    assert rank_cards([]) == []


def _ranked(format_name: str, today: date, folder: Path) -> list[MetaEntry] | None:
    """count_meta_cards's cards, or None"""
    count = count_meta_cards(format_name, today, folder)
    return None if count is None else count.cards


def test_the_count_is_to_the_newest_day_with_an_event(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    mtgo.events = {
        _name("pauper-league", "2026-11-02"): _page(_deck({"A": 4})),
        _name("pauper-challenge", "2026-11-19"): _page(_deck({"A": 4})),
        # Of another format, and newer than any Pauper event
        _name("premodern-league", "2026-11-21"): _page(_deck({"A": 4})),
    }
    count = count_meta_cards("pauper", TODAY, tmp_path)
    assert count is not None
    assert count.decks_to == date(2026, 11, 21)


def test_a_count_of_no_decks_is_to_no_day(mtgo: FakeMtgo, tmp_path: Path) -> None:
    mtgo.events = {_name("premodern-league", "2026-11-21"): _page(_deck({"A": 4}))}
    count = count_meta_cards("pauper", TODAY, tmp_path)
    assert count is not None
    assert count.cards == []
    assert count.decks_to is None


def test_counts_the_formats_events_of_the_last_30_days(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    challenge = _name("pauper-challenge-32", "2026-11-20", 12345)
    first_day = _name("pauper-league", "2026-10-24")
    mtgo.events = {
        challenge: _page(
            _deck({"Counterspell": 4}, {"Hydroblast": 2}),
            _deck({"Counterspell": 2, "Hydroblast": 1}, {"Hydroblast": 2}),
        ),
        # The first day of the window, in the month before
        first_day: _page(_deck({"Lightning Bolt": 4})),
        # The day before the window
        _name("pauper-league", "2026-10-23"): _page(_deck({"Too Old": 4})),
        # Today: the newest day with an event, where the window ends
        _name("premodern-challenge", "2026-11-22"): _page(_deck({"Other": 4})),
        # Of a format not counted
        _name("legacy-challenge", "2026-11-20"): _page(_deck({"Legacy": 4})),
    }
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [(e.name, e.percent, e.avg_copies) for e in ranked] == [
        ("Counterspell", 66.7, 3.0),
        ("Hydroblast", 66.7, 2.5),
        ("Lightning Bolt", 33.3, 4.0),
    ]
    # The months of the 90 days to today, from 2026-08-25
    assert mtgo.month_pages() == ["2026/08", "2026/09", "2026/10", "2026/11"]
    # Every format counted, at once
    assert sorted(mtgo.downloads()) == sorted(
        [challenge, first_day, _name("premodern-challenge", "2026-11-22")]
    )
    assert (tmp_path / "2026/11/20/pauper-challenge-32-2026-11-2012345.json").exists()


def test_downloads_once_a_run(mtgo: FakeMtgo, tmp_path: Path) -> None:
    pauper = _name("pauper-league", "2026-11-22")
    modern = _name("modern-league", "2026-11-22")
    mtgo.events = {
        pauper: _page(_deck({"A": 4})),
        modern: _page(_deck({"B": 4})),
    }
    count_meta_cards("pauper", TODAY, tmp_path)
    calls = len(mtgo.calls)
    count = count_meta_cards("modern", TODAY, tmp_path)
    assert len(mtgo.calls) == calls
    # Today's events, downloaded once, though they are downloaded again
    # on every run
    assert sorted(mtgo.downloads()) == sorted([pauper, modern])
    assert count is not None
    assert [e.name for e in count.cards] == ["B"]


def test_modern_is_not_premodern(mtgo: FakeMtgo, tmp_path: Path) -> None:
    mtgo.events = {
        _name("premodern-challenge", "2026-11-20"): _page(_deck({"Premodern": 4})),
        _name("modern-challenge", "2026-11-20"): _page(_deck({"Modern Card": 4})),
    }
    ranked = _ranked("modern", TODAY, tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["Modern Card"]


def test_downloads_only_new_events(mtgo: FakeMtgo, tmp_path: Path) -> None:
    first = _name("pauper-a", "2026-11-18")
    mtgo.events = {first: _page(_deck({"A": 4}))}
    count_meta_cards("pauper", TODAY, tmp_path)
    second = _name("pauper-b", "2026-11-19")
    mtgo.events[second] = _page(_deck({"B": 4}))
    mtgo.calls.clear()
    _next_run()

    ranked = _ranked("pauper", TODAY, tmp_path)
    assert mtgo.downloads() == [second]
    assert ranked is not None
    assert sorted(e.name for e in ranked) == ["A", "B"]


def test_downloads_todays_and_yesterdays_events_again(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    today = _name("pauper-league", "2026-11-22")
    yesterday = _name("pauper-league", "2026-11-21")
    older = _name("pauper-league", "2026-11-20")
    mtgo.events = {
        today: _page(_deck({"A": 4})),
        yesterday: _page(_deck({"B": 4})),
        older: _page(_deck({"C": 4})),
    }
    count_meta_cards("pauper", TODAY, tmp_path)
    # Today's League has another player 5-0 since
    mtgo.events[today] = _page(_deck({"A": 4}), _deck({"D": 4}))
    mtgo.calls.clear()
    _next_run()

    ranked = _ranked("pauper", TODAY, tmp_path)
    assert sorted(mtgo.downloads()) == sorted([today, yesterday])
    assert ranked is not None
    assert sorted(e.name for e in ranked) == ["A", "B", "C", "D"]


def test_deletes_the_days_before_the_window(mtgo: FakeMtgo, tmp_path: Path) -> None:
    mtgo.events = {_name("pauper-a", "2026-11-22"): _page(_deck({"A": 4}))}
    old = _saved(tmp_path, _name("modern-a", "2026-09-30"), {"A": 4})
    kept = _saved(tmp_path, _name("modern-b", "2026-10-24"), {"B": 4})

    count_meta_cards("pauper", TODAY, tmp_path)
    assert not old.exists()
    assert not (tmp_path / "2026" / "09").exists()
    assert kept.exists()


def test_still_gives_30_days_of_decks_when_mtgo_posts_none(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    mtgo.events = {
        # The newest day with an event, 10 days before today
        _name("pauper-challenge", "2026-11-12"): _page(_deck({"New": 4})),
        # The first day of the 30 that end on it
        _name("pauper-league", "2026-10-14"): _page(_deck({"Old": 4})),
        _name("pauper-league", "2026-10-13"): _page(_deck({"Too Old": 4})),
    }
    count = count_meta_cards("pauper", TODAY, tmp_path)
    assert count is not None
    assert sorted(e.name for e in count.cards) == ["New", "Old"]
    assert count.decks_to == date(2026, 11, 12)


def test_counts_saved_events_of_a_month_whose_page_lists_none(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    mtgo.events = {_name("pauper-league", "2026-12-13"): _page(_deck({"New": 4}))}
    # Saved from fbettega's archive; November's page keeps timing out
    mtgo.events[_name("pauper-league", "2026-11-20")] = _page(_deck({"Old": 4}))
    mtgo.empty_months = {"2026-11": 99}
    _saved(tmp_path, _name("pauper-league", "2026-11-20"), {"Old": 4})

    ranked = _ranked("pauper", date(2026, 12, 14), tmp_path)
    assert ranked is not None
    assert sorted(e.name for e in ranked) == ["New", "Old"]


def test_asks_again_for_a_month_listing_no_event(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    league = _name("pauper-league", "2026-11-20")
    mtgo.events = {league: _page(_deck({"A": 4}))}
    # mtgo.com gave up building it twice
    mtgo.empty_months = {"2026-11": 2}
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]
    assert mtgo.month_pages().count("2026/11") == 3
    # Of the months of the lookback, only those of the days counted
    assert mtgo.month_pages().count("2026/09") == 1


def test_the_saved_events_hold_the_days_when_mtgo_lists_none_as_new(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    # Listed: an event 73 days before today, outside the counted days
    mtgo.events = {_name("pauper-league", "2026-09-10"): _page(_deck({"Old": 4}))}
    _saved(tmp_path, _name("pauper-league", "2026-11-12"), {"Saved": 4})
    count = count_meta_cards("pauper", TODAY, tmp_path)
    assert count is not None
    assert [e.name for e in count.cards] == ["Saved"]
    assert count.decks_to == date(2026, 11, 12)
    assert mtgo.downloads() == []


def test_the_days_counted_stop_when_no_event_page_can_be_read(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    # Listed up to today, but every page sent is the list of events
    mtgo.events = {
        _name("pauper-league", "2026-11-22"): GAVE_UP,
        _name("pauper-league", "2026-11-21"): GAVE_UP,
    }
    _saved(tmp_path, _name("pauper-league", "2026-11-12"), {"Saved": 4})
    _saved(tmp_path, _name("pauper-league", "2026-10-14"), {"Oldest": 4})
    count = count_meta_cards("pauper", TODAY, tmp_path)
    assert count is not None
    assert sorted(e.name for e in count.cards) == ["Oldest", "Saved"]
    assert count.decks_to == date(2026, 11, 12)


def test_none_when_mtgo_cant_be_reached(mtgo: FakeMtgo, tmp_path: Path) -> None:
    mtgo.events = {_name("pauper-a", "2026-11-20"): _page(_deck({"A": 4}))}
    mtgo.down = True
    assert count_meta_cards("pauper", TODAY, tmp_path) is None


def test_none_when_mtgo_lists_no_event(
    mtgo: FakeMtgo, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    _saved(tmp_path, _name("pauper-league", "2026-11-20"), {"A": 4})
    assert count_meta_cards("pauper", TODAY, tmp_path) is None
    assert "its pages may have changed" in caplog.text


def test_a_month_with_no_page_has_no_events(
    mtgo: FakeMtgo, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    mtgo.events = {_name("pauper-a", "2026-12-31"): _page(_deck({"A": 4}))}

    def no_january(method: str, url: str, **kwargs: Any) -> str | None:
        return None if url.endswith("decklists/2027/01") else mtgo(method, url)

    monkeypatch.setattr(decklists, "request_with_retries", no_january)
    ranked = _ranked("pauper", date(2027, 1, 1), tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]


def test_leaves_out_an_event_with_no_day_in_its_name(
    mtgo: FakeMtgo, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    mtgo.events = {
        _name("pauper-a", "2026-11-20"): _page(_deck({"A": 4})),
        "pauper-2026-11-special": _page(_deck({"B": 4})),
    }
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]
    assert "with no day in the name, such as pauper-2026-11-special" in caplog.text


def test_asks_again_for_an_event_mtgo_gave_up_on(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    league = _name("pauper-league", "2026-11-20")
    mtgo.events = {league: [GAVE_UP, _page(_deck({"A": 4}))]}
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert mtgo.downloads() == [league, league]
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]


def test_an_event_with_no_decks_yet_is_tried_again_next_run(
    mtgo: FakeMtgo, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    league = _name("pauper-league", "2026-11-18")
    other = _name("pauper-challenge", "2026-11-18")
    mtgo.events = {league: GAVE_UP, other: _page(_deck({"A": 4}))}
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]
    assert f"Leaving out {_path(league)} for now" in caplog.text
    assert not (tmp_path / _path(league)).exists()

    mtgo.events[league] = _page(_deck({"B": 4}))
    mtgo.calls.clear()
    _next_run()
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert mtgo.downloads() == [league]
    assert ranked is not None
    assert sorted(e.name for e in ranked) == ["A", "B"]


def test_a_failed_download_keeps_the_copy_saved_before(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    today = _name("pauper-league", "2026-11-22")
    mtgo.events = {today: _page(_deck({"A": 4}))}
    count_meta_cards("pauper", TODAY, tmp_path)
    mtgo.events[today] = GAVE_UP
    _next_run()

    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]


def test_an_event_mtgo_no_longer_has_is_left_out(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    mtgo.events = {
        _name("pauper-a", "2026-11-20"): _page(_deck({"A": 4})),
        # Listed, but its page is not found
        _name("pauper-b", "2026-11-20"): None,
    }
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [e.name for e in ranked] == ["A"]


def test_saves_an_events_decks_in_the_archives_shape(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    challenge = _name("pauper-challenge", "2026-11-20")
    mtgo.events = {challenge: _page(_deck({"Wear/Tear": 2}, {"Hydroblast": 3}))}
    count_meta_cards("pauper", TODAY, tmp_path)
    saved = json.loads((tmp_path / _path(challenge)).read_text())
    assert saved == {
        "Decks": [
            {
                "Mainboard": [{"CardName": "Wear/Tear", "Count": 2}],
                "Sideboard": [{"CardName": "Hydroblast", "Count": 3}],
            }
        ]
    }


def test_leaves_out_decks_and_card_lines_of_the_wrong_shape(
    mtgo: FakeMtgo, tmp_path: Path
) -> None:
    good = _deck({"A": 4})
    odd_lines = {
        "main_deck": [
            {"qty": "2", "card_attributes": {"card_name": "B"}},
            {"qty": "two", "card_attributes": {"card_name": "Text Count"}},
            {"qty": "²", "card_attributes": {"card_name": "Superscript Count"}},
            {"qty": True, "card_attributes": {"card_name": "Bool Count"}},
            {"qty": "0", "card_attributes": {"card_name": "No Copies"}},
            {"qty": "1", "card_attributes": {"card_name": "  "}},
            {"qty": "1", "card_attributes": "not attributes"},
            {"qty": "1"},
            "not a line",
        ],
        "sideboard_deck": None,
    }
    mtgo.events = {
        _name("pauper-a", "2026-11-20"): _page(
            good, odd_lines, "not a deck", {"main_deck": []}
        ),
        # A Challenge's standings, before its decks
        _name("pauper-b", "2026-11-20"): _page().replace(
            '"decklists": []', '"standings": []'
        ),
        _name("pauper-c", "2026-11-20"): ("window.MTGO.decklists.data = {not json};"),
    }
    ranked = _ranked("pauper", TODAY, tmp_path)
    assert ranked is not None
    assert [(e.name, e.percent) for e in ranked] == [("A", 50.0), ("B", 50.0)]


def test_asks_mtgo_with_the_projects_name(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    sent: list[dict[str, Any]] = []
    fake = FakeMtgo()
    fake.events = {_name("pauper-a", "2026-11-20"): _page(_deck({"A": 4}))}

    def spy(method: str, url: str, **kwargs: Any) -> str | None:
        sent.append(kwargs)
        return fake(method, url, **kwargs)

    monkeypatch.setattr(decklists, "request_with_retries", spy)
    count_meta_cards("pauper", TODAY, tmp_path)
    assert sent
    for kwargs in sent:
        assert kwargs["headers"] == config.DECKLISTS_HEADERS
        assert kwargs["min_delay"] == config.DECKLISTS_PAUSE
