"""The search file, data/search.json: a short row for every card in the
files of every card (see export_every_card in export.py), with what
the app's filters pick and order cards by - colors, mana value,
type line, the formats it is legal in, when it was first printed,
EDHREC's rank, and how much each format plays it - and the other names
a player may enter it by. Each card in the
every-card files has these too, but the files are split in 256, so a
filter would load them all.

Each row is an array rather than an object, so the field names aren't
repeated on 32,000 cards: a NamedTuple here, which json writes as an
array, and a tuple type in the app's web/src/lib/search.ts.
"""

import itertools
import json
import logging
from collections.abc import Iterable
from pathlib import Path
from typing import NamedTuple, TypedDict

from meta_morphis import config
from meta_morphis.export_card import SHOWN_NAMES, ExportCard, Played
from meta_morphis.utils.files import write_file
from meta_morphis.utils.text import card_count

log = logging.getLogger(__name__)


class SearchRow(NamedTuple):
    """One card of the search file: each field as ExportCard's of the
    same name, but also_named"""

    oracle_id: str
    name: str
    colors: str
    mana_value: float
    type_line: str
    legal_in: list[str]
    first_printed: str | None
    edhrec_rank: int | None
    played: dict[str, Played]
    # The other full names a player may enter the card by (see also_named)
    also_named: list[str]


class SearchFile(TypedDict):
    # Sorted by name
    cards: list[SearchRow]


# Final Fantasy's summons print "Summon:" before the name, which the app
# leaves out of a few (SHOWN_NAMES) and a player may leave out of any:
# "Esper Maduin", "Bahamut"
SUMMON = "Summon: "

# Each shortened name of SHOWN_NAMES, and Scryfall's: a decklist from
# elsewhere names the card as Scryfall does
SCRYFALL_NAMES = {shown: full for full, shown in SHOWN_NAMES.items()}


def side_names(side: str) -> list[str]:
    """The names one side of a card may be entered by, its name in the
    app first: Scryfall's too, and a summon's without "Summon:" """
    full = SCRYFALL_NAMES.get(side, side)
    short = full.removeprefix(SUMMON)
    return list(dict.fromkeys([side, full, short]))


def also_named(name: str) -> list[str]:
    """The full names a card may be entered by besides `name`, the app's:
    each side by any of its names, joined by " // " as the app joins them.
    Esper Origins // Esper Maduin is also Esper Origins // Summon: Esper
    Maduin, Scryfall's name; Summon: Bahamut is also Bahamut. Empty for
    almost every card."""
    sides = [side_names(side) for side in name.split(" // ")]
    names = [" // ".join(each) for each in itertools.product(*sides)]
    # The first is every side's name in the app: `name` itself
    return names[1:]


def search_row(built: ExportCard) -> SearchRow:
    """A card's row, from what export_every_card wrote for it"""
    return SearchRow(
        oracle_id=built["oracle_id"],
        name=built["name"],
        colors=built["colors"],
        mana_value=built["mana_value"],
        type_line=built["type_line"],
        legal_in=built["legal_in"],
        first_printed=built["first_printed"],
        edhrec_rank=built["edhrec_rank"],
        played=built["played"],
        also_named=also_named(built["name"]),
    )


def build_search(exported: Iterable[ExportCard]) -> SearchFile:
    """A row for each card in the every-card files - `exported`, as
    export_every_card returns them - so each card a filter finds can be
    loaded from them"""
    rows = [search_row(built) for built in exported]
    # Sorted so the file doesn't reshuffle between runs
    return {"cards": sorted(rows, key=lambda row: row.name)}


def write_search(data: SearchFile, out_dir: Path) -> Path:
    """Writes the search file to SEARCH_FILE in `out_dir`, one card a
    line: indented as the other files, each of a row's fields would take
    a line of its own"""
    rows = ",\n".join(
        json.dumps(row, ensure_ascii=False, separators=(",", ":"))
        for row in data["cards"]
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / config.SEARCH_FILE
    write_file(path, '{"cards": [\n' + rows + "\n]}\n")
    played = {
        format_name: sum(format_name in row.played for row in data["cards"])
        for format_name in config.FORMATS
    }
    log.info(
        f"Wrote {path}: {card_count(len(data['cards']))}, played in "
        + ", ".join(f"{name} {count}" for name, count in played.items())
    )
    return path
