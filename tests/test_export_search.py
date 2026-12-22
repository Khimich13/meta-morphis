import json
from pathlib import Path
from typing import Any

from meta_morphis.export_card import ExportCard, Played, build_card
from meta_morphis.export_search import (
    SearchFile,
    SearchRow,
    also_named,
    build_search,
    search_row,
    search_sets,
    write_search,
)
from meta_morphis.models.card import Card, PrintedIn
from tests.cards import _raw

BLB = PrintedIn("blb", "Bloomburrow", "2024-08-02", main=True, rarities="rm")
M10 = PrintedIn("m10", "Magic 2010", "2009-07-17", main=True, rarities="c")


def _card(
    name: str, oracle_id: str, printed_in: list[PrintedIn] | None = None, **extra: Any
) -> Card:
    card = Card.from_raw(
        _raw(name, oracle_id=oracle_id, **{"type_line": "Instant", **extra})
    )
    card.printed_in = printed_in or []
    return card


def _built(card: Card) -> ExportCard:
    played = {"modern": {"lorien": Played(12, 30.1)}}
    built = build_card(card, played=played)
    assert built is not None
    return built


def _search(*cards: Card) -> SearchFile:
    """The search file of these cards, as the export builds it"""
    by_id = {card.oracle_id or "": card for card in cards}
    return build_search([_built(card) for card in cards], by_id)


def test_a_row_is_what_the_card_has_for_filters() -> None:
    card = _card("Lórien Revealed", "lorien", [BLB, M10], colors=["U"], cmc=5.0)
    assert search_row(_built(card), card) == SearchRow(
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
        printed_in=["blb", "m10"],
        rarities=["rm", "c"],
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
    card = _card("Summon: Shiva", "shiva")
    assert search_row(_built(card), card).also_named == ["Shiva"]


def test_the_search_file_has_every_exported_card_by_name() -> None:
    data = _search(_card("Ponder", "ponder"), _card("Lightning Bolt", "bolt"))
    assert [row.name for row in data["cards"]] == ["Lightning Bolt", "Ponder"]


def test_the_search_file_has_every_set_a_card_was_printed_in_newest_first() -> None:
    data = _search(
        _card("Lightning Bolt", "bolt", [M10]),
        _card("Ponder", "ponder", [BLB, M10]),
    )
    assert data["sets"] == [
        {"code": "blb", "name": "Bloomburrow"},
        {"code": "m10", "name": "Magic 2010"},
    ]


def test_a_set_is_as_old_as_the_day_most_of_its_cards_came_out() -> None:
    # Secret Lair: a drop of two cards in 2019, of three in 2024. Bloomburrow
    # Commander came out in between, but it is older than most of Secret
    # Lair's cards.
    sld = [
        PrintedIn("sld", "Secret Lair Drop", day, main=False, rarities="c")
        for day in ["2019-12-02"] * 2 + ["2024-10-01"] * 3
    ]
    blc = PrintedIn(
        "blc", "Bloomburrow Commander", "2024-08-02", main=False, rarities="c"
    )
    assert [each["code"] for each in search_sets([blc, *sld])] == ["sld", "blc"]


def test_sets_of_the_same_day_are_from_a_to_z() -> None:
    a = PrintedIn("aaa", "Alpha Set", "2024-08-02", main=False, rarities="c")
    b = PrintedIn("bbb", "Beta Set", "2024-08-02", main=False, rarities="c")
    assert [each["code"] for each in search_sets([b, a])] == ["aaa", "bbb"]


def test_the_regular_sets_come_first_each_kind_newest_first() -> None:
    commander = PrintedIn(
        "blc", "Bloomburrow Commander", "2024-08-02", main=False, rarities="c"
    )
    masters = PrintedIn("2xm", "Double Masters", "2020-08-07", main=False, rarities="c")
    assert [each["code"] for each in search_sets([masters, M10, commander, BLB])] == [
        "blb",
        "m10",
        "blc",
        "2xm",
    ]


def test_the_search_file_has_a_card_a_line(tmp_path: Path) -> None:
    bolt = _card("Lightning Bolt", "bolt", [M10], colors=["R"], edhrec_rank=5)
    lorien = _card("Lórien Revealed", "lorien", colors=["U"], cmc=5.0)

    path = write_search(_search(bolt, lorien), tmp_path)

    assert path == tmp_path / "search.json"
    text = path.read_text(encoding="utf-8")
    assert text.splitlines() == [
        '{"sets": [{"code":"m10","name":"Magic 2010"}],',
        '"cards": [',
        '["bolt","Lightning Bolt","R",1,"Instant",[],null,5,{},[],["m10"],["c"]],',
        '["lorien","Lórien Revealed","U",5,"Instant",[],null,null,'
        + '{"modern":[12,30.1]},[],[],[]]',
        "]}",
    ]
    assert json.loads(text) == {
        "sets": [{"code": "m10", "name": "Magic 2010"}],
        "cards": [
            [
                "bolt",
                "Lightning Bolt",
                "R",
                1,
                "Instant",
                [],
                None,
                5,
                {},
                [],
                ["m10"],
                ["c"],
            ],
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
                [],
                [],
            ],
        ],
    }
