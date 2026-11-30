import errno
import io
import json
import logging
import sqlite3
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from PIL import Image, ImageDraw
from pytest import MonkeyPatch

from meta_morphis import config, name_in_text
from meta_morphis.export import (
    _bulk_file_is_old,
    build_every_card,
    build_export,
    card_kind,
    export_all,
    export_every_card,
    export_format,
    is_basic_land,
    list_changes,
    measure_new_symbols,
    pick_cards,
    read_new_pictures,
    report_left_out,
    sides_to_read,
    write_json,
)
from meta_morphis.export_card import build_card, image_urls
from meta_morphis.models.card import Card
from meta_morphis.models.meta import MetaEntry
from meta_morphis.name_in_text import READER_VERSION, NameInText, ReadText
from meta_morphis.set_symbols import SetSymbols
from meta_morphis.utils.text import normalize_name
from tests.cards import _english, _raw, _ReadAs, _typed

# 2026-10-17T19:18:03Z, as Unix time
FETCHED = 1792264683


def _list_fetched(
    monkeypatch: MonkeyPatch, fetched: int | None, now: int = FETCHED + 60
) -> None:
    """The format's decks were counted at `fetched`, to the decks of the
    day before, and it is `now`"""
    monkeypatch.setattr(
        "meta_morphis.export.get_meta_timestamp", lambda conn, name: fetched
    )
    monkeypatch.setattr(
        "meta_morphis.export.get_decks_to", lambda conn, name: "2026-10-16"
    )
    monkeypatch.setattr("meta_morphis.export.time.time", lambda: now)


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


def test_build_export_sorts_by_name_and_skips_unusable_cards() -> None:
    cards = [
        Card.from_raw(_raw("Pyroblast", oracle_id="p")),
        Card.from_raw({"id": "2", "oracle_id": "x", "name": "No Picture"}),
        Card.from_raw(_raw("Hydroblast", oracle_id="h")),
    ]
    data = build_export("pauper", cards, "2026-10-16")
    assert data["format"] == "pauper"
    assert [c["name"] for c in data["cards"]] == ["Hydroblast", "Pyroblast"]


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
    assert [c["name"] for c in data["cards"]] == ["Mixed Fixed", "New Name"]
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


def test_export_every_card_writes_the_index_and_each_file(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "EXPORT_MIN_EVERY_CARD", 3)
    # From an earlier run: cards still in a file, and a file with none now
    cards_dir = tmp_path / "cards"
    cards_dir.mkdir()
    (cards_dir / "a1.json").write_text('{"cards": []}', encoding="utf-8")
    (cards_dir / "ff.json").write_text('{"cards": []}', encoding="utf-8")

    cards = _every(
        ("Pyroblast", "a1-p"), ("Hydroblast", "a1-h"), ("Counterspell", "07-c")
    )
    assert export_every_card(cards, tmp_path) == cards_dir / "index.json"

    assert sorted(f.name for f in cards_dir.iterdir()) == [
        "07.json",
        "a1.json",
        "index.json",
    ]
    assert _read_json(cards_dir / "index.json") == {
        "07": ["Counterspell"],
        "a1": ["Hydroblast", "Pyroblast"],
    }
    a1 = _read_json(cards_dir / "a1.json")
    assert [card["oracle_id"] for card in a1["cards"]] == ["a1-h", "a1-p"]
    assert a1["cards"][0] == build_card(cards[1])


def test_export_every_card_with_too_few_cards_keeps_the_old_files(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "EXPORT_MIN_EVERY_CARD", 3)
    cards_dir = tmp_path / "cards"
    cards_dir.mkdir()
    (cards_dir / "index.json").write_text('{"00": ["Old"]}', encoding="utf-8")

    with pytest.raises(RuntimeError, match="Only 2 cards usable in Scryfall's data"):
        export_every_card(_every(("A", "00-a"), ("B", "01-b")), tmp_path)

    assert sorted(f.name for f in cards_dir.iterdir()) == ["index.json"]
    assert _read_json(cards_dir / "index.json") == {"00": ["Old"]}


def _on_list(*cards: Card) -> tuple[list[MetaEntry], dict[str, Card]]:
    """A list of these cards, and the cards read_cards found for it"""
    meta = [MetaEntry(name=card.name) for card in cards]
    return meta, {normalize_name(card.name): card for card in cards}


def test_export_format_writes_the_file(
    conn: sqlite3.Connection,
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    meta, cards = _on_list(Card.from_raw(_raw("Lórien Revealed", oracle_id="l")))
    _list_fetched(monkeypatch, FETCHED)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)

    caplog.set_level(logging.INFO)
    path = export_format(conn, "pauper", "all", meta, cards, tmp_path / "data")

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
                "back": None,
                "spell": None,
                "halves": None,
                "type": "card",
                "cost": None,
                "power_toughness": None,
                "creature_type": None,
            }
        ],
    }


# A failed fetch must not replace the file with an empty or half-empty one
def test_export_format_fails_with_too_few_cards(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    meta, cards = _on_list(Card.from_raw(_raw("Hydroblast", oracle_id="h")))
    _list_fetched(monkeypatch, FETCHED)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 2)

    with pytest.raises(RuntimeError, match="Only 1 usable cards"):
        export_format(conn, "pauper", "all", meta, cards, tmp_path / "data")

    assert not (tmp_path / "data" / "pauper.json").exists()


def test_write_json_keeps_the_old_file_when_writing_fails(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    path = tmp_path / "pauper.json"
    path.write_text('{"old": true}', encoding="utf-8")
    real_write_text = Path.write_text

    def disk_full(self: Path, text: str, *args: Any, **kwargs: Any) -> int:
        # Half the file gets written, then the disk is full
        real_write_text(self, text[: len(text) // 2], *args, **kwargs)
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(Path, "write_text", disk_full)
    with pytest.raises(OSError, match="No space left"):
        write_json(path, {"format": "pauper", "cards": []})

    assert json.loads(path.read_text(encoding="utf-8")) == {"old": True}
    # Nor is the half-written file left behind to be published
    assert list(tmp_path.iterdir()) == [path]


def test_export_format_exports_the_cards_on_its_list(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # read_cards found cards for every list; this list has two of them,
    # one spelled another way, and a name no card was found for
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
    _list_fetched(monkeypatch, FETCHED)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)

    path = export_format(conn, "pauper", "all", meta, cards, tmp_path)

    written = json.loads(path.read_text(encoding="utf-8"))["cards"]
    assert [card["name"] for card in written] == ["Lightning Bolt", "Lórien Revealed"]


@pytest.mark.parametrize("age_days, publishes", [(2, True), (3, True), (4, False)])
def test_export_format_refuses_an_old_list(
    conn: sqlite3.Connection,
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    age_days: int,
    publishes: bool,
) -> None:
    # A count this old means counting has failed for days: fail the run,
    # so GitHub reports it, rather than publish the old list again
    meta, cards = _on_list(Card.from_raw(_raw("Hydroblast", oracle_id="h")))
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)
    _list_fetched(monkeypatch, FETCHED, now=FETCHED + age_days * 24 * 60 * 60)

    if publishes:
        export_format(conn, "pauper", "all", meta, cards, tmp_path)
        assert (tmp_path / "pauper.json").exists()
    else:
        with pytest.raises(RuntimeError, match="4 days ago - not publishing"):
            export_format(conn, "pauper", "all", meta, cards, tmp_path)
        assert not (tmp_path / "pauper.json").exists()


def test_export_format_fails_without_any_list(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    _list_fetched(monkeypatch, None)

    with pytest.raises(RuntimeError, match="pauper decks were never counted"):
        export_format(conn, "pauper", "all", [], {}, tmp_path)


FakeExport = Callable[
    [
        sqlite3.Connection,
        str,
        str,
        list[MetaEntry],
        dict[str, Card],
        Path,
        ReadText,
        SetSymbols,
    ],
    Path,
]


def _fake_export(fails: tuple[str, ...] = ()) -> FakeExport:
    """export_format that writes an empty file, or fails for the named lists"""

    def fake_export(
        conn: sqlite3.Connection,
        format_name: str,
        kind: str,
        meta: list[MetaEntry],
        cards: dict[str, Card],
        out_dir: Path,
        read_text: ReadText,
        symbols: SetSymbols,
    ) -> Path:
        name = config.list_name(format_name, kind)
        if name in fails:
            raise RuntimeError("Too few usable cards")
        path = out_dir / f"{name}.json"
        path.write_text("{}", encoding="utf-8")
        return path

    return fake_export


# Where export_all is told Scryfall's card data is; read_cards is faked
BULK = Path("cards.jsonl.gz")


def _lists_and_cards(
    monkeypatch: MonkeyPatch,
    counts: dict[str, list[str]] | None = None,
    unreachable: tuple[str, ...] = (),
) -> list[set[str]]:
    """Each format's decks have these cards, and can't be counted for
    the formats in `unreachable`; read_cards finds nothing. Returns the
    names read_cards was asked about, a set for each time it was called."""

    def fake_meta(conn: sqlite3.Connection, format_name: str, bulk_path: Path) -> Any:
        assert bulk_path == BULK
        if format_name in unreachable:
            raise RuntimeError("The pauper decks were never counted")
        return [MetaEntry(name=card) for card in (counts or {}).get(format_name, [])]

    asked: list[set[str]] = []

    def fake_read(path: Path, names: set[str]) -> dict[str, Card]:
        assert path == BULK
        asked.append(set(names))
        return {}

    monkeypatch.setattr("meta_morphis.export.get_meta_cards", fake_meta)
    monkeypatch.setattr("meta_morphis.export.read_cards", fake_read)
    return asked


def test_export_all_keeps_going_when_one_list_fails(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # Modern's lands list was exported before and now fails; Standard's
    # "all" list never worked
    (tmp_path / "modern-lands.json").write_text('{"old": true}', encoding="utf-8")
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr(
        "meta_morphis.export.export_format", _fake_export(("modern-lands", "standard"))
    )

    failed = export_all(
        conn, ["pauper", "modern", "standard"], ["all", "lands"], tmp_path, BULK
    )

    assert failed == ["modern-lands", "standard"]
    # The lists after the failed ones were still written
    assert (tmp_path / "standard-lands.json").exists()
    # Modern keeps its old lands file
    old = json.loads((tmp_path / "modern-lands.json").read_text(encoding="utf-8"))
    assert old == {"old": True}
    # Standard has no "all" list, so the app isn't offered the format
    formats = json.loads((tmp_path / "formats.json").read_text(encoding="utf-8"))
    assert formats == {
        "formats": ["pauper", "modern"],
        "lists": {"pauper": ["all", "lands"], "modern": ["all", "lands"]},
    }


def test_export_all_removes_a_half_written_file_of_a_killed_run(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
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

    export_all(conn, ["pauper"], ["all"], tmp_path, BULK)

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
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    assert export_all(conn, ["pauper"], ["all", "creatures"], tmp_path, BULK) == []
    assert (tmp_path / "pauper-creatures.json").exists()
    formats = json.loads((tmp_path / "formats.json").read_text(encoding="utf-8"))
    assert formats == {"formats": ["pauper"], "lists": {"pauper": ["all", "creatures"]}}


def test_export_all_reads_the_card_data_once_for_every_format(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    asked = _lists_and_cards(
        monkeypatch,
        {"pauper": ["Lightning Bolt", "Bojuka Bog"], "modern": ["Ragavan"]},
    )
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    export_all(conn, ["pauper", "modern"], ["all", "lands"], tmp_path, BULK)

    assert asked == [{"Lightning Bolt", "Bojuka Bog", "Ragavan"}]


def test_export_all_keeps_going_when_a_format_cant_be_counted(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    asked = _lists_and_cards(
        monkeypatch,
        {"pauper": ["Lightning Bolt"], "modern": ["Ragavan, Nimble Pilferer"]},
        unreachable=("pauper",),
    )
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    # Every list of the format fails, reported in the order of the lists
    failed = export_all(conn, ["pauper", "modern"], ["all", "lands"], tmp_path, BULK)

    assert failed == ["pauper", "pauper-lands"]
    assert asked == [{"Ragavan, Nimble Pilferer"}]
    assert (tmp_path / "modern-lands.json").exists()
    assert not (tmp_path / "pauper-lands.json").exists()


def test_export_all_without_card_data_keeps_every_file(
    conn: sqlite3.Connection, tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    # No copy of Scryfall's card data was ever downloaded
    def read_cards_without_a_file(path: Path, names: set[str]) -> dict[str, Card]:
        raise FileNotFoundError(path)

    (tmp_path / "pauper.json").write_text('{"old": true}', encoding="utf-8")
    _lists_and_cards(monkeypatch)
    monkeypatch.setattr("meta_morphis.export.read_cards", read_cards_without_a_file)
    monkeypatch.setattr("meta_morphis.export.export_format", _fake_export())

    failed = export_all(conn, ["pauper"], ["all", "lands"], tmp_path, BULK)

    assert failed == ["pauper", "pauper-lands"]
    old = json.loads((tmp_path / "pauper.json").read_text(encoding="utf-8"))
    assert old == {"old": True}
    formats = json.loads((tmp_path / "formats.json").read_text(encoding="utf-8"))
    assert formats == {"formats": ["pauper"], "lists": {"pauper": ["all"]}}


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


def _two_sided(name: str, front: str, back: str) -> Card:
    """A card with two faces of these type lines"""
    front_name, back_name = name.split(" // ")
    return Card.from_raw(
        _raw(
            name,
            card_faces=[
                {"name": front_name, "type_line": front},
                {"name": back_name, "type_line": back},
            ],
        )
    )


@pytest.mark.parametrize(
    "card, kind",
    [
        (Card.from_raw(_raw("Bojuka Bog", type_line="Land")), "lands"),
        (
            Card.from_raw(
                _raw("Urza's Saga", type_line="Enchantment Land — Urza's Saga")
            ),
            "lands",
        ),
        (
            Card.from_raw(
                _raw("Dryad Arbor", type_line="Land Creature — Forest Dryad")
            ),
            "lands",
        ),
        (
            Card.from_raw(_raw("Myr Enforcer", type_line="Artifact Creature — Myr")),
            "creatures",
        ),
        (Card.from_raw(_raw("Lightning Bolt", type_line="Instant")), "spells"),
        (
            Card.from_raw(_raw("Jace", type_line="Legendary Planeswalker — Jace")),
            "spells",
        ),
        (
            Card.from_raw(_raw("Smuggler's Copter", type_line="Artifact — Vehicle")),
            "spells",
        ),
        # By the front: an adventure, a spell with a land on its back
        (
            _two_sided(
                "Bonecrusher Giant // Stomp", "Creature — Giant", "Instant — Adventure"
            ),
            "creatures",
        ),
        (
            _two_sided("Sink into Stupor // Soporific Springs", "Instant", "Land"),
            "spells",
        ),
        (
            _two_sided("Brightclimb Pathway // Grimclimb Pathway", "Land", "Land"),
            "lands",
        ),
        (_two_sided("Fire // Ice", "Instant", "Instant"), "spells"),
    ],
)
def test_card_kind(card: Card, kind: str) -> None:
    assert card_kind(card) == kind


def test_pick_cards_takes_the_most_played_of_each_kind(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(config, "LIST_SIZE", 2)
    bolt = Card.from_raw(_raw("Lightning Bolt", type_line="Instant"))
    knife = Card.from_raw(_raw("Pumpkin Bombardment", type_line="Sorcery"))
    _, cards = _on_list(
        Card.from_raw(_raw("Island", type_line="Basic Land — Island")),
        bolt,
        Card.from_raw(_raw("Bojuka Bog", type_line="Land")),
        Card.from_raw(_raw("Myr Enforcer", type_line="Artifact Creature — Myr")),
        knife,
        Card.from_raw(_raw("Ponder", type_line="Sorcery")),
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
            "Pumpkin Bombardment",
            "Myr Enforcer",
            "Ponder",
        ]
    ]

    def picked(kind: str) -> list[str]:
        return [card.name for card in pick_cards(meta, cards, kind)]

    assert picked("all") == ["Lightning Bolt", "Pumpkin Bombardment"]
    assert picked("spells") == ["Lightning Bolt", "Pumpkin Bombardment"]
    assert picked("creatures") == ["Myr Enforcer"]
    assert picked("lands") == ["Bojuka Bog"]

    monkeypatch.setattr(config, "LIST_SIZE", 4)
    assert picked("all") == [
        "Lightning Bolt",
        "Pumpkin Bombardment",
        "Myr Enforcer",
        "Ponder",
    ]


def test_list_names() -> None:
    assert config.list_name("pauper", "all") == "pauper"
    assert config.list_name("pauper", "lands") == "pauper-lands"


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
    conn: sqlite3.Connection,
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    before: list[str],
    after: list[str],
) -> None:
    """Exports Pauper's "all" list with the cards `before`, if any, and
    then with the cards `after`"""
    _list_fetched(monkeypatch, FETCHED)
    monkeypatch.setattr(config, "EXPORT_MIN_CARDS", 1)
    for names in (before, after):
        if names:
            meta, cards = _on_list(
                *(Card.from_raw(_raw(name, oracle_id=name)) for name in names)
            )
            export_format(conn, "pauper", "all", meta, cards, tmp_path)


def test_export_format_logs_cards_that_entered_and_left(
    conn: sqlite3.Connection,
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    _export_twice(
        conn,
        tmp_path,
        monkeypatch,
        ["Hydroblast", "Ponder"],
        ["Hydroblast", "Guttersnipe"],
    )

    assert "1 card entered the pauper list: Guttersnipe" in caplog.text
    assert "1 card left the pauper list: Ponder" in caplog.text


def test_export_format_logs_an_unchanged_list(
    conn: sqlite3.Connection,
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    _export_twice(conn, tmp_path, monkeypatch, ["Hydroblast"], ["Hydroblast"])

    assert "The pauper list did not change" in caplog.text


def test_a_first_export_logs_no_changes(
    conn: sqlite3.Connection,
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    # No file yet: every card would count as "entered", which says nothing
    caplog.set_level(logging.INFO)
    _export_twice(conn, tmp_path, monkeypatch, [], ["Hydroblast", "Ponder"])

    assert "entered" not in caplog.text
    assert "did not change" not in caplog.text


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
