import time
from datetime import date
from pathlib import Path

import pytest
from pytest import MonkeyPatch

from meta_morphis import config
from meta_morphis.meta.decklists import DeckCount
from meta_morphis.meta.saved_count import read_count, save_count
from meta_morphis.meta.service import get_count
from meta_morphis.models.meta import MetaEntry


def _counted(monkeypatch: MonkeyPatch, meta: list[MetaEntry] | None) -> list[str]:
    """count_meta_cards counts `meta`, to 2026-11-19, or fails for None;
    returns the formats it counted"""
    asked: list[str] = []

    def fake_count(format_name: str) -> DeckCount | None:
        asked.append(format_name)
        return None if meta is None else DeckCount(meta, date(2026, 11, 19))

    monkeypatch.setattr("meta_morphis.meta.service.count_meta_cards", fake_count)
    return asked


def _saved(
    counts_dir: Path, monkeypatch: MonkeyPatch, *names: str, at: int | None = None
) -> None:
    """A count of these cards saved for Pauper, to the decks of
    2026-11-01, at `at` (Unix time), or now"""
    meta = [MetaEntry(name, rank, 0, 0) for rank, name in enumerate(names, start=1)]
    with monkeypatch.context() as m:
        if at is not None:
            m.setattr(time, "time", lambda: at)
        save_count(counts_dir, "pauper", DeckCount(meta, date(2026, 11, 1)))


def test_a_recent_count_is_used_without_counting_again(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    _saved(tmp_path, monkeypatch, "Hydroblast")
    asked = _counted(monkeypatch, [MetaEntry("Ponder", 1)])

    result = get_count(tmp_path, "pauper")

    assert [m.name for m in result.cards] == ["Hydroblast"]
    assert asked == []


def test_an_old_count_is_replaced(tmp_path: Path, monkeypatch: MonkeyPatch) -> None:
    _saved(tmp_path, monkeypatch, "Hydroblast", at=int(time.time()) - 2 * config.DAY)
    asked = _counted(monkeypatch, [MetaEntry("Ponder", 1, 40.0, 3.9)])

    result = get_count(tmp_path, "pauper")

    assert asked == ["pauper"]
    assert result.cards == [MetaEntry("Ponder", 1, 40.0, 3.9)]
    assert result.decks_to == "2026-11-19"
    assert abs(time.time() - result.counted_at) < 60
    assert read_count(tmp_path, "pauper") == result


@pytest.mark.parametrize("count", [None, []])
def test_a_failed_or_empty_count_uses_the_last_one(
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    count: list[MetaEntry] | None,
) -> None:
    # None: mtgo.com couldn't be read; []: it had no decks
    counted_at = int(time.time()) - 2 * config.DAY
    _saved(tmp_path, monkeypatch, "Hydroblast", at=counted_at)
    _counted(monkeypatch, count)

    result = get_count(tmp_path, "pauper")

    assert [m.name for m in result.cards] == ["Hydroblast"]
    # Still the old time, so the export can tell how old the count is,
    # and still the day of the old count's newest decks
    assert result.counted_at == counted_at
    assert result.decks_to == "2026-11-01"
    # Nor is the saved count replaced
    assert read_count(tmp_path, "pauper") == result
    assert "Could not count the pauper decks" in caplog.text


def test_a_failed_count_with_none_before_fails(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    _counted(monkeypatch, None)

    with pytest.raises(RuntimeError, match="pauper decks were never counted"):
        get_count(tmp_path, "pauper")


# Validated before the saved count is read, so a leftover count for a
# format no longer in config can't be served silently
@pytest.mark.parametrize("saved", [False, True])
def test_an_unknown_format_fails(
    tmp_path: Path, monkeypatch: MonkeyPatch, saved: bool
) -> None:
    if saved:
        save_count(tmp_path, "legacy", DeckCount([MetaEntry("Brainstorm", 1)], None))
    asked = _counted(monkeypatch, [MetaEntry("Brainstorm", 1)])

    with pytest.raises(ValueError, match="legacy"):
        get_count(tmp_path, "legacy")
    assert asked == []


def test_commander_is_ranked_from_scryfalls_card_data(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    asked = _counted(monkeypatch, [MetaEntry("Ponder", 1)])
    read: list[tuple[Path, str, int]] = []

    def fake_ranks(path: Path, format_name: str, limit: int) -> list[MetaEntry]:
        read.append((path, format_name, limit))
        return [MetaEntry("Sol Ring", 1), MetaEntry("Command Tower", 2)]

    monkeypatch.setattr("meta_morphis.meta.service.read_edhrec_ranks", fake_ranks)

    result = get_count(tmp_path, "commander", Path("cards.jsonl.gz"))

    assert [m.name for m in result.cards] == ["Sol Ring", "Command Tower"]
    assert read == [(Path("cards.jsonl.gz"), "commander", 1000)]
    # Not counted from Magic Online's decklists
    assert asked == []
    # Scryfall doesn't say how recent EDHREC's rank is
    assert result.decks_to is None
    assert read_count(tmp_path, "commander") == result


def test_a_count_sent_is_used_however_old(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "COUNTS_SENT", True)
    counted_at = int(time.time()) - 5 * config.DAY
    _saved(tmp_path, monkeypatch, "Hydroblast", at=counted_at)
    asked = _counted(monkeypatch, [MetaEntry("Ponder", 1)])

    result = get_count(tmp_path, "pauper")

    assert [m.name for m in result.cards] == ["Hydroblast"]
    # Still its own time, so the export reports a count that stopped
    # coming
    assert result.counted_at == counted_at
    assert asked == []


def test_a_count_never_sent_fails(tmp_path: Path, monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setattr(config, "COUNTS_SENT", True)
    asked = _counted(monkeypatch, [MetaEntry("Ponder", 1)])

    with pytest.raises(RuntimeError, match="No count of the pauper decks was sent"):
        get_count(tmp_path, "pauper")
    assert asked == []


def test_commander_is_ranked_here_when_counts_are_sent(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "COUNTS_SENT", True)
    monkeypatch.setattr(
        "meta_morphis.meta.service.read_edhrec_ranks",
        lambda path, format_name, limit: [MetaEntry("Sol Ring", 1)],
    )

    result = get_count(tmp_path, "commander", Path("cards.jsonl.gz"))

    assert [m.name for m in result.cards] == ["Sol Ring"]


@pytest.mark.parametrize("sent", [False, True])
def test_cedh_is_counted_here_from_topdeck(
    tmp_path: Path, monkeypatch: MonkeyPatch, sent: bool
) -> None:
    # Whether or not Magic Online's counts are sent from another computer:
    # those are mtgo.com's only
    monkeypatch.setattr(config, "COUNTS_SENT", sent)
    asked = _counted(monkeypatch, [MetaEntry("Ponder", 1)])
    monkeypatch.setattr(
        "meta_morphis.meta.service.count_topdeck_cards",
        lambda: DeckCount([MetaEntry("Sol Ring", 1, 98.5, 1)], date(2026, 12, 13)),
    )

    result = get_count(tmp_path, "cedh")

    assert [m.name for m in result.cards] == ["Sol Ring"]
    assert result.decks_to == "2026-12-13"
    assert asked == []
    assert read_count(tmp_path, "cedh") == result
