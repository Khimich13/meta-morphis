"""The search file, data/search.json: a short row for every card in the
files of every card (see export_every_card in export.py), with what
the app's filters pick and order cards by - colors, mana value,
type line, the formats it is legal in, when it was first printed,
EDHREC's rank, how much each format plays it and the sets it was
printed in, with its rarity in each - and the other names a player may
enter it by. Each card in the every-card files has these too, but the
files are split in 256, so a filter would load them all.

Each row is an array rather than an object, so the field names aren't
repeated on 32,000 cards: a NamedTuple here, which json writes as an
array, and a tuple type in the app's web/src/lib/search.ts.
"""

import itertools
import json
import logging
from collections import Counter
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import NamedTuple, TypedDict

from meta_morphis import config
from meta_morphis.export_card import SHOWN_NAMES, ExportCard, Played
from meta_morphis.models.card import Card, PrintedIn
from meta_morphis.utils.files import write_file
from meta_morphis.utils.text import card_count

log = logging.getLogger(__name__)


class SearchRow(NamedTuple):
    """One card of the search file: each field as ExportCard's of the
    same name, but also_named, printed_in and rarities"""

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
    # The code of each set it was printed in (see Card.printed_in), sorted:
    # the filter by set. Not in the every-card files, which have no use
    # for it.
    printed_in: list[str]
    # The card's rarities in each of those sets, in the same order: a
    # letter each, "c", "u", "r", "m" or "s" for special, nearly always
    # one (see PrintedIn.rarities). The filter by rarity.
    rarities: list[str]


class SearchSet(TypedDict):
    """A set the filter by set offers: one that some card was printed in"""

    # Scryfall's code for it, as a row's printed_in has it: "blb"
    code: str
    # "Bloomburrow"
    name: str
    # The code of the set it came out with, which it is listed after:
    # "blb" for Bloomburrow Commander. None for most.
    belongs_to: str | None


class SearchFile(TypedDict):
    # The expansions and core sets first, then the others, each newest
    # first, but a set that belongs to another right after it (see
    # search_sets)
    sets: list[SearchSet]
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


def search_row(built: ExportCard, card: Card) -> SearchRow:
    """A card's row, from what export_every_card wrote for it and the
    Card it was built from"""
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
        printed_in=[printed.code for printed in card.printed_in],
        rarities=[printed.rarities for printed in card.printed_in],
    )


def search_sets(
    printed: Iterable[PrintedIn], parents: Mapping[str, str]
) -> list[SearchSet]:
    """Every set of `printed` - each card's sets, all together - the
    regular ones first (PrintedIn.main), then the others, each newest
    first, then A to Z. But a set that came out with another, as Commander
    decks and bonus sheets do, comes right after it: `parents` has the
    other's code by its own (see scryfall/sets.py). One whose other set no
    card was printed in stays in its place. A set's day is the one most of
    its cards were printed on, the earliest of a tie: nearly all of an
    expansion's cards came out on its release day, but Secret Lair's over
    years."""
    days: dict[str, Counter[str]] = {}
    names: dict[str, str] = {}
    main: set[str] = set()
    for each in printed:
        days.setdefault(each.code, Counter())[each.released_at] += 1
        names[each.code] = each.name
        if each.main:
            main.add(each.code)
    day = {
        code: min(counted, key=lambda one: (-counted[one], one))
        for code, counted in days.items()
    }
    # Sorted by name, then again by day, newest first, which keeps the
    # names' order among the sets of a day, then the regular sets put
    # first, which keeps that order within each kind
    in_order = sorted(names, key=lambda code: names[code])
    in_order.sort(key=lambda code: day[code], reverse=True)
    in_order.sort(key=lambda code: code not in main)
    # Last, each set that belongs to another moved to its place, after it
    belongs_to = {
        code: parent
        for code, parent in parents.items()
        if {code, parent} <= names.keys()
    }
    place = {code: index for index, code in enumerate(in_order)}
    # A set that belongs to none is its own release
    release = {code: code for code in in_order} | belongs_to
    in_order.sort(key=lambda code: (place[release[code]], code in belongs_to))
    return [
        {"code": code, "name": names[code], "belongs_to": belongs_to.get(code)}
        for code in in_order
    ]


def build_search(
    exported: Iterable[ExportCard],
    cards: Mapping[str, Card],
    parents: Mapping[str, str],
) -> SearchFile:
    """A row for each card in the every-card files - `exported`, as
    export_every_card returns them - so each card a filter finds can be
    loaded from them. `cards` is what they were built from, by oracle
    id, for the sets they were printed in, and `parents` the set each
    smaller one came out with, for the order of the sets."""
    rows = [search_row(built, cards[built["oracle_id"]]) for built in exported]
    sets = search_sets(
        (printed for row in rows for printed in cards[row.oracle_id].printed_in),
        parents,
    )
    # Sorted so the file doesn't reshuffle between runs
    return {"sets": sets, "cards": sorted(rows, key=lambda row: row.name)}


def write_search(data: SearchFile, out_dir: Path) -> Path:
    """Writes the search file to SEARCH_FILE in `out_dir`, one card a
    line: indented as the other files, each of a row's fields would take
    a line of its own"""
    rows = ",\n".join(
        json.dumps(row, ensure_ascii=False, separators=(",", ":"))
        for row in data["cards"]
    )
    sets = json.dumps(data["sets"], ensure_ascii=False, separators=(",", ":"))
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / config.SEARCH_FILE
    write_file(path, '{"sets": ' + sets + ',\n"cards": [\n' + rows + "\n]}\n")
    played = {
        format_name: sum(format_name in row.played for row in data["cards"])
        for format_name in config.FORMATS
    }
    log.info(
        f"Wrote {path}: {card_count(len(data['cards']))} "
        f"from {len(data['sets'])} sets, played in "
        + ", ".join(f"{name} {count}" for name, count in played.items())
    )
    return path
