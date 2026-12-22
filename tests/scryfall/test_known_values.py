from typing import Any

from meta_morphis import card_layout, export_card
from meta_morphis.scryfall.bulk import NOT_CARDS, RARITY_LETTERS, SET_TYPES_LEFT_OUT
from meta_morphis.scryfall.known_values import (
    KNOWN_VALUES,
    TYPE_WORDS,
    changed_values,
)


def _printing(name: str = "Some Card", **extra: Any) -> dict[str, Any]:
    return {
        "name": name,
        "games": ["paper"],
        "layout": "normal",
        "frame": "2015",
        "border_color": "black",
        "type_line": "Instant",
        **extra,
    }


def _every_known_value() -> list[dict[str, Any]]:
    """Printings that have every known value and type word between them"""
    return [
        _printing(type_line=" ".join(sorted(TYPE_WORDS))),
        _printing(frame_effects=sorted(KNOWN_VALUES["frame_effects"])),
        *(
            _printing(**{field: value})
            for field in ("layout", "frame", "border_color", "set_type", "rarity")
            for value in KNOWN_VALUES[field]
        ),
    ]


def test_nothing_is_reported_while_every_value_is_known() -> None:
    assert changed_values(_every_known_value()) == []


def test_a_new_value_is_reported_with_some_of_its_cards() -> None:
    printings = _every_known_value() + [
        # Two printings of one card count once
        *(_printing(name, layout="siege") for name in ["D", "B", "B", "A", "C"]),
        _printing("Solo, the One", frame_effects=["legendary", "glow"]),
    ]
    assert changed_values(printings) == [
        '- layout "siege" is new, on 4 cards (A; B; C; ...)',
        '- frame_effects "glow" is new, on 1 card (Solo, the One)',
    ]


def test_a_known_value_on_no_card_is_reported() -> None:
    # The battles' case: each saga given as another layout
    printings = [p for p in _every_known_value() if p["layout"] != "saga"]
    assert changed_values(printings) == ['- layout "saga" is on no card any more']


def test_a_type_word_on_no_card_is_reported_but_a_new_one_is_not() -> None:
    [types, *others] = _every_known_value()
    types["type_line"] = types["type_line"].replace("Battle", "Skirmish")
    assert changed_values([types, *others]) == [
        '- "Battle" is on no type line any more'
    ]


def test_type_words_are_found_on_faces_too() -> None:
    [types, *others] = _every_known_value()
    types["card_faces"] = [{"type_line": types.pop("type_line")}]
    assert changed_values([types, *others]) == []


def test_digital_printings_dont_count() -> None:
    printings = _every_known_value() + [_printing(layout="hologram", games=["arena"])]
    assert changed_values(printings) == []


def test_a_field_of_another_shape_is_reported_as_gone() -> None:
    printings = [
        {**printing, "frame": {"year": 2015}} for printing in _every_known_value()
    ]
    assert changed_values(printings) == [
        f'- frame "{frame}" is on no card any more'
        for frame in sorted(KNOWN_VALUES["frame"])
    ]


def test_the_values_the_code_decides_by_are_known() -> None:
    """A value in the code's own tables but not in the lists would be
    missed when Scryfall stops using it"""
    layouts = (
        NOT_CARDS
        | card_layout.USUAL_ART_LAYOUTS
        | card_layout.BACK_ART_LAYOUTS
        | card_layout.ONE_NAME_LAYOUTS
        | card_layout.PART_COLUMNS.keys()
        | set(export_card.POWER_TOUGHNESS_LAYOUTS)
    )
    # "battle" is the app's own by now: see layout_of in models/card.py
    assert layouts - {"battle"} <= KNOWN_VALUES["layout"]
    frames = card_layout.ART_BOXES.keys() | card_layout.NAME_AREAS.keys()
    assert frames <= KNOWN_VALUES["frame"]
    effects = card_layout.LEFT_ICON_BACKS | card_layout.NAME_AFTER_ICON.keys()
    assert effects <= KNOWN_VALUES["frame_effects"]
    assert set(export_card.MAIN_TYPES) <= TYPE_WORDS
    assert SET_TYPES_LEFT_OUT <= KNOWN_VALUES["set_type"]
    # Every rarity has its letter in the search file
    assert RARITY_LETTERS.keys() == KNOWN_VALUES["rarity"]
