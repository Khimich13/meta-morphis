from typing import Any

import pytest

from meta_morphis import card_layout, name_in_text
from meta_morphis.card_layout import (
    art_box,
    art_past_crop,
    face_of,
    horizontal_sides,
    title_name_box,
)
from meta_morphis.models.card import Card
from tests.cards import TITLE, _card, _english, _raw, _transform, _walker, _with_spell


@pytest.mark.parametrize(
    "frame, box",
    [
        ("1993", [0.113, 0.094, 0.781, 0.449]),
        ("1997", [0.119, 0.100, 0.764, 0.443]),
        ("2003", [0.088, 0.119, 0.826, 0.435]),
        ("2015", [0.079, 0.114, 0.840, 0.440]),
    ],
)
def test_art_box_follows_the_frame(frame: str, box: list[float]) -> None:
    assert art_box(Card.from_raw(_raw("Card", frame=frame, type_line="Instant"))) == box


def test_art_box_of_sagas_classes_and_planeswalkers() -> None:
    saga = Card.from_raw(
        _raw("Urza's Saga", layout="saga", type_line="Enchantment Land — Urza's Saga")
    )
    talent = Card.from_raw(
        _raw("Stormchaser's Talent", layout="class", type_line="Enchantment — Class")
    )
    short = Card.from_raw(
        _raw(
            "Teferi",
            type_line="Legendary Planeswalker — Teferi",
            oracle_text="Static.\n+1: One.\n−3: Two.",
        )
    )
    long = Card.from_raw(
        _raw(
            "Jace",
            type_line="Legendary Planeswalker — Jace",
            oracle_text="Static.\n+1: One.\n−1: Two.\n−8: Three.",
        )
    )
    assert art_box(saga) == [0.502, 0.113, 0.418, 0.724]
    assert art_box(talent) == [0.076, 0.113, 0.418, 0.724]
    assert art_box(short) == [0.072, 0.101, 0.850, 0.451]
    assert art_box(long) == [0.073, 0.101, 0.849, 0.382]


def test_art_box_of_a_double_faced_saga_is_its_front_side() -> None:
    fable = Card.from_raw(
        {
            **_raw(
                "Fable of the Mirror-Breaker // Reflection of Kiki-Jiki",
                layout="transform",
            ),
            "card_faces": [
                {
                    "name": "Fable of the Mirror-Breaker",
                    "type_line": "Enchantment — Saga",
                },
                {
                    "name": "Reflection of Kiki-Jiki",
                    "type_line": "Enchantment Creature — Goblin",
                },
            ],
        }
    )
    assert art_box(fable) == [0.502, 0.113, 0.418, 0.724]


def test_art_box_of_a_flip_card_is_in_its_middle() -> None:
    erayo = Card.from_raw(
        {
            **_raw(
                "Erayo, Soratami Ascendant // Erayo's Essence",
                layout="flip",
                frame="2003",
            ),
            "card_faces": [
                {
                    "name": "Erayo, Soratami Ascendant",
                    "type_line": "Legendary Creature — Moonfolk Monk",
                },
                {
                    "name": "Erayo's Essence",
                    "type_line": "Legendary Enchantment",
                },
            ],
        }
    )
    assert art_box(erayo) == [0.085, 0.314, 0.827, 0.344]


@pytest.mark.parametrize("layout", ["mutate", "prototype", "leveler", "meld"])
def test_art_box_of_layouts_that_differ_in_the_text_box_is_the_frames(
    layout: str,
) -> None:
    modern = Card.from_raw(_raw("Card", layout=layout, type_line="Creature"))
    old = Card.from_raw(_raw("Card", layout=layout, frame="2003", type_line="Creature"))
    assert art_box(modern) == [0.079, 0.114, 0.840, 0.440]
    assert art_box(old) == [0.088, 0.119, 0.826, 0.435]


def test_art_box_of_old_and_melded_planeswalkers() -> None:
    def walker(frame: str, layout: str = "normal") -> Card:
        return Card.from_raw(
            _raw(
                "Walker",
                frame=frame,
                layout=layout,
                type_line="Legendary Planeswalker — Someone",
                oracle_text="+1: One.\n−3: Two.\n−8: Three.",
            )
        )

    assert art_box(walker("2003")) == [0.079, 0.101, 0.841, 0.471]
    assert art_box(walker("1997")) == [0.119, 0.100, 0.764, 0.443]


def test_art_box_of_a_melded_card_runs_to_its_sides() -> None:
    def meld(name: str, type_line: str) -> Card:
        return Card.from_raw(
            _raw(
                name,
                layout="meld",
                type_line=type_line,
                oracle_text="Flying.",
                all_parts=[
                    {"component": "meld_part", "name": "Bruna, the Fading Light"},
                    {"component": "meld_result", "name": "Brisela"},
                ],
            )
        )

    assert art_box(meld("Brisela", "Creature")) == [0.050, 0.114, 0.912, 0.439]
    urza = meld("Brisela", "Legendary Planeswalker — Urza")
    assert art_box(urza) == [0.050, 0.095, 0.912, 0.382]
    # One of the two melded: the usual box
    bruna = meld("Bruna, the Fading Light", "Creature")
    assert art_box(bruna) == [0.079, 0.114, 0.840, 0.440]


def test_art_box_of_an_aftermath_card_is_its_first_halfs() -> None:
    rags = Card.from_raw(
        _raw(
            "Rags // Riches",
            layout="split",
            type_line="Sorcery // Sorcery",
            keywords=["Aftermath"],
        )
    )
    assert art_box(rags) == [0.079, 0.114, 0.842, 0.222]


def test_art_box_of_the_future_frame_follows_where_it_comes_from() -> None:
    def future(**extra: Any) -> Card:
        return Card.from_raw(
            _raw("Future Card", frame="future", type_line="Creature", **extra)
        )

    future_sight = [0.215, 0.123, 0.724, 0.431]
    assert art_box(future(set="fut", collector_number="48")) == future_sight
    assert art_box(future(set="plst", collector_number="FUT-87")) == future_sight
    full_art = future(set="fut", collector_number="49", full_art=True)
    assert art_box(full_art) == [0.148, 0.125, 0.769, 0.692]
    # Mystery Booster 2's are cut where the modern frame's are
    modern = future(set="mb2", collector_number="144")
    assert art_box(modern) == [0.079, 0.114, 0.840, 0.440]


def test_art_box_of_a_borderless_card_runs_to_its_sides() -> None:
    def borderless(type_line: str, layout: str = "normal") -> Card:
        return Card.from_raw(
            _raw("Card", border_color="borderless", layout=layout, type_line=type_line)
        )

    assert art_box(borderless("Creature")) == [0.0, 0.114, 1.0, 0.439]
    assert art_past_crop(borderless("Creature"))
    # A saga keeps its own box, Scryfall's cut
    saga = borderless("Enchantment — Saga", layout="saga")
    assert art_box(saga) == [0.502, 0.113, 0.418, 0.724]
    assert not art_past_crop(saga)
    assert not art_past_crop(Card.from_raw(_raw("Card", type_line="Creature")))


def test_art_box_of_an_attraction_runs_to_its_sides() -> None:
    attraction = Card.from_raw(
        _raw(
            "Information Booth",
            border_color="black",
            set_type="funny",
            type_line="Artifact — Attraction",
        )
    )
    assert art_box(attraction) == [0.0, 0.114, 1.0, 0.439]
    assert art_past_crop(attraction)


def test_art_box_of_an_extended_art_card_runs_to_its_sides() -> None:
    extended = Card.from_raw(
        _raw(
            "Card",
            border_color="black",
            frame_effects=["legendary", "extendedart"],
            type_line="Legendary Creature",
        )
    )
    assert art_box(extended) == [0.0, 0.114, 1.0, 0.439]
    assert art_past_crop(extended)


def test_art_box_of_a_borderless_planeswalker_spans_the_card() -> None:
    def walker(abilities: int) -> Card:
        return Card.from_raw(
            _raw(
                "Walker",
                border_color="borderless",
                type_line="Legendary Planeswalker — Walker",
                oracle_text="\n".join(["+1: Draw a card."] * abilities),
            )
        )

    assert art_box(walker(3)) == [0.0, 0.101, 1.0, 0.451]
    assert art_box(walker(4)) == [0.0, 0.101, 1.0, 0.382]
    assert art_past_crop(walker(4))


def test_no_art_box_without_a_single_measured_one() -> None:
    split = Card.from_raw(
        _raw("Wear // Tear", layout="split", type_line="Instant // Instant")
    )
    # The "future" frame in a set not measured
    future = Card.from_raw(
        _raw("Future Card", frame="future", set="mbc", type_line="Creature")
    )
    old_walker = Card.from_raw(
        _raw("Old Walker", frame="1993", type_line="Planeswalker — Someone")
    )
    unknown = Card.from_raw(
        _raw("New Layout", layout="something_new", type_line="Creature")
    )
    assert art_box(split) is None
    assert art_box(future) is None
    assert art_box(old_walker) is None
    assert art_box(unknown) is None


@pytest.mark.parametrize(
    "frame, box",
    [
        ("1993", [0.075, 0.033, 0.823, 0.058]),
        ("1997", [0.085, 0.048, 0.813, 0.046]),
        ("2003", [0.08, 0.05, 0.818, 0.054]),
        ("2015", [0.08, 0.052, 0.828, 0.051]),
    ],
)
def test_name_box_follows_the_frame(frame: str, box: list[float]) -> None:
    # A land: no mana cost, so the name's area runs to near the bar's end
    card = _english("Ice Tunnel", frame=frame, oracle_text="Tap: Add one mana.")
    assert title_name_box(card) == box


def test_name_box_ends_before_the_mana_cost() -> None:
    # Three symbols of 0.0515, and the gap of 0.02, before 0.928
    card = _english(
        "Lórien Revealed", mana_cost="{3}{U}{U}", oracle_text="Draw three cards."
    )
    assert title_name_box(card) == [0.08, 0.052, 0.6735, 0.051]


def test_name_box_starts_after_an_icon() -> None:
    lesson = _english("Firebending Lesson", mana_cost="{R}", frame_effects=["lesson"])
    tombstone = _english("Lava Dart", frame="1997", frame_effects=["tombstone"])
    assert title_name_box(lesson) == [0.165, 0.052, 0.6915, 0.051]
    assert title_name_box(tombstone) == [0.105, 0.048, 0.793, 0.046]


def test_a_planeswalkers_text_is_read_from_its_artworks_bottom() -> None:
    for lines, top in (
        (3, card_layout.PLANESWALKER_TEXT_TOP),
        (4, card_layout.PLANESWALKER_LONG_TEXT_TOP),
    ):
        walker = Card.from_raw(
            _raw(
                "Teferi, Time Raveler",
                lang="en",
                type_line="Legendary Planeswalker — Teferi",
                oracle_text="\n".join(["Draw a card."] * lines),
            )
        )
        box = art_box(walker)
        assert box is not None
        assert round(box[1] + box[3], 3) == top
        assert card_layout.areas_to_read(walker)[0][1] == top


def test_a_saga_class_or_case_has_a_name_box_like_a_normal_card() -> None:
    for layout in ("saga", "class", "case"):
        assert title_name_box(_english("Some Card", layout=layout)) == TITLE


def test_a_transform_saga_is_read_as_a_saga() -> None:
    fable = face_of(
        _transform(
            {"name": "Fable of the Mirror-Breaker", "type_line": "Enchantment — Saga"}
        ),
        0,
    )
    assert fable.layout == "saga"
    assert fable.name == "Fable of the Mirror-Breaker"


def test_a_planeswalkers_name_box_is_higher_and_thinner() -> None:
    # Three symbols of 0.0485, and the gap of 0.02, before 0.921
    walker = Card.from_raw(
        _raw(
            "Teferi, Time Raveler",
            lang="en",
            mana_cost="{1}{W}{U}",
            type_line="Legendary Planeswalker — Teferi",
        )
    )
    assert title_name_box(walker) == [0.072, 0.042, 0.6835, 0.04]


def test_no_name_box_for_more_than_one_name_another_language_or_frame() -> None:
    adventure = _english("Bonecrusher Giant // Stomp", layout="adventure")
    french = Card.from_raw(_raw("Triskelion", lang="fr", type_line="Artifact Creature"))
    future = _english("Future Card", frame="future")
    # Only the modern frame's planeswalkers are measured
    old_walker = Card.from_raw(
        _raw(
            "Garruk Wildspeaker",
            lang="en",
            frame="2003",
            type_line="Legendary Planeswalker — Garruk",
        )
    )
    assert title_name_box(old_walker) is None
    assert title_name_box(adventure) is None
    assert title_name_box(french) is None
    assert title_name_box(future) is None


def test_horizontal_sides() -> None:
    upright = Card.from_raw(_raw("Counterspell"))
    split = Card.from_raw(_raw("Wear // Tear", layout="split", keywords=["Fuse"]))
    aftermath = Card.from_raw(
        _raw("Commit // Memory", layout="split", keywords=["Aftermath"])
    )
    battle = Card.from_raw(
        {
            **_raw("Invasion of Gobakhan"),
            "image_uris": None,
            "layout": "transform",
            "card_faces": [
                {
                    "name": "Invasion of Gobakhan",
                    "type_line": "Battle — Siege",
                    "image_uris": {"grid": "front.webp", "art": "art/front.webp"},
                },
                {
                    "name": "Lightshield Array",
                    "type_line": "Artifact",
                    "image_uris": {"grid": "back.webp", "art": "art/back.webp"},
                },
            ],
        }
    )
    assert horizontal_sides(upright) == [False]
    assert horizontal_sides(split) == [True]
    assert horizontal_sides(aftermath) == [False]
    # Only the front of a battle is printed sideways
    assert horizontal_sides(battle) == [True, False]


def test_areas_to_read_follow_the_layout() -> None:
    assert card_layout.areas_to_read(_card()) == [(0.07, 0.60, 0.93, 0.94)]
    # A "Summon" type line is read with the text
    old = _card(type_line="Creature — Masticore", released_at="1998-01-01")
    assert card_layout.areas_to_read(old) == [(0.07, 0.55, 0.93, 0.94)]
    # Text left of the artwork, or right of it
    saga = _card(
        name="The Misty Mountains Cold", layout="saga", type_line="Enchantment — Saga"
    )
    talent = _card(
        name="Stormchaser's Talent", layout="class", type_line="Enchantment — Class"
    )
    assert card_layout.areas_to_read(saga) == [(0.07, 0.11, 0.50, 0.84)]
    assert card_layout.areas_to_read(talent) == [(0.50, 0.11, 0.93, 0.84)]
    # The type line too, when it has a word of the name
    urzas = _card(
        name="Urza's Saga", layout="saga", type_line="Enchantment Land — Urza's Saga"
    )
    assert card_layout.areas_to_read(urzas) == [
        (0.07, 0.11, 0.50, 0.84),
        (0.07, 0.84, 0.93, 0.905),
    ]


def test_a_planeswalkers_type_line_is_read_with_its_text() -> None:
    # Right below the artwork, which is shorter with four lines or more
    assert card_layout.areas_to_read(_walker()) == [(0.07, 0.552, 0.93, 0.94)]
    long_text = _walker(oracle_text="+1: One.\n−1: Two.\n−3: Three.\n−8: Four.")
    assert card_layout.areas_to_read(long_text) == [(0.07, 0.483, 0.93, 0.94)]


def test_each_part_of_a_card_with_a_spell_is_a_card_by_itself() -> None:
    whole = _with_spell("prepare")
    main, spell = card_layout.part_of(whole, 0), card_layout.part_of(whole, 1)
    assert (main.name, main.mana_cost) == ("Jadzi, Steward of Fate", "{2}{U}")
    assert (spell.name, spell.mana_cost) == ("Oracle's Gift", "{X}{X}{U}")
    assert spell.raw["oracle_text"] == "Create X 0/0 Fractal creature tokens."
    assert [card_layout.part_index(card) for card in (main, spell)] == [0, 1]
    # Not a part: the card as a whole, or any other card
    assert card_layout.part_index(whole) is None
    assert card_layout.part_index(_card()) is None
    # Both share the picture: the spell is kept apart
    assert name_in_text.saved_key(main) == "printing"
    assert name_in_text.saved_key(spell) == "printing/spell"


def test_a_flip_cards_half_is_read_in_its_own_text_box() -> None:
    whole = _card(
        name="Initiate of Blood // Goka the Unjust",
        layout="flip",
        card_faces=[
            {"name": name, "type_line": "Creature — Ogre Shaman"}
            for name in ("Initiate of Blood", "Goka the Unjust")
        ],
    )
    upright, flipped = card_layout.part_of(whole, 0), card_layout.part_of(whole, 1)
    assert [card_layout.flip_index(card) for card in (upright, flipped, whole)] == [
        0,
        1,
        None,
    ]
    assert card_layout.is_flipped_half(flipped)
    assert not card_layout.is_flipped_half(upright)
    assert card_layout.areas_to_read(upright) == [(0.07, 0.121, 0.93, 0.250)]
    # On the picture turned around
    assert card_layout.areas_to_read(flipped) == [(0.07, 0.149, 0.93, 0.274)]
    # Both share the picture: the flipped half is kept apart
    assert name_in_text.saved_key(upright) == "printing"
    assert name_in_text.saved_key(flipped) == "printing/flipped"
    # Its Oracle text may say "Goka" where the card prints the whole name
    assert name_in_text.may_show_name_in_text(flipped)


def test_turned_around_places_a_box_on_the_picture_upside_down() -> None:
    box = [0.08, 0.1, 0.826, 0.0382]
    assert card_layout.turned_around(box) == [0.094, 0.8618, 0.826, 0.0382]
    assert card_layout.turned_around(card_layout.turned_around(box)) == box


def test_a_part_is_read_in_its_own_half_of_the_text_box_first() -> None:
    prepare = _with_spell("prepare")
    assert card_layout.areas_to_read(card_layout.part_of(prepare, 0)) == [
        (0.07, 0.60, 0.50, 0.94),
        (0.50, 0.72, 0.93, 0.94),
    ]
    assert card_layout.areas_to_read(card_layout.part_of(prepare, 1)) == [
        (0.50, 0.72, 0.93, 0.94),
        (0.07, 0.60, 0.50, 0.94),
    ]
    # An adventure's spell is on the left
    adventure = card_layout.part_of(_with_spell("adventure"), 1)
    assert card_layout.areas_to_read(adventure)[0] == (0.07, 0.72, 0.50, 0.94)
