"""The search file, data/search.json: a short row for every card in the
files of every card (see export_every_card in export.py), with what
lists made from filters pick and order cards by - colors, mana value,
type line, the formats it is legal in, when it was first printed,
EDHREC's rank, and how much each format plays it. The every-card files
have none of that, and are split in 256, so a filter would load them
all.

Each row is an array rather than an object, so the field names aren't
repeated on 32,000 cards: a NamedTuple here, which json writes as an
array, and a tuple type in the app's web/src/lib/search.ts.
"""

import json
import logging
from collections.abc import Iterable
from pathlib import Path
from typing import NamedTuple, TypedDict

from meta_morphis import config
from meta_morphis.export_card import ExportCard
from meta_morphis.meta.saved_count import SavedCount
from meta_morphis.models.card import Card
from meta_morphis.utils.files import write_file
from meta_morphis.utils.text import card_count, normalize_name

log = logging.getLogger(__name__)

# The colors in the order Magic writes them: "UR", never "RU"
COLOR_ORDER = "WUBRG"


class Played(NamedTuple):
    """How much one format plays one card, from the format's count of
    its decks - see get_count"""

    # Its place in the count, 1 for the most played. A name in the count
    # that is no card, such as a misspelling, keeps its place, so a
    # place may be skipped.
    rank: int
    # The share of decks that play it, in percent: 45.2. None for a
    # format ranked by EDHREC (EDHREC_FORMATS), which counts no decks.
    percent: float | None


class SearchRow(NamedTuple):
    """One card of the search file"""

    oracle_id: str
    # As in the every-card files - see shown_name
    name: str
    # The card's own colors, not its color identity, as letters in
    # COLOR_ORDER: "UR" on Fire // Ice, "" on a colorless card. A
    # double-faced card's are its front's, as it is in hand: Westvale
    # Abbey is colorless, though its back is black.
    colors: str
    # Scryfall's mana value: both halves added up on a split card, the
    # front's on a double-faced card. Written 3, not 3.0.
    mana_value: float
    # The front's whole type line: "Legendary Creature — Goblin Warrior"
    type_line: str
    # The formats of FORMATS it is legal in, in that order
    legal_in: list[str]
    # The day it was first printed, e.g. "1993-08-05"; a day still to
    # come on a card being previewed. None if Scryfall gives no day.
    first_printed: str | None
    # EDHREC's rank, which Scryfall's data carries: 1 for the most
    # played in Commander. None for a card EDHREC doesn't rank.
    edhrec_rank: int | None
    # How much each format plays it, by format: only the formats whose
    # count has it, so {} for a card no format plays
    played: dict[str, Played]


class SearchFile(TypedDict):
    # Sorted by name
    cards: list[SearchRow]


def played_cards(
    counts: dict[str, SavedCount], cards: dict[str, Card]
) -> dict[str, dict[str, Played]]:
    """How much each format plays each card, by format and oracle id:
    every card its count has, not only the LIST_SIZE its lists take.
    `cards` is what read_cards found for the counts' names. A card two
    names lead to, such as its own and its name on Magic Online, keeps
    the first, as pick_cards does."""
    played: dict[str, dict[str, Played]] = {}
    for format_name, count in counts.items():
        by_card = played.setdefault(format_name, {})
        for rank, entry in enumerate(count.cards, start=1):
            card = cards.get(normalize_name(entry.name))
            if card and card.oracle_id and card.oracle_id not in by_card:
                by_card[card.oracle_id] = Played(rank, entry.percent)
    return played


def search_row(
    built: ExportCard, card: Card, played: dict[str, dict[str, Played]]
) -> SearchRow | None:
    """The row of a card, from what export_every_card wrote for it and the
    card it was built from. None for a card without a mana value: none
    on 2026-12-01, as Scryfall gives every card one, so broken data."""
    if card.cmc is None:
        return None
    # A whole number as one, so the file has 3 rather than 3.0
    mana_value = float(card.cmc)
    if mana_value.is_integer():
        mana_value = int(mana_value)
    front = card.gameplay_faces()[0]
    legalities = card.raw.get("legalities")
    if not isinstance(legalities, dict):
        legalities = {}
    edhrec_rank = card.raw.get("edhrec_rank")
    oracle_id = built["oracle_id"]
    return SearchRow(
        oracle_id=oracle_id,
        name=built["name"],
        colors="".join(color for color in COLOR_ORDER if color in front.colors),
        mana_value=mana_value,
        type_line=front.type_line,
        legal_in=[name for name in config.FORMATS if legalities.get(name) == "legal"],
        first_printed=card.first_printed,
        edhrec_rank=edhrec_rank if isinstance(edhrec_rank, int) else None,
        played={
            format_name: by_card[oracle_id]
            for format_name, by_card in played.items()
            if oracle_id in by_card
        },
    )


def build_search(
    exported: Iterable[ExportCard],
    cards: dict[str, Card],
    played: dict[str, dict[str, Played]],
) -> SearchFile:
    """A row for each card in the every-card files - `exported`, as
    export_every_card returns them - so each card a filter finds can be
    loaded from them. `cards` are the cards they were built from, by
    oracle id, and `played` what played_cards found."""
    rows: list[SearchRow] = []
    left_out: list[str] = []
    for built in exported:
        row = search_row(built, cards[built["oracle_id"]], played)
        if row is None:
            left_out.append(built["name"])
        else:
            rows.append(row)
    if left_out:
        log.warning(
            f"Leaving {card_count(len(left_out))} with no mana value out of the "
            f"search file: {', '.join(sorted(left_out))}"
        )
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
