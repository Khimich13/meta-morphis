"""Which set each smaller one came out with: Bloomburrow Commander with
Bloomburrow, Strixhaven's Mystical Archive with Strixhaven. The filter by
set lists it right after that set (see search_sets in export_search.py).
The file of every printing doesn't say, only Scryfall's list of sets.
"""

import logging

from meta_morphis.utils.http import RequestUnavailable

from .client import fetch_sets

log = logging.getLogger(__name__)

# The kinds of set (Scryfall's set_type) whose cards are also found in the
# boosters of the set they belong to: the bonus sheets; the Commander
# decks, whose cards come in Collector Boosters, and the "Eternal" sets
# that take their place in some releases (The Hobbit's); and the
# expansions within another, The Big Score and Time Spiral's Timeshifted.
# Scryfall doesn't say which cards those are: its `booster` is false for
# all the Commander decks, and even for the Mystical Archive. Left out are
# sets sold by themselves, which it also gives a set: Foundations
# Jumpstart, Clue Edition, gift packs, foreign reprints.
TYPES_IN_BOOSTERS = {"masterpiece", "commander", "eternal", "expansion"}
# Found in boosters too, but of the kind (draft_innovation) Jumpstart is:
# the old-frame cards of Modern Horizons 1 and 2 in the next one's
ALSO_IN_BOOSTERS = {"h1r", "h2r"}


def fetch_parent_sets() -> dict[str, str]:
    """The code of the set each smaller one came out with, by its own:
    "sta" and "blc" are "stx" and "blb". One of several sets, such as
    Special Guests, or of none, as the yearly Commander decks before 2020,
    isn't here. Empty when Scryfall can't be reached: they are then listed
    among the other sets until the next run."""
    try:
        sets = fetch_sets()
    except RequestUnavailable as e:
        log.warning(
            f"Could not ask Scryfall for its sets ({e}) - the Commander decks "
            "and bonus sheets aren't listed after theirs"
        )
        return {}
    return {
        each["code"]: each["parent_set_code"]
        for each in sets or []
        if each.get("parent_set_code")
        and (
            each.get("set_type") in TYPES_IN_BOOSTERS
            or each["code"] in ALSO_IN_BOOSTERS
        )
    }
