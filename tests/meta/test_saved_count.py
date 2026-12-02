import time
from datetime import date
from pathlib import Path

import pytest

from meta_morphis import config
from meta_morphis.meta.decklists import DeckCount
from meta_morphis.meta.saved_count import (
    SavedCount,
    is_fresh,
    read_count,
    save_count,
)
from meta_morphis.models.meta import MetaEntry


def test_a_format_never_counted_has_no_count(tmp_path: Path) -> None:
    assert read_count(tmp_path, "pauper") is None


# Every field comes back, the cards in the order counted, into a folder
# made on the first save
def test_a_saved_count_reads_back_the_same(tmp_path: Path) -> None:
    bolt = MetaEntry("Lightning Bolt", rank=1, percent=25.0, avg_copies=3.5)
    unranked = MetaEntry("Weird Row")
    counts_dir = tmp_path / "counts"
    before = int(time.time())

    saved = save_count(
        counts_dir, "pauper", DeckCount([bolt, unranked], date(2026, 11, 19))
    )

    assert saved.cards == [bolt, unranked]
    assert saved.decks_to == "2026-11-19"
    assert before <= saved.counted_at <= time.time()
    assert read_count(counts_dir, "pauper") == saved


def test_each_format_has_its_own_count(tmp_path: Path) -> None:
    save_count(tmp_path, "modern", DeckCount([MetaEntry("Counterspell", 1)], None))
    save_count(tmp_path, "pauper", DeckCount([MetaEntry("Lightning Bolt", 1)], None))

    modern = read_count(tmp_path, "modern")

    assert modern is not None
    assert modern.cards == [MetaEntry("Counterspell", 1)]


def test_a_new_count_replaces_the_last(tmp_path: Path) -> None:
    save_count(
        tmp_path, "pauper", DeckCount([MetaEntry("Ponder", 1)], date(2026, 11, 19))
    )
    save_count(
        tmp_path, "pauper", DeckCount([MetaEntry("Hydroblast", 1)], date(2026, 11, 20))
    )

    saved = read_count(tmp_path, "pauper")

    assert saved is not None
    assert saved.cards == [MetaEntry("Hydroblast", 1)]
    assert saved.decks_to == "2026-11-20"


# A file saved before a change to its shape: a field missing, or a card's
# field renamed. The decks are counted again instead of it being upgraded.
@pytest.mark.parametrize(
    "text",
    [
        '{"decks_to": null, "cards": []}',
        '{"counted_at": 1, "decks_to": null, "cards": [{"card": "Ponder"}]}',
    ],
)
def test_a_count_in_an_older_shape_counts_as_none(
    tmp_path: Path, caplog: pytest.LogCaptureFixture, text: str
) -> None:
    (tmp_path / "pauper.json").write_text(text, encoding="utf-8")

    assert read_count(tmp_path, "pauper") is None
    assert "pauper decks are counted again" in caplog.text


# A count saved by a clock that ran ahead isn't fresh either, or counting
# would stop until real time caught up with it
@pytest.mark.parametrize(
    "age, fresh",
    [(0, True), (config.META_REFRESH_RATE + 10, False), (-3600, False)],
)
def test_a_count_is_fresh_until_the_refresh_rate(age: int, fresh: bool) -> None:
    saved = SavedCount(counted_at=int(time.time()) - age, decks_to=None, cards=[])

    assert is_fresh(saved) is fresh
