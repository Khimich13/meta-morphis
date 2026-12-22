"""The values of Scryfall's card data the export knows, to notice when
Scryfall changes them (issue #96). The code decides by these values where
things are on a card's picture, and a value it doesn't know raises no
error: the card just shows wrong. By 2026-12-17 Scryfall gave battles the
layout "transform" instead of "battle", and nothing failed.

Each export compares the lists below with Scryfall's file, and a
difference marks the run as failed, so GitHub emails about it - see
export.py. When it does, look at the cards it names, change the code if
they need it, and then change the list here, so the report stops.
"""

from collections.abc import Iterable
from typing import Any

# Every value of these fields on a paper card, on 2026-12-17. Most are
# decided by somewhere in the code; the others are here because they were
# seen and need nothing, so only a new one is reported.
KNOWN_VALUES: dict[str, set[str]] = {
    # Not "battle", which no card has any more. The code still knows it
    # (layout_of in models/card.py), so if it comes back, add it here.
    "layout": {
        "adventure",
        "art_series",
        "augment",
        "case",
        "class",
        "double_faced_token",
        "emblem",
        "flip",
        "front_card",
        "host",
        "leveler",
        "meld",
        "modal_dfc",
        "mutate",
        "normal",
        "planar",
        "prepare",
        "prototype",
        "reversible_card",
        "saga",
        "scheme",
        "split",
        "token",
        "transform",
        "vanguard",
    },
    "frame": {"1993", "1997", "2003", "2015", "future"},
    "frame_effects": {
        "colorshifted",
        "companion",
        "compasslanddfc",
        "convertdfc",
        "devoid",
        "draft",
        "enchantment",
        "etched",
        "extendedart",
        "fandfc",
        "fullart",
        "inverted",
        "legendary",
        "lesson",
        "miracle",
        "mooneldrazidfc",
        "originpwdfc",
        "shatteredglass",
        "showcase",
        "snow",
        "spree",
        "sunmoondfc",
        "surgefoil",
        "tombstone",
        "translucent",
        "upsidedowndfc",
        "waxingandwaningmoondfc",
    },
    "border_color": {"black", "borderless", "gold", "silver", "white", "yellow"},
    # Each set's kind: the filter that picks cards by set leaves some out
    # (SET_TYPES_LEFT_OUT in bulk.py), so a new one must be sorted there
    "set_type": {
        "archenemy",
        "arsenal",
        "box",
        "commander",
        "core",
        "draft_innovation",
        "duel_deck",
        "eternal",
        "expansion",
        "from_the_vault",
        "funny",
        "masterpiece",
        "masters",
        "memorabilia",
        "minigame",
        "planechase",
        "premium_deck",
        "promo",
        "spellbook",
        "starter",
        "token",
        "vanguard",
    },
    # Each one has a letter in the search file (RARITY_LETTERS in bulk.py),
    # so a new one must be given one there. No paper card is "bonus".
    "rarity": {"common", "mythic", "rare", "special", "uncommon"},
}

# The words the code looks for on type lines. Only checked to be still
# there: most sets bring new words, nearly all of them creature types.
TYPE_WORDS = {
    "Artifact",
    "Attraction",
    "Basic",
    "Battle",
    "Creature",
    "Enchantment",
    "Instant",
    "Land",
    "Planeswalker",
    "Room",
    "Saga",
    "Sorcery",
    "Spacecraft",
    "Stickers",
}

# How many cards with a new value are named, to look at
NEW_VALUE_EXAMPLES = 3


def changed_values(printings: Iterable[dict[str, Any]]) -> list[str]:
    """A line for each difference between the lists above and these
    printings, all of Scryfall's: a value never seen before, with some of
    its cards by name, and a known one no card has any more. Only paper
    printings count, as the app shows no others."""
    # The names of the cards with each value, by field. Only a new
    # value's are kept; a known one is just there.
    found: dict[str, dict[str, set[str]]] = {field: {} for field in KNOWN_VALUES}
    words: set[str] = set()
    for printing in printings:
        if "paper" not in (printing.get("games") or []):
            continue
        for field, known in KNOWN_VALUES.items():
            for value in _values(printing, field):
                names = found[field].setdefault(value, set())
                if value not in known:
                    names.add(str(printing.get("name")))
        words.update(_type_words(printing))

    lines: list[str] = []
    for field, known in KNOWN_VALUES.items():
        for value in sorted(found[field].keys() - known):
            names = found[field][value]
            # Not commas, which some names have
            examples = "; ".join(sorted(names)[:NEW_VALUE_EXAMPLES])
            more = "; ..." if len(names) > NEW_VALUE_EXAMPLES else ""
            cards = "card" if len(names) == 1 else "cards"
            lines.append(
                f'- {field} "{value}" is new, on {len(names)} {cards} '
                f"({examples}{more})"
            )
        for value in sorted(known - found[field].keys()):
            lines.append(f'- {field} "{value}" is on no card any more')
    for word in sorted(TYPE_WORDS - words):
        lines.append(f'- "{word}" is on no type line any more')
    return lines


def _values(printing: dict[str, Any], field: str) -> list[str]:
    """The printing's values of a field: frame_effects is a list, the
    others one value. Anything but text is left out: a field that changes
    its shape has all its known values reported as gone."""
    value = printing.get(field)
    values = value if isinstance(value, list) else [value]
    return [value for value in values if isinstance(value, str)]


def _type_words(printing: dict[str, Any]) -> set[str]:
    """The words of the printing's type line, or of its faces' when only
    they have one, as a reversible card's"""
    faces = printing.get("card_faces")
    parts = [printing, *(faces if isinstance(faces, list) else [])]
    lines = (part.get("type_line") for part in parts if isinstance(part, dict))
    return {word for line in lines if isinstance(line, str) for word in line.split()}
