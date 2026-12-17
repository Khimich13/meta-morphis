import json
from pathlib import Path
from typing import Any

from meta_morphis.export_card import ExportCard, Played, build_card
from meta_morphis.export_search import (
    SearchRow,
    also_named,
    build_search,
    search_row,
    write_search,
)
from meta_morphis.models.card import Card
from tests.cards import _raw


def _built(name: str, oracle_id: str, **extra: Any) -> ExportCard:
    card = Card.from_raw(
        _raw(name, oracle_id=oracle_id, **{"type_line": "Instant", **extra})
    )
    played = {"modern": {"lorien": Played(12, 30.1)}}
    built = build_card(card, played=played)
    assert built is not None
    return built


def test_a_row_is_what_the_card_has_for_filters() -> None:
    built = _built("Lórien Revealed", "lorien", colors=["U"], cmc=5.0)
    assert search_row(built) == SearchRow(
        oracle_id="lorien",
        name="Lórien Revealed",
        colors="U",
        mana_value=5,
        type_line="Instant",
        legal_in=[],
        first_printed=None,
        edhrec_rank=None,
        played={"modern": Played(12, 30.1)},
        also_named=[],
    )


def test_a_summon_is_also_named_without_summon() -> None:
    assert also_named("Summon: Bahamut") == ["Bahamut"]
    assert also_named("Crystal Fragments // Summon: Alexander") == [
        "Crystal Fragments // Alexander"
    ]


def test_a_name_shortened_in_the_app_is_also_named_as_scryfall_names_it() -> None:
    assert also_named("Esper Origins // Esper Maduin") == [
        "Esper Origins // Summon: Esper Maduin"
    ]


def test_most_cards_have_no_other_name() -> None:
    assert also_named("Lightning Bolt") == []
    assert also_named("Brazen Borrower // Petty Theft") == []
    # Only "Summon:" is left out, not another word before a colon
    assert also_named("Circle of Protection: Red") == []


def test_a_row_has_the_other_names() -> None:
    built = _built("Summon: Shiva", "shiva")
    assert search_row(built).also_named == ["Shiva"]


def test_the_search_file_has_every_exported_card_by_name() -> None:
    data = build_search([_built("Ponder", "ponder"), _built("Lightning Bolt", "bolt")])
    assert [row.name for row in data["cards"]] == ["Lightning Bolt", "Ponder"]


def test_the_search_file_has_a_card_a_line(tmp_path: Path) -> None:
    bolt = _built("Lightning Bolt", "bolt", colors=["R"], edhrec_rank=5)
    lorien = _built("Lórien Revealed", "lorien", colors=["U"], cmc=5.0)

    path = write_search(build_search([bolt, lorien]), tmp_path)

    assert path == tmp_path / "search.json"
    text = path.read_text(encoding="utf-8")
    assert text.splitlines() == [
        '{"cards": [',
        '["bolt","Lightning Bolt","R",1,"Instant",[],null,5,{},[]],',
        '["lorien","Lórien Revealed","U",5,"Instant",[],null,null,'
        + '{"modern":[12,30.1]},[]]',
        "]}",
    ]
    assert json.loads(text) == {
        "cards": [
            ["bolt", "Lightning Bolt", "R", 1, "Instant", [], None, 5, {}, []],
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
                [],
            ],
        ]
    }
