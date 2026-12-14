"""Each format's last count of its decks, in a JSON file of its own in
COUNTS_DIR - see config.py. A run soon after the last uses it instead of
counting again, and so does a run that can't count the decks - see
get_count.

Only the last count is kept, and it can be made again from the
decklists kept in data/. So a file saved in an older shape is treated as
no count at all and counted again, rather than upgraded.
"""

import json
import logging
import time
from dataclasses import asdict, dataclass
from pathlib import Path

from meta_morphis import config
from meta_morphis.models.meta import MetaEntry
from meta_morphis.utils.files import write_json

from .decklists import DeckCount

log = logging.getLogger(__name__)


@dataclass
class SavedCount:
    """A format's count of its decks, and when it was made. The fields
    are saved in this order, so the file opens with the time and day."""

    # When the decks were counted, as Unix time
    counted_at: int
    # The day every deck up to was counted, the newest with an event,
    # e.g. "2026-11-19", which the app shows - see DeckCount. None for a
    # format ranked by EDHREC.
    decks_to: str | None
    # Every card played, most played first - see rank_cards
    cards: list[MetaEntry]


def read_count(counts_dir: Path, format_name: str) -> SavedCount | None:
    """The format's last count, or None if it was never counted or its
    file is in an older shape"""
    path = counts_dir / f"{format_name}.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return SavedCount(
            counted_at=data["counted_at"],
            decks_to=data["decks_to"],
            cards=[MetaEntry(**entry) for entry in data["cards"]],
        )
    except FileNotFoundError:
        return None
    except (ValueError, KeyError, TypeError) as e:
        log.warning(
            f"Can't read {path}, so the {format_name} decks are counted again: {e!r}"
        )
        return None


def save_count(counts_dir: Path, format_name: str, count: DeckCount) -> SavedCount:
    """Saves the format's count, made now, in place of the last one"""
    saved = SavedCount(
        counted_at=int(time.time()),
        decks_to=count.decks_to.isoformat() if count.decks_to else None,
        cards=count.cards,
    )
    counts_dir.mkdir(parents=True, exist_ok=True)
    write_json(counts_dir / f"{format_name}.json", asdict(saved))
    return saved


def is_fresh(saved: SavedCount) -> bool:
    """Whether the count is recent enough to use without counting the
    decks again - see META_REFRESH_RATE"""
    age = time.time() - saved.counted_at
    # A negative age means the count was saved by a clock that ran ahead:
    # not fresh, or counting would stop until time caught up with it
    return 0 <= age <= config.META_REFRESH_RATE
