from typing import Any

import pytest
from pytest import MonkeyPatch

from meta_morphis.scryfall import sets
from meta_morphis.scryfall.sets import fetch_parent_sets
from meta_morphis.utils.http import RequestUnavailable


def test_a_set_found_in_anothers_boosters_belongs_to_it(
    monkeypatch: MonkeyPatch,
) -> None:
    found: list[dict[str, Any]] = [
        {"code": "stx", "set_type": "expansion"},
        {"code": "sta", "set_type": "masterpiece", "parent_set_code": "stx"},
        {"code": "blc", "set_type": "commander", "parent_set_code": "blb"},
        {"code": "h2r", "set_type": "draft_innovation", "parent_set_code": "mh3"},
        # Spans several sets, so it has none
        {"code": "spg", "set_type": "masterpiece"},
        # Sold by itself
        {"code": "j25", "set_type": "draft_innovation", "parent_set_code": "fdn"},
    ]
    monkeypatch.setattr(sets, "fetch_sets", lambda: found)
    assert fetch_parent_sets() == {"sta": "stx", "blc": "blb", "h2r": "mh3"}


def test_no_set_belongs_to_another_when_scryfall_cant_be_reached(
    monkeypatch: MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    def fail() -> None:
        raise RequestUnavailable("server error 500")

    monkeypatch.setattr(sets, "fetch_sets", fail)
    assert fetch_parent_sets() == {}
    assert "Could not ask Scryfall for its sets" in caplog.text
