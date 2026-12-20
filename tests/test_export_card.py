from typing import Any

import pytest

from meta_morphis.card_layout import title_name_box
from meta_morphis.export_card import (
    NOT_PLAYED,
    BackSide,
    CardHalf,
    ExportCard,
    Played,
    PlayedCards,
    back_side,
    build_card,
    cost_part,
    creature_type,
    flip_halves,
    main_type,
    name_boxes,
    names_alike,
    power_toughness,
    shown_name,
    spell_part,
    split_halves,
)
from meta_morphis.models.card import Card
from meta_morphis.name_in_text import ReadText
from meta_morphis.scryfall.meld import MeldBack
from tests.cards import TITLE, _english, _raw, _ReadAs, _transform, _typed


def test_build_card_single_faced() -> None:
    card = Card.from_raw(_raw("Hydroblast", oracle_id="b94c0336", type_line="Instant"))
    expected: ExportCard = {
        "oracle_id": "b94c0336",
        "name": "Hydroblast",
        "images": ["grid/id-Hydroblast.webp"],
        "large_images": ["large/id-Hydroblast.jpg"],
        "art_box": [0.079, 0.114, 0.840, 0.440],
        "name_box": None,
        "name_text_boxes": [],
        "art": "art/id-Hydroblast.webp",
        "artist": "Some Artist",
        "art_from": None,
        "horizontal": [False],
        "aftermath": False,
        "flip": False,
        "melded_from": [],
        "melds_into": None,
        "meld_half": None,
        "back": None,
        "spell": None,
        "halves": None,
        "type": "instant",
        "cost": None,
        "power_toughness": None,
        "creature_type": None,
        "colors": "",
        "mana_value": 1,
        "type_line": "Instant",
        "legal_in": [],
        "first_printed": None,
        "edhrec_rank": None,
        "played": {},
    }
    assert build_card(card) == expected


def _built(card: Card, played: PlayedCards = NOT_PLAYED) -> ExportCard:
    built = build_card(card, played=played)
    assert built is not None
    return built


def test_a_card_has_what_filters_pick_it_by() -> None:
    card = Card.from_raw(
        _raw(
            "Fire // Ice",
            oracle_id="fire",
            # As Scryfall gives them, not in WUBRG order
            colors=["R", "U"],
            cmc=4.0,
            type_line="Instant // Instant",
            card_faces=[
                {"name": "Fire", "type_line": "Instant", "mana_cost": "{1}{R}"},
                {"name": "Ice", "type_line": "Instant", "mana_cost": "{1}{U}"},
            ],
            legalities={
                "standard": "not_legal",
                "commander": "legal",
                "pauper": "banned",
                "modern": "legal",
                "vintage": "legal",
            },
            edhrec_rank=1234,
        )
    )
    card.first_printed = "2001-06-04"
    played = {"modern": {"fire": Played(40, 2.5)}, "pioneer": {"other": Played(1, 9)}}

    built: dict[str, object] = dict(_built(card, played))

    assert {key: built[key] for key in FILTER_FIELDS} == {
        "colors": "UR",
        "mana_value": 4,
        # Every face's
        "type_line": "Instant // Instant",
        # Only those the app teaches, in their order
        "legal_in": ["modern", "commander"],
        "first_printed": "2001-06-04",
        "edhrec_rank": 1234,
        # Only the formats that play it
        "played": {"modern": Played(40, 2.5)},
    }


FILTER_FIELDS = [
    "colors",
    "mana_value",
    "type_line",
    "legal_in",
    "first_printed",
    "edhrec_rank",
    "played",
]


def test_a_double_faced_card_is_filtered_by_its_front_and_every_type_line() -> None:
    card = Card.from_raw(
        {
            **_raw("Westvale Abbey // Ormendahl, Profane Prince", oracle_id="abbey"),
            "id": "w1",
            "layout": "transform",
            "cmc": 0.0,
            "card_faces": [
                {
                    "name": "Westvale Abbey",
                    "type_line": "Land",
                    "colors": [],
                    "image_uris": {"grid": "grid/w1.webp", "art": "art/w1.webp"},
                },
                {
                    "name": "Ormendahl, Profane Prince",
                    "type_line": "Legendary Creature — Demon",
                    "colors": ["B"],
                    "image_uris": {"grid": "grid/back/w1.webp"},
                },
            ],
        }
    )
    built = _built(card)
    assert (built["colors"], built["mana_value"], built["type_line"]) == (
        "",
        0,
        "Land // Legendary Creature — Demon",
    )


def test_a_half_mana_value_is_kept() -> None:
    # Little Girl, from Unhinged
    assert _built(Card.from_raw(_raw("Little Girl", cmc=0.5)))["mana_value"] == 0.5


def test_build_card_falls_back_to_jpg_images() -> None:
    card = Card.from_raw(
        _raw(
            "Old Card",
            image_uris={
                "normal": "normal/id-Old Card.jpg",
                "art_crop": "art_crop/id-Old Card.jpg",
            },
        )
    )
    built = build_card(card)
    assert built is not None
    assert built["images"] == ["normal/id-Old Card.jpg"]
    assert built["art"] == "art_crop/id-Old Card.jpg"
    # No large picture: the app zooms into the normal one
    assert built["large_images"] == []


def test_build_card_double_faced_has_both_pictures() -> None:
    card = Card.from_raw(
        {
            "id": "24c0d87b",
            "oracle_id": "c0957e5e",
            "name": "Fable of the Mirror-Breaker // Reflection of Kiki-Jiki",
            "artist": "Joseph Meehan",
            "cmc": 3.0,
            "card_faces": [
                {
                    "name": "Fable of the Mirror-Breaker",
                    "type_line": "Enchantment — Saga",
                    "image_uris": {
                        "grid": "front/24c0d87b.webp",
                        "large": "large/front/24c0d87b.jpg",
                        "art": "art/front/24c0d87b.webp",
                    },
                },
                {
                    "name": "Reflection of Kiki-Jiki",
                    "type_line": "Enchantment Creature",
                    "image_uris": {
                        "grid": "back/24c0d87b.webp",
                        "large": "large/back/24c0d87b.jpg",
                        "art": "art/back/24c0d87b.webp",
                    },
                },
            ],
        }
    )
    built = build_card(card)
    assert built is not None
    assert built["images"] == ["front/24c0d87b.webp", "back/24c0d87b.webp"]
    assert built["large_images"] == [
        "large/front/24c0d87b.jpg",
        "large/back/24c0d87b.jpg",
    ]
    # The artwork asked about is the front side's, or the back's
    assert built["art"] == "art/front/24c0d87b.webp"
    assert built["artist"] == "Joseph Meehan"
    assert built["back"] == {
        "art": "art/back/24c0d87b.webp",
        "artist": "Joseph Meehan",
        # Not a layout whose back is measured
        "art_box": None,
        "art_from": None,
        "name_box": None,
        "name_text_boxes": [],
        "type": "creature",
    }
    # The question about the front's full picture names the front's type
    assert built["type"] == "enchantment"


def _double_faced(layout: str, back: dict[str, Any], **extra: Any) -> Card:
    return Card.from_raw(
        {
            **_raw("Front // Back", layout=layout, **extra),
            "card_faces": [
                {
                    "name": "Front",
                    "type_line": "Creature — Human",
                    "artist": "Front Artist",
                    "image_uris": {
                        "grid": "front/id-Front // Back.webp",
                        "art": "art/front/id-Front // Back.webp",
                    },
                },
                {
                    "name": "Back",
                    "type_line": "Creature — Horror",
                    "artist": "Back Artist",
                    "image_uris": {
                        "grid": "back/id-Front // Back.webp",
                        "art": "art/back/id-Front // Back.webp",
                    },
                    **back,
                },
            ],
        }
    )


def _battle(**extra: Any) -> Card:
    """A battle as Scryfall gives it: a card that turns over, its front a
    Battle"""
    card = _double_faced("transform", {}, **extra)
    card.raw["card_faces"][0]["type_line"] = "Battle — Siege"
    return Card.from_raw(card.raw)


def test_the_back_side_has_its_own_artwork_artist_and_art_box() -> None:
    back = back_side(
        _double_faced("transform", {}, lang="en", released_at="2021-09-24")
    )
    expected: BackSide = {
        "art": "art/back/id-Front // Back.webp",
        "artist": "Back Artist",
        "art_box": [0.079, 0.114, 0.840, 0.440],
        "art_from": None,
        # Its icon on the right, as without a frame effect for one on the
        # left
        "name_box": [0.08, 0.052, 0.75, 0.051],
        "name_text_boxes": [],
        "type": "creature",
    }
    assert back == expected
    # The back's own kind of card: a saga creature, like Summon: Esper
    # Maduin, or a planeswalker, like Ajani, Nacatl Avenger
    saga = back_side(
        _double_faced(
            "transform", {"type_line": "Enchantment Creature — Saga Elemental"}
        )
    )
    walker = back_side(
        _double_faced(
            "transform",
            {"type_line": "Legendary Planeswalker — Ajani", "oracle_text": "+1: X"},
        )
    )
    assert saga and saga["art_box"] == [0.502, 0.208, 0.419, 0.548]
    assert walker and walker["art_box"] == [0.072, 0.101, 0.850, 0.451]
    assert saga["type"] == "creature"
    assert walker["type"] == "planeswalker"
    # A modal double-faced card's back has the usual art box too
    modal = back_side(_double_faced("modal_dfc", {"type_line": "Land"}))
    assert modal and modal["art_box"] == [0.079, 0.114, 0.840, 0.440]
    assert modal["type"] == "land"


def test_a_borderless_back_keeps_its_art_box_as_the_front_does() -> None:
    # Welcome to . . . // Jurassic Park: asked by its artwork only, as a
    # borderless printing, but both sides' artwork sits where a box says
    welcome = _double_faced(
        "transform",
        {
            "name": "Jurassic Park",
            "type_line": "Legendary Land",
            "image_uris": {
                "grid": "back/id-Front // Back.webp",
                "large": "large/back/id-Front // Back.jpg",
                "art": "art/back/id-Front // Back.webp",
            },
        },
        border_color="borderless",
    )
    welcome.raw["card_faces"][0]["type_line"] = "Enchantment — Saga"
    built = build_card(Card.from_raw(welcome.raw))
    assert built is not None and built["back"] is not None
    assert built["art_box"] == [0.502, 0.113, 0.418, 0.724]
    # The back's artwork runs out to the card's sides, past Scryfall's cut
    assert built["back"]["art_box"] == [0.0, 0.114, 1.0, 0.439]
    assert built["back"]["art_from"] == {
        "picture": "large/back/id-Front // Back.jpg",
        "box": [0.0, 0.114, 1.0, 0.439],
    }
    # Nothing else is placed on it
    assert built["back"]["name_box"] is None


def test_summon_esper_maduin_is_cut_from_its_large_picture() -> None:
    # Scryfall's artwork of it has text above and below
    esper = _double_faced(
        "transform",
        {
            "name": "Summon: Esper Maduin",
            "type_line": "Enchantment Creature — Saga Elemental",
            "image_uris": {
                "grid": "back/id-Front // Back.webp",
                "large": "large/back/id-Front // Back.jpg",
                "art": "art/back/id-Front // Back.webp",
            },
        },
    )
    back = back_side(esper)
    assert back and back["art_from"] == {
        "picture": "large/back/id-Front // Back.jpg",
        "box": [0.502, 0.208, 0.419, 0.548],
    }
    # Scryfall's artwork stays, for when the app can't cut its own
    assert back["art"] == "art/back/id-Front // Back.webp"
    # Another saga creature keeps Scryfall's artwork alone
    other = back_side(
        _double_faced(
            "transform",
            {
                "type_line": "Enchantment Creature — Saga Elemental",
                "image_uris": {
                    "grid": "back/id-Front // Back.webp",
                    "large": "large/back/id-Front // Back.jpg",
                    "art": "art/back/id-Front // Back.webp",
                },
            },
        )
    )
    assert other and other["art_from"] is None


RAGS_RICHES = [("Rags", "{2}{B}{B}", "Sorcery"), ("Riches", "{5}{U}{U}", "Sorcery")]


def test_an_aftermath_card_is_asked_by_either_halfs_artwork() -> None:
    rags = _split(
        "Rags // Riches",
        RAGS_RICHES,
        keywords=["Aftermath"],
        type_line="Sorcery // Sorcery",
    )
    built = build_card(rags)
    assert built
    # Scryfall's artwork of it holds both halves', side by side, the
    # first one wider; the second lands on the bottom half, turned
    art = "art/id-Rags // Riches.webp"
    expected: list[CardHalf] = [
        {
            "name": "Rags",
            "name_box": None,
            "name_text_boxes": [],
            "other_name_box": None,
            "type": "sorcery",
            "art_from": {"picture": art, "box": [0.0, 0.0, 0.611, 1.0]},
            "art_box": [0.079, 0.114, 0.842, 0.222],
        },
        {
            "name": "Riches",
            "name_box": None,
            "name_text_boxes": [],
            "other_name_box": None,
            "type": "sorcery",
            "art_from": {"picture": art, "box": [0.615, 0.0, 0.385, 1.0]},
            "art_box": [0.552, 0.565, 0.283, 0.346],
        },
    ]
    assert built["halves"] == expected
    # Each half is cut from `art`: nothing from the large picture
    assert built["art_from"] is None
    assert built["art_box"] == [0.079, 0.114, 0.842, 0.222]


def test_an_aftermath_card_is_upright_but_marked_to_read_its_second_half() -> None:
    rags = _split("Rags // Riches", RAGS_RICHES, keywords=["Aftermath"])
    wear_tear = _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"])
    built = build_card(rags)
    assert built and built["horizontal"] == [False] and built["aftermath"]
    split = build_card(wear_tear)
    assert split and split["horizontal"] == [True] and not split["aftermath"]


def test_a_melded_cards_artwork_is_cut_from_its_large_picture() -> None:
    # Its artwork runs out past Scryfall's cut, to the card's sides
    brisela = Card.from_raw(
        _raw(
            "Brisela, Voice of Nightmares",
            layout="meld",
            type_line="Legendary Creature — Eldrazi Angel",
            all_parts=[
                {"component": "meld_result", "name": "Brisela, Voice of Nightmares"}
            ],
        )
    )
    built = build_card(brisela)
    assert built and built["art_from"] == {
        "picture": "large/id-Brisela, Voice of Nightmares.jpg",
        "box": [0.050, 0.114, 0.912, 0.439],
    }


def test_a_melded_card_names_the_two_it_is_melded_from() -> None:
    # As Scryfall lists them on each of the three cards
    parts = [
        {"component": "meld_part", "name": "Bruna, the Fading Light"},
        {"component": "meld_result", "name": "Brisela, Voice of Nightmares"},
        {"component": "meld_part", "name": "Gisela, the Broken Blade"},
    ]

    def meld(name: str) -> ExportCard:
        return _built(
            Card.from_raw(
                _raw(name, layout="meld", type_line="Creature", all_parts=parts)
            )
        )

    brisela = meld("Brisela, Voice of Nightmares")
    assert brisela["melded_from"] == [
        "Bruna, the Fading Light",
        "Gisela, the Broken Blade",
    ]
    assert brisela["melds_into"] is None
    bruna = meld("Bruna, the Fading Light")
    assert bruna["melded_from"] == []
    assert bruna["melds_into"] == "Brisela, Voice of Nightmares"
    # Another card related to others, as a token maker is to its token
    maker = Card.from_raw(
        _raw(
            "Young Pyromancer",
            type_line="Creature",
            all_parts=[{"component": "token", "name": "Elemental"}],
        )
    )
    assert _built(maker)["melded_from"] == []
    assert _built(maker)["melds_into"] is None


def test_a_card_that_melds_has_the_melded_cards_picture_as_its_second_side() -> None:
    bruna = Card.from_raw(
        _raw("Bruna, the Fading Light", layout="meld", type_line="Creature")
    )
    bruna.meld_back = MeldBack("grid/brisela.webp", "large/brisela.jpg", "bottom")
    built = _built(bruna)
    assert built["images"] == [
        "grid/id-Bruna, the Fading Light.webp",
        "grid/brisela.webp",
    ]
    assert built["large_images"] == [
        "large/id-Bruna, the Fading Light.jpg",
        "large/brisela.jpg",
    ]
    assert built["horizontal"] == [False, False]
    assert built["meld_half"] == "bottom"
    # Never asked about: it has no back side for questions
    assert built["back"] is None
    # No large pictures when the melded card has none
    bruna.meld_back = MeldBack("grid/brisela.webp", None, "top")
    assert _built(bruna)["large_images"] == []


def test_summon_esper_maduin_is_named_without_summon() -> None:
    assert shown_name("Esper Origins // Summon: Esper Maduin") == (
        "Esper Origins // Esper Maduin"
    )
    # Every other name stays as it is
    assert shown_name("Fable of the Mirror-Breaker // Reflection of Kiki-Jiki") == (
        "Fable of the Mirror-Breaker // Reflection of Kiki-Jiki"
    )
    assert shown_name("Summon: Bahamut") == "Summon: Bahamut"


# Its back is upright in the usual frame
def test_a_battles_back_has_the_usual_art_box() -> None:
    back = back_side(_battle())
    assert back and back["art_box"] == [0.079, 0.114, 0.840, 0.440]


def test_no_back_side_without_its_artwork_or_artist_or_of_another_printing() -> None:
    no_art = _double_faced(
        "transform", {"image_uris": {"grid": "back/id-Front // Back.webp"}}
    )
    # A face without an artist takes the card's, so neither has one
    no_artist = _double_faced("transform", {"artist": None}, artist=None)
    other = _double_faced("transform", {"image_uris": {"art": "art/back/other.webp"}})
    assert back_side(no_art) is None
    assert back_side(no_artist) is None
    assert back_side(other) is None
    # The card itself is still asked by its front
    built = build_card(no_art)
    assert built is not None and built["back"] is None


def test_build_card_large_pictures_all_sides_or_none() -> None:
    # A back side without a large picture: none at all, never mixed sizes
    card = Card.from_raw(
        {
            "id": "x1",
            "oracle_id": "x",
            "name": "Front // Back",
            "artist": "A",
            "cmc": 3.0,
            "card_faces": [
                {
                    "name": "Front",
                    "type_line": "Creature",
                    "image_uris": {
                        "grid": "front/x1.webp",
                        "large": "large/front/x1.jpg",
                        "art": "art/front/x1.webp",
                    },
                },
                {
                    "name": "Back",
                    "type_line": "Creature",
                    "image_uris": {"grid": "back/x1.webp"},
                },
            ],
        }
    )
    built = build_card(card)
    assert built is not None
    assert built["large_images"] == []


IN_TEXT = [[0.1, 0.7, 0.2, 0.03]]


def test_the_name_in_the_text_is_covered_where_the_picture_shows_it() -> None:
    # In the rules text, in the flavor text, in lower case, or a legend's
    # short name
    in_text = _english(
        "Lava Dart", oracle_text="Lava Dart deals 1 damage to any target."
    )
    in_flavor = _english("Annul", flavor_text="Annul it all.")
    lower_case = _english(
        "Birds of Paradise",
        flavor_text="Long ago, birds of paradise littered the skies.",
    )
    legend = _english(
        "Ragavan, Nimble Pilferer",
        oracle_text="Whenever Ragavan deals combat damage, create a Treasure.",
    )
    for card in (in_text, in_flavor, lower_case, legend):
        assert name_boxes(card, _ReadAs(IN_TEXT)) == (title_name_box(card), IN_TEXT)
        # Not found everywhere for sure, or not read at all: not asked
        assert name_boxes(card, _ReadAs(None)) == (None, [])
        assert name_boxes(card) == (None, [])


def test_the_text_is_read_only_when_it_may_show_the_name() -> None:
    plain = _english("Counterspell", oracle_text="Counter target spell.")
    read = _ReadAs(IN_TEXT)
    assert name_boxes(plain, read) == (TITLE, [])
    assert read.cards == []


def test_a_planeswalkers_picture_is_always_read() -> None:
    # Its text never names it, but its type line does: "— Teferi"
    teferi = Card.from_raw(
        _raw(
            "Teferi, Time Raveler",
            lang="en",
            mana_cost="{1}{W}{U}",
            type_line="Legendary Planeswalker — Teferi",
            oracle_text="Each opponent can cast spells only as a sorcery.",
        )
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(teferi, read) == (title_name_box(teferi), IN_TEXT)
    assert read.cards == ["Teferi, Time Raveler"]
    # Not read, or not for sure: not asked
    assert name_boxes(teferi) == (None, [])


def test_the_text_is_read_for_a_word_of_the_name_in_the_flavor_text() -> None:
    # "Lórien" alone, with its accent and in the possessive, or a plural
    lorien = _english(
        "Lórien Revealed",
        oracle_text="Draw three cards.",
        flavor_text="Lórien's trees hide the Naith.",
    )
    frog = _english("Psychic Frog", flavor_text="Frogs croak.")
    # Only "of", too short to tell anything
    relic = _english("Relic of Progenitus", flavor_text="Made of bone.")
    read = _ReadAs([])
    for card in (lorien, frog, relic):
        name_boxes(card, read)
    assert read.cards == ["Lórien Revealed", "Psychic Frog"]


def test_the_text_is_read_for_an_old_printing_that_refers_to_itself() -> None:
    # Printed with its name where the Oracle text now says "this land"
    old = _english(
        "Volatile Fjord",
        oracle_text="This land enters tapped.",
        released_at="2021-02-05",
        set_type="expansion",
    )
    # A reprint keeps its old text, however new
    reprint = _english(
        "Baleful Strix",
        oracle_text="When this creature enters, draw a card.",
        released_at="2026-10-19",
        set_type="masters",
    )
    new = _english(
        "Seam Rip",
        oracle_text="When this enchantment enters, exile a card.",
        released_at="2025-08-01",
        set_type="expansion",
    )
    read = _ReadAs([])
    assert name_boxes(old, read) == (TITLE, [])
    assert name_boxes(reprint, read) == (TITLE, [])
    assert name_boxes(new, read) == (TITLE, [])
    assert read.cards == ["Volatile Fjord", "Baleful Strix"]


def test_the_text_is_read_for_a_summon_type_line() -> None:
    # "Summon Ball Lightning": an old creature's type line could be its name
    old = Card.from_raw(
        _raw(
            "Ball Lightning",
            lang="en",
            type_line="Creature — Elemental",
            released_at="1997-03-24",
            oracle_text="Trample",
        )
    )
    new = Card.from_raw(
        _raw(
            "Ball Lightning",
            lang="en",
            type_line="Creature — Elemental",
            released_at="2010-07-16",
            oracle_text="Trample",
        )
    )
    read = _ReadAs([])
    name_boxes(old, read)
    name_boxes(new, read)
    assert read.cards == ["Ball Lightning"]


def test_a_keyword_reminder_that_refers_to_itself_needs_no_reading() -> None:
    # A keyword's reminder text is printed "this card" on old printings too
    looting = _english(
        "Faithless Looting",
        keywords=["Flashback"],
        released_at="2019-06-14",
        set_type="masters",
        oracle_text="Draw two cards, then discard two cards.\n"
        "Flashback {2}{R} (You may cast this card from your graveyard for its "
        "flashback cost. Then exile it.)",
    )
    # Other reminder text may print the name
    arbor = _english(
        "Dryad Arbor",
        released_at="2024-08-02",
        set_type="masters",
        oracle_text="(This land isn't a spell, it's affected by summoning sickness, "
        'and it has "{T}: Add {G}.")',
    )
    assert name_boxes(looting) == (TITLE, [])
    assert name_boxes(arbor) == (None, [])


def test_the_text_is_read_for_a_class_or_case_that_refers_to_itself() -> None:
    # Printed "When Stormchaser's Talent enters" before Foundations
    talent = _english(
        "Stormchaser's Talent",
        layout="class",
        oracle_text="When this Class enters, create a token.",
        released_at="2024-08-02",
        set_type="expansion",
    )
    case = _english(
        "Case of the Uneaten Feast",
        layout="case",
        oracle_text="Solved — Sacrifice this Case: Return a creature card.",
        released_at="2024-02-09",
        set_type="expansion",
    )
    read = _ReadAs(IN_TEXT)
    for card in (talent, case):
        assert name_boxes(card, read) == (TITLE, IN_TEXT)
    assert read.cards == ["Stormchaser's Talent", "Case of the Uneaten Feast"]


def test_the_type_line_of_a_saga_is_read_when_it_has_a_word_of_the_name() -> None:
    # However new the printing: the name is in its type line
    urzas = Card.from_raw(
        _raw(
            "Urza's Saga",
            lang="en",
            layout="saga",
            type_line="Enchantment Land — Urza's Saga",
            oracle_text="I — This Saga gains an ability.",
            released_at="2030-01-01",
            set_type="expansion",
        )
    )
    other = _english(
        "The Misty Mountains Cold",
        layout="saga",
        oracle_text="I — Sacrifice this Saga.",
        released_at="2030-01-01",
        set_type="expansion",
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(urzas, read) == (TITLE, IN_TEXT)
    assert name_boxes(other, read) == (TITLE, [])
    assert read.cards == ["Urza's Saga"]


def test_a_transform_card_is_asked_by_its_front() -> None:
    # Its name starts after the icon, and ends before the front's mana cost
    delver = _transform(
        {
            "name": "Delver of Secrets",
            "mana_cost": "{U}",
            "oracle_text": "Transform this creature.",
        },
        released_at="2025-01-24",
        set_type="masters",
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(delver, read) == ([0.16, 0.052, 0.6965, 0.051], IN_TEXT)
    # Read for the front's own name, on the front's picture
    assert read.cards == ["Delver of Secrets"]


def test_a_transform_card_is_read_for_its_front_text_only() -> None:
    plain = _transform(
        {"name": "Plain Front", "oracle_text": "Flying"}, released_at="2021-09-24"
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(plain, read) == ([0.16, 0.052, 0.748, 0.051], [])
    assert read.cards == []


def test_a_transform_cards_back_is_asked_by_its_own_name() -> None:
    # Delver of Secrets' back: its icon on the right, where a mana cost
    # would be, and the name where a normal card's starts
    delver = _transform(
        {"name": "Delver of Secrets", "mana_cost": "{U}"},
        released_at="2021-09-24",
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(delver, read, side=1) == ([0.08, 0.052, 0.75, 0.051], [])
    # A sun and moon on the left, as on its front: the name starts after
    # it, and runs to the title bar's end
    glutton = _transform(
        {"name": "Graveyard Trespasser"},
        frame_effects=["sunmoondfc"],
        released_at="2021-09-24",
    )
    assert name_boxes(glutton, read, side=1) == ([0.16, 0.052, 0.748, 0.051], [])
    assert read.cards == []


def test_a_transform_cards_back_is_read_for_its_own_text() -> None:
    # Older than "this creature" printed as the Oracle text says it
    card = Card.from_raw(
        {
            **_raw("Front // Back", lang="en", layout="transform"),
            "released_at": "2021-09-24",
            "card_faces": [
                {"name": "Front", "type_line": "Creature — Human"},
                {
                    "name": "Back",
                    "type_line": "Creature — Horror",
                    "oracle_text": "Whenever this creature attacks, draw a card.",
                },
            ],
        }
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(card, read, side=1) == ([0.08, 0.052, 0.75, 0.051], IN_TEXT)
    assert read.cards == ["Back"]


def _modal(front: dict[str, Any], back: dict[str, Any]) -> Card:
    return Card.from_raw(
        {
            **_raw("Front // Back", lang="en", layout="modal_dfc"),
            "released_at": "2024-06-14",
            "set_type": "draft_innovation",
            "card_faces": [
                {"name": "Front", "type_line": "Instant", **front},
                {"name": "Back", "type_line": "Land", **back},
            ],
        }
    )


def test_a_modal_double_faced_card_is_asked_by_either_side() -> None:
    # Sink into Stupor // Soporific Springs: each side's name starts after
    # the icon on the left, and is read for in its own text only
    sink = _modal(
        {
            "name": "Sink into Stupor",
            "mana_cost": "{1}{U}{U}",
            "oracle_text": "Return target spell to its owner's hand.",
        },
        {"name": "Soporific Springs", "oracle_text": "{T}: Add {U}."},
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(sink, read) == ([0.16, 0.052, 0.5935, 0.051], [])
    assert name_boxes(sink, read, side=1) == ([0.16, 0.052, 0.748, 0.051], [])
    assert read.cards == []


def test_a_modal_double_faced_cards_sides_are_read_for_their_own_names() -> None:
    walters = _modal(
        {"name": "Jennifer Walters", "oracle_text": "Transform Jennifer Walters."},
        {"name": "The Sensational She-Hulk", "oracle_text": "Reach"},
    )
    read = _ReadAs(IN_TEXT)
    assert name_boxes(walters, read) == ([0.16, 0.052, 0.748, 0.051], IN_TEXT)
    assert name_boxes(walters, read, side=1) == ([0.16, 0.052, 0.748, 0.051], [])
    assert read.cards == ["Jennifer Walters"]


def test_a_battles_back_is_never_asked_by_its_picture() -> None:
    battle = _battle(lang="en")
    assert name_boxes(battle, side=1) == (None, [])


def test_the_cost_box_runs_from_its_first_symbol_to_the_bars_end() -> None:
    # Three symbols of 0.0515 before 0.928, 0.01 more on the left for the
    # shadow and 0.004 on the right for the rim
    card = _english("Lórien Revealed", mana_cost="{3}{U}{U}")
    assert cost_part(card) == {
        "mana_cost": "{3}{U}{U}",
        "box": [0.7635, 0.052, 0.1685, 0.051],
    }


def test_a_planeswalkers_cost_box_is_higher_and_thinner() -> None:
    # Three symbols of 0.0485 before 0.921, and the same room around
    walker = Card.from_raw(
        _raw(
            "Teferi, Time Raveler",
            mana_cost="{1}{W}{U}",
            type_line="Legendary Planeswalker — Teferi",
        )
    )
    assert cost_part(walker) == {
        "mana_cost": "{1}{W}{U}",
        "box": [0.7655, 0.042, 0.1595, 0.04],
    }


def test_a_cost_of_zero_is_asked_about() -> None:
    ornithopter = _english("Ornithopter", mana_cost="{0}")
    assert cost_part(ornithopter) == {
        "mana_cost": "{0}",
        "box": [0.8665, 0.052, 0.0655, 0.051],
    }


def test_the_1997_frames_cost_has_its_own_measures() -> None:
    # Three symbols of 0.052 before 0.926 - not the name's 0.046 and 0.918
    card = _english("Hypnotic Specter", mana_cost="{1}{B}{B}", frame="1997")
    assert cost_part(card) == {
        "mana_cost": "{1}{B}{B}",
        "box": [0.76, 0.048, 0.17, 0.046],
    }
    assert title_name_box(card) == [0.085, 0.048, 0.675, 0.046]


def test_no_cost_without_one_or_with_more_than_one_or_in_a_frame_not_measured() -> None:
    land = _english("Ice Tunnel")
    adventure = _english(
        "Bonecrusher Giant // Stomp", mana_cost="{2}{R}", layout="adventure"
    )
    transform = _english(
        "Delver of Secrets // Insectile Aberration", mana_cost="{U}", layout="transform"
    )
    future = _english("Future Card", mana_cost="{U}", frame="future")
    old_walker = Card.from_raw(
        _raw(
            "Garruk Wildspeaker",
            mana_cost="{2}{G}{G}",
            frame="2003",
            type_line="Legendary Planeswalker — Garruk",
        )
    )
    for card in [land, adventure, transform, future, old_walker]:
        assert cost_part(card) is None, card.name


def _creature(name: str, power: str, toughness: str, **extra: Any) -> Card:
    return Card.from_raw(
        _raw(
            name,
            type_line="Creature — Bird Horror",
            power=power,
            toughness=toughness,
            **extra,
        )
    )


def test_power_and_toughness_in_their_frames_box() -> None:
    strix = _creature("Baleful Strix", "1", "1")
    assert power_toughness(strix) == {
        "power": "1",
        "toughness": "1",
        "box": [0.8, 0.9, 0.118, 0.0368],
    }
    mongrel = _creature("Wild Mongrel", "2", "2", frame="2003")
    assert power_toughness(mongrel) == {
        "power": "2",
        "toughness": "2",
        "box": [0.765, 0.902, 0.138, 0.036],
    }


def test_an_adventures_power_and_toughness_are_its_main_parts() -> None:
    giant = Card.from_raw(
        _raw(
            "Bonecrusher Giant // Stomp",
            layout="adventure",
            card_faces=[
                {
                    "name": "Bonecrusher Giant",
                    "type_line": "Creature — Giant",
                    "power": "4",
                    "toughness": "3",
                },
                {"name": "Stomp", "type_line": "Instant — Adventure"},
            ],
        )
    )
    built = power_toughness(giant)
    assert built is not None
    assert (built["power"], built["toughness"]) == ("4", "3")


def test_no_power_and_toughness_asked_unless_whole_numbers_in_a_measured_box() -> None:
    goyf = _creature("Tarmogoyf", "*", "1+*")
    rumbler = _creature("Char-Rumbler", "-1", "3")
    old = _creature("Hypnotic Specter", "2", "2", frame="1997")
    spacecraft = Card.from_raw(
        _raw(
            "Uthros Scanship",
            type_line="Artifact — Spacecraft",
            power="4",
            toughness="4",
        )
    )
    transform = _double_faced("transform", {"power": "3", "toughness": "2"})
    instant = _english("Counterspell")
    for card in [goyf, rumbler, old, spacecraft, transform, instant]:
        assert power_toughness(card) is None, card.name


# Where the test set's symbol starts on the type line
SYMBOLS = {"tst": 0.87}


def test_creature_types_and_their_line_up_to_the_set_symbol() -> None:
    mage = _typed("Meddling Mage", "Creature — Human Wizard")
    # From the line's start to 3 pixels before the symbol
    assert creature_type(mage, SYMBOLS) == {
        "types": ["Human", "Wizard"],
        "box": [0.078, 0.569, 0.786, 0.043],
    }
    karn = _typed("Karn, Argent Defender", "Legendary Artifact Creature — Golem")
    built = creature_type(karn, SYMBOLS)
    assert built is not None
    assert built["types"] == ["Golem"]


def test_an_adventures_creature_types_are_its_main_parts() -> None:
    borrower = Card.from_raw(
        _raw(
            "Brazen Borrower // Petty Theft",
            layout="adventure",
            set="tst",
            card_faces=[
                {"name": "Brazen Borrower", "type_line": "Creature — Faerie Rogue"},
                {"name": "Petty Theft", "type_line": "Instant — Adventure"},
            ],
        )
    )
    built = creature_type(borrower, SYMBOLS)
    assert built is not None
    assert built["types"] == ["Faerie", "Rogue"]


def test_no_creature_types_asked_when_the_name_has_them_all() -> None:
    king = _typed("Goblin King", "Creature — Goblin")
    rats = _typed("Ravenous Rats", "Creature — Rat")
    # Asked: the name has the Goblin but not the Warrior
    warchief = _typed("Goblin Warchief", "Creature — Goblin Warrior")
    # Asked: a Rat is in "Pirate", but no word of the name starts with it
    pirate = _typed("Pirate Captain", "Creature — Rat")
    assert creature_type(king, SYMBOLS) is None
    assert creature_type(rats, SYMBOLS) is None
    assert creature_type(warchief, SYMBOLS) is not None
    assert creature_type(pirate, SYMBOLS) is not None


def test_no_creature_types_asked_of_other_cards_or_frames() -> None:
    old = _typed("Wild Mongrel", "Creature — Dog", frame="2003")
    transform = _double_faced("transform", {"power": "3", "toughness": "2"}, set="tst")
    instant = _english("Counterspell", set="tst")
    equipment = _typed("Bonesplitter", "Artifact — Equipment")
    kindred = _typed("Bitterblossom", "Kindred Enchantment — Faerie")
    for card in [old, transform, instant, equipment, kindred]:
        assert creature_type(card, SYMBOLS) is None, card.name


def test_no_creature_types_asked_without_the_sets_symbol_measured() -> None:
    mage = _typed("Meddling Mage", "Creature — Human Wizard")
    assert creature_type(mage, {}) is None
    assert creature_type(mage, {"tst": None}) is None


def test_build_card_without_id_or_picture_is_left_out() -> None:
    no_id = Card.from_raw(
        {"id": "1", "name": "No Id", "image_uris": {"grid": "x.webp"}}
    )
    no_picture = Card.from_raw({"id": "2", "oracle_id": "oid", "name": "No Picture"})
    assert build_card(no_id) is None
    assert build_card(no_picture) is None


def test_build_card_without_a_mana_value_is_left_out() -> None:
    assert build_card(Card.from_raw(_raw("No Cost", cmc=None))) is None


def test_build_card_without_art_or_artist_is_left_out() -> None:
    no_art = Card.from_raw(_raw("No Art", image_uris={"grid": "grid/id-No Art.webp"}))
    no_artist = Card.from_raw(_raw("No Artist", artist=None))
    assert build_card(no_art) is None
    assert build_card(no_artist) is None


# The full card shown after answering must be the same printing as the
# artwork in the question
def test_build_card_with_pictures_of_different_printings_is_left_out() -> None:
    mixed = Card.from_raw(
        _raw(
            "Mixed",
            image_uris={
                "grid": "grid/id-Mixed.webp",
                "art": "art/another-printing.webp",
            },
        )
    )
    assert build_card(mixed) is None


# A showcase printing, as a card with no regular one is shown in, and a
# silver-bordered one of a joke set: their frames aren't measured
NOT_MEASURED: list[dict[str, Any]] = [
    {"border_color": "black", "frame_effects": ["showcase"]},
    {"set": "unf", "set_type": "funny", "border_color": "silver"},
]


@pytest.mark.parametrize("printing", NOT_MEASURED)
def test_a_special_or_joke_printing_is_asked_by_its_artwork_only(
    printing: dict[str, Any],
) -> None:
    def creature(**extra: Any) -> Card:
        return Card.from_raw(
            _raw(
                "Meddling Mage",
                lang="en",
                type_line="Creature — Human Wizard",
                mana_cost="{W}{U}",
                power="2",
                toughness="2",
                **{"set": "tst", **extra},
            )
        )

    def placed(card: ExportCard) -> list[Any]:
        """What is placed on the card's picture"""
        return [
            card["art_box"],
            card["name_box"],
            card["cost"],
            card["power_toughness"],
            card["creature_type"],
        ]

    # Read, and the name not found in the text box
    nothing = _ReadAs([])
    measured = build_card(creature(), nothing, SYMBOLS)
    assert measured is not None
    assert None not in placed(measured)
    built = build_card(creature(**printing), nothing, {**SYMBOLS, "unf": 0.87})
    assert built is not None
    assert placed(built) == [None] * 5
    # What the artwork question needs is all there
    assert (built["name"], built["type"], built["art"]) == (
        "Meddling Mage",
        "creature",
        measured["art"],
    )


def _rocketship(**printing: Any) -> Card:
    return Card.from_raw(
        _raw(
            "_____ _____ Rocketship",
            lang="en",
            type_line="Artifact Creature — Vehicle",
            mana_cost="{4}",
            power="2",
            toughness="3",
            **printing,
        )
    )


# A joke printing in the plain frame: its artwork is cut at the usual box
# (keeps_art_box)
def test_a_joke_printing_in_the_plain_frame_keeps_only_its_art_box() -> None:
    card = _rocketship(set="unf", set_type="funny", border_color="black")
    built = build_card(card, _ReadAs([]), {**SYMBOLS, "unf": 0.87})
    assert built is not None
    assert built["art_box"] == [0.079, 0.114, 0.840, 0.440]
    assert built["art_from"] is None
    # Everything else is still left out: it is asked by its artwork only
    assert [built["name_box"], built["cost"], built["power_toughness"]] == [None] * 3


# A borderless printing's artwork runs to the card's edges: a box as wide
# as the card, cut by the app from the large picture
def test_a_borderless_printing_keeps_an_art_box_as_wide_as_the_card() -> None:
    built = build_card(_rocketship(set="sld", border_color="borderless"), _ReadAs([]))
    assert built is not None
    wide = [0.0, 0.114, 1.0, 0.439]
    assert built["art_box"] == wide
    assert built["art_from"] == {
        "picture": "large/id-_____ _____ Rocketship.jpg",
        "box": wide,
    }
    assert [built["name_box"], built["cost"], built["power_toughness"]] == [None] * 3


# An extended-art printing's artwork runs to the card's sides like a
# borderless one's; a promo set apart only by its stamp is cut at its
# frame's box
def test_extended_art_and_stamped_promos_keep_their_art_box() -> None:
    extended = _rocketship(
        set="hoc", border_color="black", frame_effects=["extendedart"]
    )
    built = build_card(extended, _ReadAs([]))
    assert built is not None
    assert built["art_box"] == [0.0, 0.114, 1.0, 0.439]
    assert built["art_from"] is not None
    promo = build_card(
        _rocketship(set="moc", border_color="black", promo=True), _ReadAs([])
    )
    assert promo is not None
    assert promo["art_box"] == [0.079, 0.114, 0.840, 0.440]
    assert promo["art_from"] is None
    assert [promo["name_box"], promo["cost"], promo["power_toughness"]] == [None] * 3


def test_its_text_box_is_never_read() -> None:
    read = _ReadAs([[0.1, 0.7, 0.3, 0.04]])
    built = build_card(
        _english("Mage", oracle_text="Mage can't be countered.", promo=True), read
    )
    assert built is not None
    assert (built["name_box"], built["name_text_boxes"]) == (None, [])
    assert read.cards == []


@pytest.mark.parametrize("printing", NOT_MEASURED)
def test_nothing_is_placed_on_its_back_spell_or_halves(
    printing: dict[str, Any],
) -> None:
    def placed(card: Card) -> list[Any]:
        """What build_card places on the card's back, spell and halves"""
        built = build_card(card, _ReadAs([]))
        assert built is not None
        back, spell, halves = built["back"], built["spell"], built["halves"]
        return [
            back and (back["art_box"], back["name_box"]),
            spell and spell["name_box"],
            halves and [(half["name_box"], half["art_box"]) for half in halves],
        ]

    def cards(**extra: Any) -> list[Card]:
        return [
            _double_faced("transform", {}, lang="en", **extra),
            _two_part("adventure", **extra),
            _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"], **extra),
        ]

    transform, adventure, fused = (placed(card) for card in cards())
    assert transform[0] is not None and None not in transform[0]
    assert adventure[1] is not None
    assert fused[2] and all(None not in half for half in fused[2])
    transform, adventure, fused = (placed(card) for card in cards(**printing))
    assert transform[0] == (None, None)
    assert adventure[1] is None
    assert fused[2] == [(None, None), (None, None)]


def _two_part(layout: str, **extra: Any) -> Card:
    """An adventure or prepare card, as Scryfall gives it: one picture,
    and both parts in card_faces"""
    fields: dict[str, Any] = {
        "lang": "en",
        "layout": layout,
        "released_at": "2026-04-24",
        "set_type": "expansion",
        "card_faces": [
            {
                "name": "Brazen Borrower",
                "mana_cost": "{1}{U}{U}",
                "type_line": "Creature — Faerie Rogue",
                "oracle_text": "Flash\nFlying",
            },
            {
                "name": "Petty Theft",
                "mana_cost": "{1}{U}",
                "type_line": "Instant — Adventure",
                "oracle_text": "Return target nonland permanent.",
            },
        ],
    }
    return Card.from_raw(_raw("Brazen Borrower // Petty Theft", **{**fields, **extra}))


@pytest.mark.parametrize(
    "layout, spell_box",
    [
        # Two symbols of 0.0435, and the gap of 0.02, before 0.479
        ("adventure", [0.08, 0.637, 0.292, 0.032]),
        # Two symbols of 0.0445, and the gap of 0.02, before 0.931
        ("prepare", [0.514, 0.637, 0.308, 0.032]),
    ],
)
def test_each_part_of_a_card_with_a_spell_has_its_own_name_box(
    layout: str, spell_box: list[float]
) -> None:
    card = _two_part(layout)
    # The main part's, in a normal card's title bar, before its own cost
    assert name_boxes(card) == ([0.08, 0.052, 0.6735, 0.051], [])
    assert spell_part(card) == {
        "name": "Petty Theft",
        "name_box": spell_box,
        "name_text_boxes": [],
        "type": "instant",
    }
    # The main part's type, not the spell's
    assert build_card(card)["type"] == "creature"  # type: ignore[index]


def test_each_part_is_read_for_its_own_name() -> None:
    read: list[str] = []

    def read_text(card: Card) -> list[list[float]] | None:
        read.append(card.name)
        return [[0.1, 0.8, 0.2, 0.03]] if card.name == "Brazen Borrower" else None

    # Printed with the name where the Oracle text says "this creature",
    # and the spell's name in the main part's text
    card = _two_part(
        "adventure",
        released_at="2019-10-04",
        card_faces=[
            {
                "name": "Brazen Borrower",
                "mana_cost": "{1}{U}{U}",
                "type_line": "Creature — Faerie Rogue",
                "oracle_text": "This creature can block only creatures with flying.",
            },
            {
                "name": "Petty Theft",
                "mana_cost": "{1}{U}",
                "type_line": "Instant — Adventure",
                "oracle_text": "Return target nonland permanent.",
            },
        ],
    )
    assert name_boxes(card, read_text)[1] == [[0.1, 0.8, 0.2, 0.03]]
    # "This creature" is the main part: the spell's name is in its title
    # bar alone, and isn't read for
    spell = spell_part(card, read_text)
    assert spell and spell["name_box"] == [0.08, 0.637, 0.292, 0.032]
    assert read == ["Brazen Borrower"]

    # The spell's name in the main part's text: read for it, and here
    # it can't be covered, so the spell is never asked about
    named = _two_part(
        "adventure",
        card_faces=[
            {
                "name": "Brazen Borrower",
                "mana_cost": "{1}{U}{U}",
                "type_line": "Creature — Faerie Rogue",
                "oracle_text": "You may cast Petty Theft twice.",
            },
            {
                "name": "Petty Theft",
                "mana_cost": "{1}{U}",
                "type_line": "Instant — Adventure",
                "oracle_text": "Return target nonland permanent.",
            },
        ],
    )
    read.clear()
    spell = spell_part(named, read_text)
    assert spell and spell["name_box"] is None
    assert read == ["Petty Theft"]


def test_a_spell_is_asked_by_its_picture_only_in_the_modern_frame() -> None:
    spell = spell_part(_two_part("adventure", frame="2003"))
    assert spell and spell["name_box"] is None
    french = spell_part(_two_part("adventure", lang="fr"))
    assert french and french["name_box"] is None


def test_only_adventure_and_prepare_cards_have_a_spell() -> None:
    built = build_card(_two_part("prepare"))
    assert built and built["spell"] and built["spell"]["name"] == "Petty Theft"
    assert spell_part(Card.from_raw(_raw("Wear // Tear", layout="split"))) is None
    assert spell_part(Card.from_raw(_raw("Counterspell"))) is None


def _split(name: str, faces: list[tuple[str, str, str]], **extra: Any) -> Card:
    """A split card printed sideways, as Scryfall gives it: one picture,
    and both halves in card_faces, as (name, mana cost, type line)"""
    card_faces = [
        {
            "name": face,
            "mana_cost": cost,
            "type_line": kind,
            "oracle_text": "Draw a card.",
        }
        for face, cost, kind in faces
    ]
    fields: dict[str, Any] = {
        "lang": "en",
        "layout": "split",
        "released_at": "2024-09-27",
        "set_type": "expansion",
        "card_faces": card_faces,
    }
    return Card.from_raw(_raw(name, **{**fields, **extra}))


WEAR_TEAR = [("Wear", "{1}{R}", "Instant"), ("Tear", "{W}", "Instant")]
# The card's artwork, which split_halves cuts each half's from
ART = "art.webp"


def _named(halves: list[CardHalf] | None) -> list[dict[str, Any]]:
    """Each half's name, name box and type, without its artwork"""
    return [
        {"name": half["name"], "name_box": half["name_box"], "type": half["type"]}
        for half in halves or []
    ]


ROOM = [
    ("Unholy Annex", "{2}{B}", "Enchantment — Room"),
    ("Ritual Chamber", "{3}{B}{B}", "Enchantment — Room"),
]


def test_each_half_of_a_split_card_has_its_own_name_box() -> None:
    fused = _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"])
    room = _split(
        "Unholy Annex // Ritual Chamber", ROOM, type_line="Enchantment — Room"
    )
    # The first half's bar is the lower one, each name's box below its cost
    assert _named(split_halves(fused, ART)) == [
        {
            "name": "Wear",
            "name_box": [0.077, 0.5911, 0.0555, 0.3089],
            "type": "instant",
        },
        {
            "name": "Tear",
            "name_box": [0.077, 0.0945, 0.0555, 0.3455],
            "type": "instant",
        },
    ]
    assert _named(split_halves(room, ART)) == [
        {
            "name": "Unholy Annex",
            "name_box": [0.058, 0.5855, 0.0555, 0.3095],
            "type": "Room",
        },
        {
            "name": "Ritual Chamber",
            "name_box": [0.058, 0.1641, 0.0555, 0.2739],
            "type": "Room",
        },
    ]
    # The card has no one name to cover
    assert build_card(fused)["name_box"] is None  # type: ignore[index]


def test_a_split_card_without_fuse_has_the_same_name_boxes() -> None:
    fused = _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"])
    plain = _split("Wear // Tear", WEAR_TEAR)
    assert split_halves(plain, ART) == split_halves(fused, ART)


def test_a_hybrid_symbol_takes_more_room_from_a_halfs_name() -> None:
    card = _split(
        "Cease // Desist",
        [
            ("Cease", "{1}{B/G}", "Instant"),
            ("Desist", "{4}{G/W}{G/W}", "Sorcery"),
        ],
    )
    # 0.044 of the card's height for a hybrid symbol, 0.0366 for another
    assert [half["name_box"] for half in split_halves(card, ART) or []] == [
        [0.077, 0.5985, 0.0555, 0.3015],
        [0.077, 0.1825, 0.0555, 0.2575],
    ]


def test_a_split_half_whose_name_cant_be_covered_is_asked_by_its_artwork_only() -> None:
    # In another language, or with the name in the other half's text
    french = _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"], lang="fr")
    named = _split(
        "Wear // Tear",
        WEAR_TEAR,
        keywords=["Fuse"],
        card_faces=[
            {
                "name": "Wear",
                "mana_cost": "{1}{R}",
                "type_line": "Instant",
                "oracle_text": "Draw a card.",
            },
            {
                "name": "Tear",
                "mana_cost": "{W}",
                "type_line": "Instant",
                "oracle_text": "Cast Wear.",
            },
        ],
    )
    assert [half["name_box"] for half in split_halves(french, ART) or []] == [
        None,
        None,
    ]
    assert [half["name_box"] for half in split_halves(named, ART) or []] == [
        None,
        [0.077, 0.0945, 0.0555, 0.3455],
    ]


def test_each_half_of_a_split_card_printed_sideways_is_cut_from_its_artwork() -> None:
    fused = _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"])
    assert [
        (half["art_from"], half["art_box"]) for half in split_halves(fused, ART) or []
    ] == [
        # Side by side in the artwork, the first half's on the left and
        # lower on the card as stored
        ({"picture": ART, "box": [0.0, 0.0, 0.5, 1.0]}, [0.145, 0.5, 0.39, 0.4]),
        ({"picture": ART, "box": [0.5, 0.0, 0.5, 1.0]}, [0.145, 0.05, 0.39, 0.4]),
    ]


HIT_RUN = [("Hit", "{1}{B}{R}", "Instant"), ("Run", "{3}{R}{G}", "Instant")]
LIFE_DEATH = [("Life", "{G}", "Sorcery"), ("Death", "{1}{B}", "Sorcery")]


TRIAL_ERROR = [("Trial", "{W}{U}", "Instant"), ("Error", "{U}{B}", "Instant")]


@pytest.mark.parametrize(
    "card, boxes",
    [
        # The 2003 frame, whose bars are the same with fuse or without
        (
            _split("Hit // Run", HIT_RUN, frame="2003"),
            [
                ([0.077, 0.6482, 0.057, 0.2978], [0.152, 0.535, 0.404, 0.413]),
                ([0.077, 0.1667, 0.057, 0.2978], [0.152, 0.053, 0.404, 0.413]),
            ],
        ),
        (
            _split("Hit // Run", HIT_RUN, frame="2003", keywords=["Fuse"]),
            [
                ([0.077, 0.6482, 0.057, 0.2978], [0.152, 0.535, 0.404, 0.413]),
                ([0.077, 0.1667, 0.057, 0.2978], [0.152, 0.053, 0.404, 0.413]),
            ],
        ),
        (
            _split("Life // Death", LIFE_DEATH, frame="1997"),
            [
                ([0.051, 0.5773, 0.058, 0.3602], [0.129, 0.56, 0.341, 0.362]),
                ([0.051, 0.1353, 0.058, 0.3217], [0.129, 0.08, 0.341, 0.362]),
            ],
        ),
        # Commander 2016: the modern frame, laid out almost as the 2003 one
        (
            _split("Trial // Error", TRIAL_ERROR, set="c16"),
            [
                ([0.077, 0.6129, 0.057, 0.3331], [0.16, 0.539, 0.392, 0.409]),
                ([0.077, 0.1314, 0.057, 0.3331], [0.16, 0.055, 0.392, 0.409]),
            ],
        ),
    ],
)
def test_an_old_frames_split_halves_have_its_own_boxes(
    card: Card, boxes: list[tuple[list[float], list[float]]]
) -> None:
    halves = split_halves(card, ART) or []
    assert [(half["name_box"], half["art_box"]) for half in halves] == boxes


def _flip(*names: str, types: tuple[str, str], **extra: Any) -> Card:
    """A flip card as Scryfall gives it: one picture, and the upright half
    and the one printed upside down in card_faces"""
    fields: dict[str, Any] = {
        "layout": "flip",
        "frame": "2003",
        "released_at": "2004-10-01",
    }
    card_faces = [
        {"name": name, "mana_cost": cost, "type_line": kind, "oracle_text": "Haste"}
        for name, cost, kind in zip(names, ("{3}{R}", ""), types)
    ]
    return _split(
        " // ".join(names), [], **{**fields, "card_faces": card_faces, **extra}
    )


AKKI = ("Akki Lavarunner", "Tok-Tok, Volcano Born")
ERAYO = ("Erayo, Soratami Ascendant", "Erayo's Essence")
CREATURES = ("Creature — Goblin Warrior", "Legendary Creature — Goblin Shaman")
ESSENCE = ("Legendary Creature — Moonfolk Monk", "Legendary Enchantment")


def _reads(boxes: dict[str, list[list[float]] | None]) -> ReadText:
    """Finds each half's name in its text at these boxes"""
    return lambda card: boxes[card.name]


def test_each_half_of_a_flip_card_is_asked_by_itself() -> None:
    card = _flip(*AKKI, types=CREATURES)
    in_text = [[0.3, 0.166, 0.34, 0.029]]
    built = build_card(card, _reads({AKKI[0]: in_text, AKKI[1]: []}))
    assert built and built["flip"] and built["name_box"] is None
    # Both by the one artwork, and the flipped half's name bar at the
    # card's bottom, as the picture is stored
    shared = {"art_from": None, "art_box": [0.085, 0.314, 0.827, 0.344]}
    assert built["halves"] == [
        {
            "name": "Akki Lavarunner",
            "name_box": [0.084, 0.0691, 0.724, 0.0382],
            "name_text_boxes": in_text,
            "other_name_box": None,
            "type": "creature",
            **shared,
        },
        {
            "name": "Tok-Tok, Volcano Born",
            "name_box": [0.094, 0.8618, 0.822, 0.0382],
            "name_text_boxes": [],
            "other_name_box": None,
            "type": "creature",
            **shared,
        },
    ]


def test_a_flip_cards_names_that_give_each_other_away_are_both_covered() -> None:
    card = _flip(*ERAYO, types=ESSENCE)
    in_text = [[0.33, 0.21, 0.55, 0.034]]
    halves = flip_halves(card, _reads({ERAYO[0]: in_text, ERAYO[1]: []})) or []
    assert [half["type"] for half in halves] == ["creature", "enchantment"]
    first, second = halves
    assert first["other_name_box"] == second["name_box"] is not None
    assert second["other_name_box"] == first["name_box"] is not None
    assert first["name_text_boxes"] == second["name_text_boxes"] == in_text
    # The upright name can't be covered in its text: it would give the
    # other away too, so neither half is asked by its picture
    halves = flip_halves(card, _reads({ERAYO[0]: None, ERAYO[1]: []})) or []
    assert [half["name_box"] for half in halves] == [None, None]


@pytest.mark.parametrize(
    "one, other, alike",
    [
        ("Erayo, Soratami Ascendant", "Erayo's Essence", True),
        ("Kitsune Mystic", "Autumn-Tail, Kitsune Sage", True),
        ("Akki Lavarunner", "Tok-Tok, Volcano Born", False),
        # Only words of 4 letters or more
        ("Keeper of the Keys", "Goka of the Unjust", False),
    ],
)
def test_names_alike_share_a_word(one: str, other: str, alike: bool) -> None:
    assert names_alike(one, other) is alike


def test_a_flip_cards_names_are_placed_only_on_a_measured_picture() -> None:
    read = _reads({AKKI[0]: [], AKKI[1]: []})
    french = _flip(*AKKI, types=CREATURES, lang="fr")
    modern = _flip(*AKKI, types=CREATURES, frame="2015")
    plain = _flip(*AKKI, types=CREATURES)
    for halves in (
        flip_halves(french, read),
        flip_halves(modern, read),
        flip_halves(plain, read, measured=False),
    ):
        assert [half["name_box"] for half in halves or []] == [None, None]
    assert flip_halves(_split("Wear // Tear", WEAR_TEAR), read) is None


def test_no_halves_but_of_a_split_card_in_a_measured_frame() -> None:
    old = _split("Wear // Tear", WEAR_TEAR, keywords=["Fuse"], frame="1993")
    old_aftermath = _split(
        "Rags // Riches", RAGS_RICHES, keywords=["Aftermath"], frame="2003"
    )
    assert split_halves(old, ART) is None
    assert split_halves(old_aftermath, ART) is None
    assert split_halves(Card.from_raw(_raw("Counterspell")), ART) is None


@pytest.mark.parametrize(
    "type_line, expected",
    [
        ("Creature — Faerie Rogue", "creature"),
        ("Basic Land — Island", "land"),
        ("Legendary Planeswalker — Jace", "planeswalker"),
        ("Battle — Siege", "battle"),
        ("Artifact — Equipment", "artifact"),
        ("Enchantment — Aura", "enchantment"),
        ("Instant", "instant"),
        ("Kindred Sorcery — Elf", "sorcery"),
        # With more than one type, the first in MAIN_TYPES
        ("Artifact Creature — Golem", "creature"),
        ("Enchantment Creature — Saga Elemental", "creature"),
        ("Artifact Land", "land"),
        ("Instant // Sorcery", "instant"),
        # A Room's door, not an enchantment
        ("Enchantment — Room", "Room"),
        ("", "card"),
    ],
)
def test_main_type(type_line: str, expected: str) -> None:
    assert main_type(type_line) == expected
