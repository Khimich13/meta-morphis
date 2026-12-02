import json
from pathlib import Path
from typing import Any

import pytest

from meta_morphis.export_card import ExportCard, build_card
from meta_morphis.export_search import (
    Played,
    SearchRow,
    build_search,
    played_cards,
    search_row,
    write_search,
)
from meta_morphis.meta.saved_count import SavedCount
from meta_morphis.models.card import Card
from meta_morphis.models.meta import MetaEntry
from meta_morphis.utils.text import normalize_name
from tests.cards import _raw


def _card(name: str, oracle_id: str = "oid", **extra: Any) -> Card:
    return Card.from_raw(
        _raw(name, oracle_id=oracle_id, **{"cmc": 1.0, "type_line": "Instant", **extra})
    )


def _built(card: Card) -> ExportCard:
    built = build_card(card)
    assert built is not None
    return built


def _count(*entries: MetaEntry) -> SavedCount:
    return SavedCount(counted_at=0, decks_to=None, cards=list(entries))


def test_played_cards_takes_every_card_of_each_count() -> None:
    bolt = _card("Lightning Bolt", "bolt")
    ponder = _card("Ponder", "ponder")
    cards = {normalize_name(c.name): c for c in (bolt, ponder)}
    counts = {
        "pauper": _count(
            MetaEntry("Lightning Bolt", rank=1, percent=60.2),
            # No card of that name: its place is kept, not given to the next
            MetaEntry("Lightnig Bolt", rank=2, percent=10.0),
            MetaEntry("Ponder", rank=3, percent=5.5),
        ),
        # Ranked by EDHREC, its rank EDHREC's own and no share of decks
        "commander": _count(MetaEntry("Ponder", rank=140)),
    }
    assert played_cards(counts, cards) == {
        "pauper": {"bolt": Played(1, 60.2), "ponder": Played(3, 5.5)},
        "commander": {"ponder": Played(1, None)},
    }


def test_a_card_two_names_lead_to_keeps_the_first() -> None:
    # Its own name, and the one Magic Online sells it under
    card = _card("Peter Parker", "peter")
    cards = {"peter parker": card, "surris, spidersilk innovator": card}
    counts = {
        "standard": _count(
            MetaEntry("Surris, Spidersilk Innovator", percent=20.0),
            MetaEntry("Peter Parker", percent=3.0),
        )
    }
    assert played_cards(counts, cards) == {"standard": {"peter": Played(1, 20.0)}}


def test_a_row_has_what_filters_pick_cards_by() -> None:
    card = _card(
        "Fire // Ice",
        "fire",
        # As Scryfall gives them, not in WUBRG order
        colors=["R", "U"],
        cmc=4.0,
        type_line="Instant // Instant",
        card_faces=[
            {"name": "Fire", "type_line": "Instant", "mana_cost": "{1}{R}"},
            {"name": "Ice", "type_line": "Instant", "mana_cost": "{1}{U}"},
        ],
        legalities={
            "standard": "not_legal",
            "commander": "legal",
            "pauper": "banned",
            "modern": "legal",
            "vintage": "legal",
        },
        edhrec_rank=1234,
    )
    card.first_printed = "2001-06-04"
    played = {"modern": {"fire": Played(40, 2.5)}, "pioneer": {"other": Played(1, 9)}}

    assert search_row(_built(card), card, played) == SearchRow(
        oracle_id="fire",
        name="Fire // Ice",
        colors="UR",
        mana_value=4,
        # The front's
        type_line="Instant",
        # Only those the app teaches, in their order
        legal_in=["modern", "commander"],
        first_printed="2001-06-04",
        edhrec_rank=1234,
        played={"modern": Played(40, 2.5)},
    )


def test_a_double_faced_cards_row_is_its_fronts() -> None:
    card = Card.from_raw(
        {
            **_raw("Westvale Abbey // Ormendahl, Profane Prince", oracle_id="abbey"),
            "layout": "transform",
            "cmc": 0.0,
            "card_faces": [
                {"name": "Westvale Abbey", "type_line": "Land", "colors": []},
                {
                    "name": "Ormendahl, Profane Prince",
                    "type_line": "Legendary Creature — Demon",
                    "colors": ["B"],
                },
            ],
        }
    )
    row = search_row(_built(card), card, {})
    assert row is not None
    assert (row.colors, row.mana_value, row.type_line) == ("", 0, "Land")


def test_a_row_may_lack_what_scryfall_lacks() -> None:
    card = _card("New Card", "new")
    row = search_row(_built(card), card, {})
    assert row is not None
    # Not read with every card's printings, nor ranked by EDHREC, nor
    # legal or played anywhere
    assert (row.first_printed, row.edhrec_rank, row.legal_in, row.played) == (
        None,
        None,
        [],
        {},
    )


def test_the_search_file_has_every_exported_card_by_name(
    caplog: pytest.LogCaptureFixture,
) -> None:
    ponder = _card("Ponder", "ponder")
    bolt = _card("Lightning Bolt", "bolt")
    broken = Card.from_raw(_raw("No Cost", oracle_id="broken", type_line="Instant"))
    cards = {c.oracle_id or "": c for c in (ponder, bolt, broken)}

    data = build_search([_built(c) for c in cards.values()], cards, {})

    assert [row.name for row in data["cards"]] == ["Lightning Bolt", "Ponder"]
    assert "Leaving 1 card with no mana value out of the search file: No Cost" in (
        caplog.text
    )


def test_the_search_file_has_a_card_a_line(tmp_path: Path) -> None:
    bolt = _card("Lightning Bolt", "bolt", colors=["R"], edhrec_rank=5)
    lorien = _card("Lórien Revealed", "lorien", colors=["U"], cmc=5.0)
    played = {"modern": {"lorien": Played(12, 30.1)}}
    data = build_search(
        [_built(bolt), _built(lorien)],
        {"bolt": bolt, "lorien": lorien},
        played,
    )

    path = write_search(data, tmp_path)

    assert path == tmp_path / "search.json"
    text = path.read_text(encoding="utf-8")
    assert text.splitlines() == [
        '{"cards": [',
        '["bolt","Lightning Bolt","R",1,"Instant",[],null,5,{}],',
        '["lorien","Lórien Revealed","U",5,"Instant",[],null,null,'
        + '{"modern":[12,30.1]}]',
        "]}",
    ]
    assert json.loads(text) == {
        "cards": [
            ["bolt", "Lightning Bolt", "R", 1, "Instant", [], None, 5, {}],
            [
                "lorien",
                "Lórien Revealed",
                "U",
                5,
                "Instant",
                [],
                None,
                None,
                {"modern": [12, 30.1]},
            ],
        ]
    }
