import gzip
import io
import json
import logging
from collections.abc import Callable
from dataclasses import asdict
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from PIL import Image, ImageDraw
from pytest import MonkeyPatch

from meta_morphis import config, name_in_text
from meta_morphis.export import (
    _bulk_file_is_old,
    _decks_are_old,
    _scryfall_has_changed,
    build_every_card,
    build_export,
    buttons_by_guess,
    export_all,
    export_every_card,
    export_format,
    is_basic_land,
    list_changes,
    measure_new_symbols,
    pick_cards,
    played_cards,
    read_new_pictures,
    report_left_out,
    sides_to_read,
    without_art_box,
)
from meta_morphis.export_card import (
    ExportCard,
    Played,
    PlayedCards,
    build_card,
    image_urls,
)
from meta_morphis.meta.saved_count import SavedCount
from meta_morphis.models.card import Card
from meta_morphis.models.meta import MetaEntry
from meta_morphis.name_in_text import READER_VERSION, NameInText, ReadText
from meta_morphis.set_symbols import SetSymbols
from meta_morphis.utils.text import normalize_name
from tests.cards import _english, _raw, _ReadAs, _typed

# 2026-10-17T19:18:03Z, as Unix time
FETCHED = 1792264683


def _list_fetched(
    monkeypatch: MonkeyPatch, meta: list[MetaEntry], now: int = FETCHED + 60
) -> SavedCount:
    """The format's count of these cards, made at FETCHED to the decks of
    the day before; it is `now`"""
    monkeypatch.setattr("meta_morphis.export.time.time", lambda: now)
    return SavedCount(counted_at=FETCHED, decks_to="2026-10-16", cards=meta)


def _symbol_picture(
    symbol: tuple[int, int] | None = (420, 450), text_to: int = 200
) -> bytes:
    """A modern frame's type line, 488 by 680: a light bar, dark text from
    the line's start to `text_to`, and a set symbol from and to the
    columns given - both drawn as thin upright strokes, as print is all
    edges"""
    image = Image.new("L", (488, 680), 200)
    draw = ImageDraw.Draw(image)
    for x in range(40, text_to, 4):
        draw.rectangle([x, 392, x + 1, 410], fill=20)
    if symbol:
        for x in range(symbol[0], symbol[1], 4):
            draw.rectangle([x, 390, x + 1, 412], fill=20)
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def test_new_sets_symbols_are_measured_on_the_shortest_type_line(
    monkeypatch: MonkeyPatch,
) -> None:
    short = _typed("Ravager", "Creature — Ox")
    long = _typed("Ancient Ravager", "Legendary Creature — Human Soldier")
    pictures = {
        image_urls(short)[0]: _symbol_picture(),
        image_urls(long)[0]: _symbol_picture(text_to=410),
    }
    asked: list[str] = []

    def download(url: str) -> bytes | None:
        asked.append(url)
        return pictures.get(url)

    monkeypatch.setattr(name_in_text, "_download", download)
    for card in (short, long):
        card.raw["set"] = "new"
    measured = measure_new_symbols([long, short], {"old": 0.85})
    assert measured == {"old": 0.85, "new": round(420 / 488, 4)}
    assert asked == [image_urls(short)[0]]


def test_a_set_is_never_measured_on_a_special_or_joke_printing(
    monkeypatch: MonkeyPatch,
) -> None:
    # The shortest type line, but borderless: its symbol may sit elsewhere
    borderless = _typed("Ravager", "Creature — Ox", border_color="borderless")
    joke = _typed("Clown", "Creature — Clown", set_type="funny")
    regular = _typed("Ancient Ravager", "Legendary Creature — Human Soldier")
    asked: list[str] = []

    def download(url: str) -> bytes | None:
        asked.append(url)
        return _symbol_picture()

    monkeypatch.setattr(name_in_text, "_download", download)
    measured = measure_new_symbols([borderless, joke, regular], {})
    assert measured == {"tst": round(420 / 488, 4)}
    assert asked == [image_urls(regular)[0]]


def test_a_set_not_measured_on_any_card_is_left_out(monkeypatch: MonkeyPatch) -> None:
    # No symbol on the first; the text runs up to it on the second
    cards = [_typed("Ravager", "Creature — Ox"), _typed("Pillager", "Creature — Orc")]
    pictures = iter([_symbol_picture(symbol=None), _symbol_picture(text_to=410)])
    monkeypatch.setattr(name_in_text, "_download", lambda url: next(pictures))
    assert measure_new_symbols(cards, {}) == {"tst": None}


def test_a_set_whose_picture_cant_be_downloaded_is_tried_next_time(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(name_in_text, "_download", lambda url: None)
    assert measure_new_symbols([_typed("Ravager", "Creature — Ox")], {}) == {}


def test_build_export_keeps_the_order_and_skips_unusable_cards() -> None:
    cards = [
        Card.from_raw(_raw("Pyroblast", oracle_id="p")),
        Card.from_raw({"id": "2", "oracle_id": "x", "name": "No Picture"}),
        Card.from_raw(_raw("Hydroblast", oracle_id="h")),
    ]
    data = build_export("pauper", cards, "2026-10-16")
    assert data["format"] == "pauper"
    # The most played first, as the count has them
    assert [c["name"] for c in data["cards"]] == ["Pyroblast", "Hydroblast"]


# Two names on the list can lead to one card, e.g. after a rename
def test_build_export_keeps_one_copy_of_each_card(
    caplog: pytest.LogCaptureFixture,
) -> None:
    cards = [
        # Unusable, so it doesn't stop the usable copy after it
        Card.from_raw(
            _raw(
                "Mixed",
                oracle_id="m",
                image_uris={
                    "grid": "grid/id-Mixed.webp",
                    "art": "art/another-printing.webp",
                },
            )
        ),
        Card.from_raw(_raw("New Name", oracle_id="n")),
        Card.from_raw(_raw("Old Name", oracle_id="n")),
        Card.from_raw(_raw("Mixed Fixed", oracle_id="m")),
    ]
    data = build_export("pauper", cards, "2026-10-16")
    assert [c["name"] for c in data["cards"]] == ["New Name", "Mixed Fixed"]
    assert "Leaving out 'Old Name' - the same card as 'New Name'" in caplog.text


def _every(*names_and_ids: tuple[str, str], **extra: Any) -> list[Card]:
    return [
        Card.from_raw(_raw(name, oracle_id=oracle_id, **extra))
        for name, oracle_id in names_and_ids
    ]


def test_every_card_goes_in_the_file_of_its_oracle_ids_start() -> None:
    cards = _every(
        ("Pyroblast", "a1-p"), ("Hydroblast", "a1-h"), ("Counterspell", "07-c")
    )
    files = build_every_card(cards)
    assert {key: [c["name"] for c in cards] for key, cards in files.items()} == {
        "07": ["Counterspell"],
        "a1": ["Hydroblast", "Pyroblast"],
    }
    # In order, so the files don't reshuffle between runs
    assert list(files) == ["07", "a1"]


def test_every_card_leaves_out_what_the_lists_leave_out(
    caplog: pytest.LogCaptureFixture,
) -> None:
    cards = [
        *_every(("Island", "00-i"), type_line="Basic Land — Island"),
        Card.from_raw({"id": "2", "oracle_id": "00-x", "name": "No Picture"}),
        # Not made into a file name
        *_every(("Odd Id", "../x")),
        *_every(("Counterspell", "00-c")),
    ]
    files = build_every_card(cards)
    assert [c["name"] for c in files["00"]] == ["Counterspell"]
    assert list(files) == ["00"]
    assert "Leaving out 2 cards with no oracle id" in caplog.text
    assert "No Picture, Odd Id" in caplog.text


def test_every_card_leaves_out_a_name_of_two_cards(
    caplog: pytest.LogCaptureFixture,
) -> None:
    cards = _every(("Twin", "00-a"), ("twin", "01-b"), ("Single", "02-c"))
    assert list(build_every_card(cards)) == ["02"]
    assert "Leaving out 'Twin' - 2 cards have that name" in caplog.text


def test_every_card_reports_the_upright_ones_without_an_art_box(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    cards = [
        *_every(("Counterspell", "00-c"), type_line="Instant"),
        *_every(
            ("Amarant Coral", "01-a"),
            frame_effects=["showcase"],
            type_line="Creature",
        ),
        # Sideways: its buttons go by the sideways art box
        *_every(
            ("Invasion of Ergamon", "02-i"),
            layout="transform",
            type_line="Battle — Siege",
            image_status="highres_scan",
            card_faces=[
                {"name": "Invasion of Ergamon", "type_line": "Battle — Siege"},
                {"name": "Truga Cliffcharger", "type_line": "Creature — Rhino"},
            ],
        ),
    ]
    files = build_every_card(cards)
    assert files["00"][0]["art_box"] is not None
    assert "No art box on 1 card shown upright (#90):" in caplog.text
    assert "- 1: normal, 2015 frame, showcase (Amarant Coral)" in caplog.text
    assert "Invasion of Ergamon" not in caplog.text


# A battle's front is printed sideways: its upright back places its
# buttons by its own box
def test_a_battle_places_its_buttons_by_its_backs_box() -> None:
    [built] = build_every_card(
        [
            Card.from_raw(
                {
                    **_raw("Invasion of Ergamon // Truga Cliffcharger", "02-i"),
                    "image_uris": None,
                    "layout": "transform",
                    "type_line": "Battle — Siege // Creature — Rhino",
                    "card_faces": [
                        {
                            "name": "Invasion of Ergamon",
                            "type_line": "Battle — Siege",
                            "image_uris": {
                                "grid": "front/id-Invasion of Ergamon // Truga Cliffcharger.webp",
                                "art": "art/front/id-Invasion of Ergamon // Truga Cliffcharger.webp",
                            },
                        },
                        {
                            "name": "Truga Cliffcharger",
                            "type_line": "Creature — Rhino",
                            "image_uris": {
                                "grid": "back/id-Invasion of Ergamon // Truga Cliffcharger.webp",
                                "art": "art/back/id-Invasion of Ergamon // Truga Cliffcharger.webp",
                            },
                        },
                    ],
                }
            )
        ]
    ).values()
    battle = built[0]
    assert battle["horizontal"] == [True, False]
    assert battle["art_box"] is None
    assert battle["back"] is not None
    assert not buttons_by_guess(battle)
    no_back_box: ExportCard = {**battle, "back": {**battle["back"], "art_box": None}}
    assert buttons_by_guess(no_back_box)
    # A back without a box of its own goes by the front's
    assert not buttons_by_guess({**no_back_box, "art_box": [0.079, 0.114, 0.84, 0.44]})


def test_cards_without_an_art_box_are_counted_by_kind() -> None:
    borderless = _every(
        ("Abrade", "01-a"),
        ("Brainstorm", "01-b"),
        ("Counterspell", "01-c"),
        ("Duress", "01-d"),
        border_color="borderless",
        type_line="Creature",
    )
    attraction = _every(
        ("Information Booth", "03-i"),
        set_type="funny",
        border_color="black",
        type_line="Artifact — Attraction",
    )
    future = _every(("Arcanum Wings", "04-a"), frame="future", type_line="Instant")
    extended = _every(
        ("Melek, Reforged Researcher", "05-m"),
        frame_effects=["extendedart"],
        promo=True,
        type_line="Legendary Creature — Weird Detective",
    )
    assert without_art_box([*future, *attraction, *borderless, *extended]) == [
        "No art box on 7 cards shown upright (#90):",
        "- 4: normal, 2015 frame, borderless (Abrade; Brainstorm; Counterspell; ...)",
        "- 1: normal, 2015 frame, extendedart, promo (Melek, Reforged Researcher)",
        "- 1: normal, 2015 frame, joke, Attraction (Information Booth)",
        "- 1: normal, future frame (Arcanum Wings)",
    ]
    assert without_art_box([]) == []


def test_every_card_is_asked_by_the_readings_given() -> None:
    # A name in its text box, covered where the reading found it
    cards = _every(
        ("Masticore", "00-m"),
        type_line="Artifact Creature — Masticore",
        oracle_text="Masticore deals 1 damage to target creature.",
        lang="en",
    )
    assert build_every_card(cards)["00"][0]["name_box"] is None
    read = _ReadAs([[0.1, 0.7, 0.2, 0.03]])
    built = build_every_card(cards, read)["00"][0]
    assert built["name_text_boxes"] == [[0.1, 0.7, 0.2, 0.03]]


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def test_export_every_card_writes_each_file(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "EXPORT_MIN_EVERY_CARD", 3)
    # From an earlier run: cards still in a file, a file with none now,
    # and the index of names runs wrote before 2026-12-08
    cards_dir = tmp_path / "cards"
    cards_dir.mkdir()
    (cards_dir / "a1.json").write_text('{"cards": []}', encoding="utf-8")
    (cards_dir / "ff.json").write_text('{"cards": []}', encoding="utf-8")
    (cards_dir / "index.json").write_text('{"a1": []}', encoding="utf-8")

    cards = _every(
        ("Pyroblast", "a1-p"), ("Hydroblast", "a1-h"), ("Counterspell", "07-c")
    )
    files = export_every_card(cards, tmp_path)
    assert files == build_every_card(cards)

    assert sorted(f.name for f in cards_dir.iterdir()) == ["07.json", "a1.json"]
    a1 = _read_json(cards_dir / "a1.json")
    assert [card["oracle_id"] for card in a1["cards"]] == ["a1-h", "a1-p"]
    assert a1["cards"][0] == build_card(cards[1])


def test_export_every_card_with_too_few_cards_keeps_the_old_files(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "EXPORT_MIN_EVERY_CARD", 3)
    cards_dir = tmp_path / "cards"
    cards_dir.mkdir()
    (cards_dir / "00.json").write_text('{"cards": []}', encoding="utf-8")

    with pytest.raises(RuntimeError, match="Only 2 cards usable in Scryfall's data"):
        export_every_card(_every(("A", "00-a"), ("B", "01-b")), tmp_path)

    assert sorted(f.name for f in cards_dir.iterdir()) == ["00.json"]
    assert _read_json(cards_dir / "00.json") == {"cards": []}


def _on_list(*cards: Card) -> tuple[list[MetaEntry], dict[str, Card]]:
    """A list of these cards, and the cards read_cards found for it"""
    meta = [MetaEntry(name=card.name) for card in cards]
    return meta, {normalize_name(card.name): card for card in cards}


def test_export_format_writes_the_file(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    meta, cards = _on_list(Card.from_raw(_raw("Lórien Revealed", oracle_id="l")))
    count = _list_fetched(monkeypatch, meta)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)
    played: PlayedCards = {"pauper": {"l": Played(1, 45.2)}}

    caplog.set_level(logging.INFO)
    path = export_format("pauper", count, cards, tmp_path / "data", played=played)

    assert path == tmp_path / "data" / "pauper.json"
    assert f"Wrote {path}: 1 card" in caplog.text
    text = path.read_text(encoding="utf-8")
    # Written as real characters, not \u escapes
    assert "Lórien Revealed" in text
    assert json.loads(text) == {
        "format": "pauper",
        "decks_to": "2026-10-16",
        "cards": [
            {
                "oracle_id": "l",
                "name": "Lórien Revealed",
                "images": ["grid/id-Lórien Revealed.webp"],
                "large_images": ["large/id-Lórien Revealed.jpg"],
                "art_box": [0.079, 0.114, 0.840, 0.440],
                "name_box": None,
                "name_text_boxes": [],
                "art": "art/id-Lórien Revealed.webp",
                "artist": "Some Artist",
                "art_from": None,
                "horizontal": [False],
                "aftermath": False,
                "flip": False,
                "melded_from": [],
                "melds_into": None,
                "meld_half": None,
                "back": None,
                "spell": None,
                "halves": None,
                "type": "card",
                "cost": None,
                "power_toughness": None,
                "creature_type": None,
                "colors": "",
                "mana_value": 1,
                "type_line": "",
                "legal_in": [],
                "first_printed": None,
                "edhrec_rank": None,
                "played": {"pauper": [1, 45.2]},
            }
        ],
    }


# A failed fetch must not replace the file with an empty or half-empty one
def test_export_format_fails_with_too_few_cards(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    meta, cards = _on_list(Card.from_raw(_raw("Hydroblast", oracle_id="h")))
    count = _list_fetched(monkeypatch, meta)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 2)

    with pytest.raises(RuntimeError, match="Only 1 usable cards"):
        export_format("pauper", count, cards, tmp_path / "data")

    assert not (tmp_path / "data" / "pauper.json").exists()


def test_export_format_exports_every_card_of_its_count(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # read_cards found cards for every format; this count has two of
    # them, one spelled another way, and a name no card was found for
    bolt = Card.from_raw(_raw("Lightning Bolt", oracle_id="bolt"))
    lorien = Card.from_raw(_raw("Lórien Revealed", oracle_id="lorien"))
    _, cards = _on_list(
        bolt, lorien, Card.from_raw(_raw("Counterspell", oracle_id="c"))
    )
    meta = [
        MetaEntry(name="Lorien Revealed"),
        MetaEntry(name="Lightning Bolt"),
        MetaEntry(name="Lightnig Bolt"),
    ]
    count = _list_fetched(monkeypatch, meta)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)

    path = export_format("pauper", count, cards, tmp_path)

    written = json.loads(path.read_text(encoding="utf-8"))["cards"]
    # The most played first
    assert [card["name"] for card in written] == ["Lórien Revealed", "Lightning Bolt"]


@pytest.mark.parametrize("age_days, publishes", [(2, True), (3, True), (4, False)])
def test_export_format_refuses_an_old_list(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    age_days: int,
    publishes: bool,
) -> None:
    # A count this old means counting has failed for days: fail the run,
    # so GitHub reports it, rather than publish the old list again
    meta, cards = _on_list(Card.from_raw(_raw("Hydroblast", oracle_id="h")))
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)
    count = _list_fetched(monkeypatch, meta, now=FETCHED + age_days * config.DAY)

    if publishes:
        export_format("pauper", count, cards, tmp_path)
        assert (tmp_path / "pauper.json").exists()
    else:
        with pytest.raises(RuntimeError, match="4 days ago - not publishing"):
            export_format("pauper", count, cards, tmp_path)
        assert not (tmp_path / "pauper.json").exists()


FakeExport = Callable[
    [
        str,
        SavedCount,
        dict[str, Card],
        Path,
        ReadText,
        SetSymbols,
        PlayedCards,
    ],
    Path,
]


def _fake_export(fails: tuple[str, ...] = ()) -> FakeExport:
    """export_format that writes an empty file, or fails for the named formats"""

    def fake_export(
        format_name: str,
        count: SavedCount,
        cards: dict[str, Card],
        out_dir: Path,
        read_text: ReadText,
        symbols: SetSymbols,
        played: PlayedCards,
    ) -> Path:
        if format_name in fails:
            raise RuntimeError("Too few usable cards")
        path = out_dir / f"{format_name}.json"
        path.write_text("{}", encoding="utf-8")
        return path

    return fake_export


# Where export_all is told the counts and Scryfall's card data are;
# get_count and read_cards are faked
COUNTS = Path("counts")
BULK = Path("cards.jsonl.gz")


def _lists_and_cards(
    monkeypatch: MonkeyPatch,
    counts: dict[str, list[str]] | None = None,
    unreachable: tuple[str, ...] = (),
) -> list[set[str]]:
    """Each format's decks have these cards, and can't be counted for
    the formats in `unreachable`; read_cards finds nothing. Returns the
    names read_cards was asked about, a set for each time it was called."""

    def fake_count(counts_dir: Path, format_name: str, bulk_path: Path) -> SavedCount:
        assert counts_dir == COUNTS
        assert bulk_path == BULK
        if format_name in unreachable:
            raise RuntimeError("The pauper decks were never counted")
        meta = [MetaEntry(name=card) for card in (counts or {}).get(format_name, [])]
        return SavedCount(counted_at=FETCHED, decks_to=None, cards=meta)

    asked: list[set[str]] = []

    def fake_read(path: Path, names: set[str]) -> dict[str, Card]:
        assert path == BULK
        asked.append(set(names))
        return {}

    monkeypatch.setattr("meta_morphis.export.get_count", fake_count)
    monkeypatch.setattr("meta_morphis.export.read_cards", fake_read)
    return asked


def test_export_all_keeps_going_when_one_format_fails(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # Modern was exported before and now fails; Standard never worked
    (tmp_path / "modern.json").write_text('{"old": true}', encoding="utf-8")
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr(
        "meta_morphis.export.export_format", _fake_export(("modern", "standard"))
    )

    failed = export_all(["standard", "modern", "pauper"], tmp_path, COUNTS, BULK).failed

    assert failed == ["standard", "modern"]
    # The format after the failed ones was still written
    assert (tmp_path / "pauper.json").exists()
    # Modern keeps its old file
    old = json.loads((tmp_path / "modern.json").read_text(encoding="utf-8"))
    assert old == {"old": True}
    # Standard has no file, so the app isn't offered the format
    formats = json.loads((tmp_path / "formats.json").read_text(encoding="utf-8"))
    assert formats == {"formats": ["modern", "pauper"]}


def test_export_all_removes_a_half_written_file_of_a_killed_run(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # The last run was killed while writing pauper.json; its temporary
    # file is still there, and the finished file from the run before
    (tmp_path / "pauper.json").write_text('{"old": true}', encoding="utf-8")
    (tmp_path / "pauper.json.tmp").write_text('{"form', encoding="utf-8")
    (tmp_path / "cards").mkdir()
    (tmp_path / "cards" / "00.json").write_text('{"cards": []}', encoding="utf-8")
    (tmp_path / "cards" / "00.json.tmp").write_text('{"ca', encoding="utf-8")
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export(("pauper",)))

    export_all(["pauper"], tmp_path, COUNTS, BULK)

    # The half-written file is gone, not published; the old file stays
    assert sorted(f.name for f in tmp_path.iterdir()) == [
        "cards",
        "formats.json",
        "pauper.json",
    ]
    # Also one of every card's files
    assert [f.name for f in (tmp_path / "cards").iterdir()] == ["00.json"]
    assert json.loads((tmp_path / "pauper.json").read_text(encoding="utf-8")) == {
        "old": True
    }


def test_export_all_reports_no_failures(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    done = export_all(["pauper"], tmp_path, COUNTS, BULK)
    assert done.failed == []
    assert (tmp_path / "pauper.json").exists()
    formats = json.loads((tmp_path / "formats.json").read_text(encoding="utf-8"))
    assert formats == {"formats": ["pauper"]}


def test_export_all_removes_the_files_it_no_longer_writes(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # A format's lists by kind, before its one file; a format dropped
    for name in ["pauper-creatures", "pauper-lands", "legacy", "search", "modern"]:
        (tmp_path / f"{name}.json").write_text("{}", encoding="utf-8")
    (tmp_path / "cards").mkdir()
    (tmp_path / "cards" / "00.json").write_text('{"cards": []}', encoding="utf-8")
    _lists_and_cards(monkeypatch)
    # Modern fails, and keeps its file
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export(("modern",)))

    export_all(["pauper", "modern"], tmp_path, COUNTS, BULK)

    assert sorted(f.name for f in tmp_path.iterdir()) == [
        "cards",
        "formats.json",
        "modern.json",
        "pauper.json",
        "search.json",
    ]
    assert [f.name for f in (tmp_path / "cards").iterdir()] == ["00.json"]


def test_export_all_reads_the_card_data_once_for_every_format(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    asked = _lists_and_cards(
        monkeypatch,
        {"pauper": ["Lightning Bolt", "Bojuka Bog"], "modern": ["Ragavan"]},
    )
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    export_all(["pauper", "modern"], tmp_path, COUNTS, BULK)

    assert asked == [{"Lightning Bolt", "Bojuka Bog", "Ragavan"}]


def test_export_all_tells_what_each_format_plays(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    _lists_and_cards(
        monkeypatch, {"pauper": ["Lightning Bolt", "Unknown"], "modern": ["Bolt"]}
    )
    bolt = Card.from_raw(_raw("Lightning Bolt", oracle_id="bolt"))
    found = {"lightning bolt": bolt, "bolt": bolt}
    monkeypatch.setattr("meta_morphis.export.read_cards", lambda path, names: found)
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    done = export_all(["pauper", "modern"], tmp_path, COUNTS, BULK)

    assert done.played == {
        "pauper": {"bolt": Played(rank=1, percent=None)},
        "modern": {"bolt": Played(rank=1, percent=None)},
    }


def test_export_all_keeps_going_when_a_format_cant_be_counted(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    asked = _lists_and_cards(
        monkeypatch,
        {"pauper": ["Lightning Bolt"], "modern": ["Ragavan, Nimble Pilferer"]},
        unreachable=("pauper",),
    )
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    failed = export_all(["pauper", "modern"], tmp_path, COUNTS, BULK).failed

    assert failed == ["pauper"]
    assert asked == [{"Ragavan, Nimble Pilferer"}]
    assert (tmp_path / "modern.json").exists()
    assert not (tmp_path / "pauper.json").exists()


def test_export_all_without_card_data_keeps_every_file(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # No copy of Scryfall's card data was ever downloaded
    def read_cards_without_a_file(path: Path, names: set[str]) -> dict[str, Card]:
        raise FileNotFoundError(path)

    (tmp_path / "pauper.json").write_text('{"old": true}', encoding="utf-8")
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr("meta_morphis.export.read_cards", read_cards_without_a_file)
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    done = export_all(["pauper", "modern"], tmp_path, COUNTS, BULK)

    assert done.failed == ["pauper", "modern"]
    assert done.played == {}
    old = json.loads((tmp_path / "pauper.json").read_text(encoding="utf-8"))
    assert old == {"old": True}
    formats = json.loads((tmp_path / "formats.json").read_text(encoding="utf-8"))
    assert formats == {"formats": ["pauper"]}


@pytest.mark.parametrize("age_days, old", [(6, False), (7, False), (8, True)])
def test_old_card_data_is_reported(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    age_days: int,
    old: bool,
) -> None:
    path = tmp_path / "cards.jsonl.gz"
    path.write_bytes(b"")
    monkeypatch.setattr(
        "meta_morphis.export.bulk_file_age", lambda path: age_days * config.DAY
    )

    assert _bulk_file_is_old(path) is old
    assert ("8 days old - downloading it has failed" in caplog.text) is old


def test_missing_card_data_is_reported_by_the_lists_instead(tmp_path: Path) -> None:
    assert _bulk_file_is_old(tmp_path / "cards.jsonl.gz") is False


def test_changed_scryfall_values_are_reported_on_the_run_page(
    tmp_path: Path, monkeypatch: MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    bulk = tmp_path / "cards.jsonl.gz"
    printing = {"name": "Some Siege", "games": ["paper"], "layout": "siege"}
    with gzip.open(bulk, "wt", encoding="utf-8") as file:
        file.write(json.dumps(printing) + "\nnot JSON\n")
    page = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(page))

    assert _scryfall_has_changed(bulk) is True
    assert "no longer matches the values the export knows" in caplog.text
    text = page.read_text(encoding="utf-8")
    assert text.startswith("### Scryfall's data has changed\n")
    assert '- layout "siege" is new, on 1 card (Some Siege)\n' in text


def test_unchanged_or_missing_scryfall_data_is_not_reported(
    tmp_path: Path, monkeypatch: MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    bulk = tmp_path / "cards.jsonl.gz"
    assert _scryfall_has_changed(bulk) is False
    bulk.write_bytes(gzip.compress(b""))
    monkeypatch.setattr("meta_morphis.export.changed_values", lambda printings: [])
    assert _scryfall_has_changed(bulk) is False
    assert caplog.text == ""


def _save_decks_to(counts_dir: Path, format_name: str, decks_to: str | None) -> None:
    """Saves a count of the format's decks, with no cards, to `decks_to`"""
    counts_dir.mkdir(exist_ok=True)
    count = SavedCount(counted_at=FETCHED, decks_to=decks_to, cards=[])
    path = counts_dir / f"{format_name}.json"
    path.write_text(json.dumps(asdict(count)), encoding="utf-8")


@pytest.mark.parametrize("decks_to, old", [("2026-12-08", False), ("2026-12-07", True)])
def test_old_decks_are_reported(
    tmp_path: Path, caplog: pytest.LogCaptureFixture, decks_to: str, old: bool
) -> None:
    # A count made today from old decks is old too: the day matters, not
    # when it was counted
    _save_decks_to(tmp_path, "pauper", decks_to)

    assert _decks_are_old(tmp_path, ["pauper"], today=date(2026, 12, 12)) is old
    reported = "pauper decks were counted only to 2026-12-07, 5 days ago"
    assert (reported in caplog.text) is old


def test_old_decks_of_every_format_are_one_line(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    for format_name in ["pauper", "modern"]:
        _save_decks_to(tmp_path, format_name, "2026-11-29")
    _save_decks_to(tmp_path, "pioneer", "2026-12-11")

    formats = ["pauper", "pioneer", "modern"]
    assert _decks_are_old(tmp_path, formats, today=date(2026, 12, 12))
    [line] = caplog.messages
    assert line.startswith("The pauper, modern decks were counted only to 2026-11-29")


def test_formats_with_no_decks_day_are_not_reported(tmp_path: Path) -> None:
    # Commander follows EDHREC's rank, with no day; Modern was never
    # counted, which failed its file already
    _save_decks_to(tmp_path, "commander", None)

    formats = ["commander", "modern"]
    assert not _decks_are_old(tmp_path, formats, today=date(2026, 12, 12))


@pytest.mark.parametrize(
    "type_line, basic",
    [
        ("Basic Land — Mountain", True),
        ("Basic Snow Land — Island", True),
        ("Basic Land", True),  # Wastes
        ("Land", False),
        ("Snow Land", False),
        ("Legendary Land", False),
        ("Artifact Land", False),
    ],
)
def test_is_basic_land(type_line: str, basic: bool) -> None:
    assert is_basic_land(Card.from_raw(_raw("Some Land", type_line=type_line))) is basic


def test_pick_cards_takes_every_card_of_the_count() -> None:
    knife = Card.from_raw(_raw("Pumpkin Bombardment", type_line="Sorcery"))
    _, cards = _on_list(
        Card.from_raw(_raw("Island", type_line="Basic Land — Island")),
        Card.from_raw(_raw("Lightning Bolt", type_line="Instant")),
        Card.from_raw(_raw("Bojuka Bog", type_line="Land")),
        Card.from_raw(_raw("Myr Enforcer", type_line="Artifact Creature — Myr")),
        knife,
    )
    # Its name on Magic Online leads to the same card
    cards[normalize_name("Knife Trick")] = knife
    # In the order of the count: most played first
    meta = [
        MetaEntry(name=name)
        for name in [
            "Island",
            "Lightning Bolt",
            "No Such Card",
            "Bojuka Bog",
            "Knife Trick",
            "Myr Enforcer",
            "Pumpkin Bombardment",
        ]
    ]

    assert [card.name for card in pick_cards(meta, cards)] == [
        "Lightning Bolt",
        "Bojuka Bog",
        "Pumpkin Bombardment",
        "Myr Enforcer",
    ]


def _count(*entries: MetaEntry) -> SavedCount:
    return SavedCount(counted_at=0, decks_to=None, cards=list(entries))


def test_played_cards_takes_every_card_of_each_count() -> None:
    bolt = Card.from_raw(_raw("Lightning Bolt", oracle_id="bolt"))
    ponder = Card.from_raw(_raw("Ponder", oracle_id="ponder"))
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
    card = Card.from_raw(_raw("Peter Parker", oracle_id="peter"))
    cards = {"peter parker": card, "surris, spidersilk innovator": card}
    counts = {
        "standard": _count(
            MetaEntry("Surris, Spidersilk Innovator", percent=20.0),
            MetaEntry("Peter Parker", percent=3.0),
        )
    }
    assert played_cards(counts, cards) == {"standard": {"peter": Played(1, 20.0)}}


def test_list_changes_names_cards_that_entered_and_left() -> None:
    before = ["Hydroblast", "Ponder", "Lightning Bolt"]
    after = ["Hydroblast", "Guttersnipe", "Lightning Bolt", "Writhing Chrysalis"]

    assert list_changes(before, after) == (
        ["Guttersnipe", "Writhing Chrysalis"],
        ["Ponder"],
    )


def test_list_changes_ignores_spelling_and_order() -> None:
    assert list_changes(
        ["Lorien Revealed", "Hydroblast"], ["Hydroblast", "Lórien Revealed"]
    ) == ([], [])


def _export_twice(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    before: list[str],
    after: list[str],
) -> None:
    """Exports Pauper's file with the cards `before`, if any, and then
    with the cards `after`, the most played first"""
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)
    for names in (before, after):
        if names:
            meta, cards = _on_list(
                *(Card.from_raw(_raw(name, oracle_id=name)) for name in names)
            )
            count = _list_fetched(monkeypatch, meta)
            export_format("pauper", count, cards, tmp_path)


def test_export_format_logs_cards_that_entered_and_left(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    _export_twice(
        tmp_path,
        monkeypatch,
        ["Hydroblast", "Ponder"],
        ["Hydroblast", "Guttersnipe"],
    )

    assert "1 card entered pauper's 50 most played: Guttersnipe" in caplog.text
    assert "1 card left pauper's 50 most played: Ponder" in caplog.text


def test_export_format_logs_changes_in_the_most_played_only(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setattr(config, "LOGGED_MOST_PLAYED", 2)
    caplog.set_level(logging.INFO)
    _export_twice(
        tmp_path,
        monkeypatch,
        ["Hydroblast", "Ponder", "Guttersnipe", "Counterspell"],
        ["Hydroblast", "Guttersnipe", "Ponder", "Lightning Bolt"],
    )

    assert "1 card entered pauper's 2 most played: Guttersnipe" in caplog.text
    assert "1 card left pauper's 2 most played: Ponder" in caplog.text
    # Out of the 2 most played both times
    assert "Counterspell" not in caplog.text
    assert "Lightning Bolt" not in caplog.text


def test_export_format_logs_an_unchanged_list(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    _export_twice(tmp_path, monkeypatch, ["Hydroblast"], ["Hydroblast"])

    assert "No change in pauper's 50 most played" in caplog.text


def test_a_first_export_logs_no_changes(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    # No file yet: every card would count as "entered", which says nothing
    caplog.set_level(logging.INFO)
    _export_twice(tmp_path, monkeypatch, [], ["Hydroblast", "Ponder"])

    assert "entered" not in caplog.text
    assert "No change" not in caplog.text


def test_report_left_out_adds_to_the_github_job_summary(
    monkeypatch: MonkeyPatch, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)
    page = tmp_path / "summary.md"
    page.write_text("Earlier step\n", encoding="utf-8")
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(page))
    report_left_out(["Left out on 1 card:", "- Masticore: unsure"])
    assert "- Masticore: unsure" in caplog.text
    assert page.read_text(encoding="utf-8") == (
        "Earlier step\n### Cards asked only by their artwork\n"
        "Left out on 1 card:\n- Masticore: unsure\n"
    )
    # Nothing left out: nothing added
    report_left_out([])
    assert page.read_text(encoding="utf-8").endswith("- Masticore: unsure\n")


def _with_picture(name: str, **extra: Any) -> Card:
    """A card whose name is in its text, with a picture to read"""
    raw = _raw(
        name,
        lang="en",
        type_line="Instant",
        oracle_text=f"{name} deals 1 damage to any target.",
        **extra,
    )
    raw["image_uris"]["png"] = f"png/id-{name}.png?1"
    return Card.from_raw(raw)


def _reader(monkeypatch: MonkeyPatch, saved: dict[str, Any]) -> NameInText:
    """A NameInText with Tesseract "installed", reading no picture really:
    every one it reads has nothing to cover"""
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    monkeypatch.setattr(name_in_text, "_download", lambda url: b"png")
    monkeypatch.setattr(name_in_text, "name_in_text", lambda card, picture, words: [])
    return NameInText(saved, frozenset({"goblin"}))


def test_sides_to_read_are_those_that_may_show_their_name() -> None:
    lava_dart = _with_picture("Lava Dart")
    plain = _english("Counterspell", oracle_text="Counter target spell.")
    assert sides_to_read([lava_dart, plain]) == {"id-Lava Dart": lava_dart}


def test_read_new_pictures_reads_only_the_sides_not_read(
    monkeypatch: MonkeyPatch,
) -> None:
    read_before = _with_picture("Lava Dart")
    saved = {
        "id-Lava Dart": {
            "name": "Lava Dart",
            "picture": "png/id-Lava Dart.png?1",
            "reader": READER_VERSION,
            "boxes": [],
        }
    }
    read_text = _reader(monkeypatch, saved)
    downloads: list[str] = []

    def download(url: str) -> bytes:
        downloads.append(url)
        return b"png"

    monkeypatch.setattr(name_in_text, "_download", download)

    def finds_nothing(card: Card, picture: Any, words: Any) -> list[list[float]]:
        picture.content()
        return []

    monkeypatch.setattr(name_in_text, "name_in_text", finds_nothing)
    new = _with_picture("Shock")
    assert read_new_pictures([read_before, new], read_text, 60) == 0
    assert downloads == ["png/id-Shock.png?1"]
    assert read_text.is_read(new)
    # All read: nothing to do
    assert read_new_pictures([read_before, new], read_text, 60) == 0
    assert downloads == ["png/id-Shock.png?1"]


def test_read_new_pictures_starts_none_after_the_time_limit(
    monkeypatch: MonkeyPatch,
) -> None:
    read_text = _reader(monkeypatch, {})
    cards = [_with_picture("Lava Dart"), _with_picture("Shock")]
    assert read_new_pictures(cards, read_text, 0) == 2
    assert not read_text.changed


def test_read_new_pictures_reads_none_without_tesseract(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr("meta_morphis.name_in_text.shutil.which", lambda name: None)
    read_text = NameInText({}, frozenset({"goblin"}))
    assert read_new_pictures([_with_picture("Lava Dart")], read_text, 60) == 1
    assert read_text.not_read == {}
