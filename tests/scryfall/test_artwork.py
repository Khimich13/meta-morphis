from typing import Any

import pytest

from meta_morphis.scryfall.artwork import (
    by_artwork_only,
    choose_printing,
    is_special_version,
    is_table_printing,
    keeps_art_box,
)


def _printing(
    set_code: str, released: str, artwork: str, **extra: Any
) -> dict[str, Any]:
    return {
        "id": f"id-{set_code}",
        "set": set_code,
        "released_at": released,
        "illustration_id": artwork,
        "games": ["paper"],
        "lang": "en",
        "image_uris": {"grid": f"{set_code}.webp", "art": f"{set_code}-art.webp"},
        **extra,
    }


def _chosen_set(printings: list[dict[str, Any]]) -> str | None:
    chosen = choose_printing(printings)
    return None if chosen is None else chosen["set"]


def test_picks_the_artwork_on_the_most_printings() -> None:
    printings = [
        _printing("lea", "1993-08-05", "rush"),
        _printing("m10", "2009-07-17", "moeller"),
        _printing("m11", "2010-07-16", "moeller"),
        _printing("2xm", "2020-08-07", "moeller"),
    ]
    # Moeller's art is on three printings; the newest of them is shown
    assert _chosen_set(printings) == "2xm"


def test_a_tie_goes_to_the_older_artwork() -> None:
    printings = [
        _printing("zen", "2009-10-30", "argyle"),
        _printing("gvl", "2014-12-05", "argyle"),
        _printing("who", "2023-10-13", "fedyczak"),
        _printing("who2", "2023-10-14", "fedyczak"),
    ]
    assert _chosen_set(printings) == "gvl"


def test_order_of_the_input_does_not_matter() -> None:
    printings = [
        _printing("2xm", "2020-08-07", "moeller"),
        _printing("lea", "1993-08-05", "rush"),
        _printing("m10", "2009-07-17", "moeller"),
    ]
    assert _chosen_set(printings) == "2xm"
    assert _chosen_set(list(reversed(printings))) == "2xm"


def test_printings_without_pictures_are_ignored() -> None:
    no_pictures = _printing("new", "2026-01-01", "moeller")
    del no_pictures["image_uris"]
    printings = [
        _printing("m10", "2009-07-17", "moeller"),
        no_pictures,
        _printing("lea", "1993-08-05", "rush"),
    ]
    # Moeller now has one printing with pictures, tied with Rush, and
    # Rush's art is older
    assert _chosen_set(printings) == "lea"


def test_an_artwork_cut_wrong_gives_way_to_another_printing() -> None:
    printings = [
        _printing("lrw", "2007-10-12", "briclot", frame="2003"),
        _printing("2xm", "2020-08-07", "briclot", frame="2015"),
        _printing("tsr", "2021-03-19", "briclot", frame="1997"),
        _printing("m10", "2009-07-17", "other"),
        _printing("m11", "2010-07-16", "other"),
        _printing("m12", "2011-07-15", "other"),
    ]
    # The cut-wrong printing still counts for its artwork, which ties
    # and is older, but the newest other printing of it is shown
    assert _chosen_set(printings) == "2xm"
    # With no other printing of the artwork, it is shown anyway
    assert _chosen_set(printings[2:3]) == "tsr"


def test_an_etched_foil_gives_way_to_another_printing() -> None:
    printings = [
        _printing("dka", "2012-02-03", "schirmer"),
        _printing("a25", "2018-03-16", "schirmer"),
        _printing(
            "mul",
            "2023-04-21",
            "schirmer",
            frame_effects=["legendary", "inverted", "etched"],
        ),
        _printing("vow", "2021-11-19", "other"),
    ]
    assert _chosen_set(printings) == "a25"
    # With no other printing of the artwork, it is shown anyway
    assert _chosen_set(printings[2:3]) == "mul"


def test_double_faced_cards_are_grouped_by_the_front_artwork() -> None:
    def double_faced(set_code: str, released: str, front: str) -> dict[str, Any]:
        return {
            "id": f"id-{set_code}",
            "set": set_code,
            "released_at": released,
            "games": ["paper"],
            "lang": "en",
            "card_faces": [
                {"illustration_id": front, "image_uris": {"grid": "front.webp"}},
                {"illustration_id": "back", "image_uris": {"grid": "back.webp"}},
            ],
        }

    printings = [
        double_faced("neo", "2022-02-18", "meehan"),
        double_faced("2x2", "2022-07-08", "meehan"),
        double_faced("sld", "2023-01-01", "other"),
    ]
    assert _chosen_set(printings) == "2x2"


def test_nothing_to_choose_from() -> None:
    assert choose_printing([]) is None
    no_artwork = _printing("x", "2020-01-01", "a")
    del no_artwork["illustration_id"]
    assert choose_printing([no_artwork]) is None


def test_table_printing_rules() -> None:
    regular = _printing("m10", "2009-07-17", "moeller")
    assert is_table_printing(regular)
    not_at_a_table: list[dict[str, Any]] = [
        {"games": ["mtgo"]},
        {"lang": "fr"},
        {"digital": True},
        {"border_color": "gold"},
        {"oversized": True},
        {"set_type": "memorabilia"},
    ]
    for other in not_at_a_table:
        assert not is_table_printing({**regular, **other}), other


def test_special_version_rules() -> None:
    regular = _printing("m10", "2009-07-17", "moeller")
    assert not is_special_version(regular)
    specials: list[dict[str, Any]] = [
        {"promo": True},
        {"border_color": "borderless"},
        {"frame": "future"},
        {"frame_effects": ["showcase"]},
        {"frame_effects": ["legendary", "extendedart"]},
        {"full_art": True},
    ]
    for special in specials:
        assert is_special_version({**regular, **special}), special


def test_special_versions_and_joke_sets_are_asked_by_artwork_only() -> None:
    regular = _printing("m10", "2009-07-17", "moeller")
    assert not by_artwork_only(regular)
    assert by_artwork_only({**regular, "border_color": "borderless"})
    assert by_artwork_only({**regular, "set": "unf", "set_type": "funny"})


def test_special_printings_whose_artwork_is_cut_at_a_box_keep_it() -> None:
    plain_joke = _printing(
        "unf",
        "2022-10-07",
        "rocketship",
        set_type="funny",
        frame="2015",
        border_color="black",
        type_line="Artifact — Vehicle",
    )
    assert keeps_art_box(plain_joke)
    assert keeps_art_box({**plain_joke, "frame_effects": ["legendary"]})
    assert keeps_art_box({**plain_joke, "type_line": "Artifact — Attraction"})
    assert not keeps_art_box({**plain_joke, "set_type": "expansion"})
    assert not keeps_art_box({**plain_joke, "border_color": "silver"})
    assert not keeps_art_box({**plain_joke, "frame": "2003"})
    assert keeps_art_box({**plain_joke, "frame_effects": ["showcase"]})

    regular = _printing("sld", "2024-01-01", "art", frame="2015", type_line="Creature")
    borderless = {**regular, "border_color": "borderless"}
    assert keeps_art_box(borderless)
    assert keeps_art_box({**borderless, "promo": True})
    walker = {**borderless, "type_line": "Legendary Planeswalker — Quintorius"}
    assert keeps_art_box(walker)
    assert keeps_art_box({**regular, "frame": "future", "border_color": "black"})
    extended = {**regular, "border_color": "black", "frame_effects": ["extendedart"]}
    assert keeps_art_box(extended)
    assert keeps_art_box({**extended, "promo": True})

    # A promo set apart only by its stamp, in any frame
    promo = {**regular, "border_color": "black", "promo": True}
    assert keeps_art_box(promo)
    assert keeps_art_box({**promo, "frame": "1993"})
    # but not one in a frame of its own
    assert not keeps_art_box({**promo, "frame_effects": ["showcase"]})
    assert not keeps_art_box({**promo, "full_art": True})
    assert not keeps_art_box({**regular, "border_color": "black", "full_art": True})


# Scryfall can silently drop filters from a long query, so special
# printings may come back: they must not decide the artwork
def test_special_printings_that_slip_through_are_ignored() -> None:
    printings = [
        _printing("m10", "2009-07-17", "moeller"),
        _printing("olep", "1998-10-23", "foglio", oversized=True),
        _printing("olep2", "1998-10-23", "foglio", oversized=True),
        _printing("mb2", "2024-08-02", "meehan", frame="future"),
    ]
    assert _chosen_set(printings) == "m10"


def test_a_card_with_only_special_versions_shows_one_chosen_the_same_way() -> None:
    printings = [
        _printing("pfoo", "2024-01-01", "promo art", promo=True),
        _printing("sld", "2022-01-01", "borderless art", border_color="borderless"),
        _printing("sld2", "2023-01-01", "borderless art", border_color="borderless"),
        # Never shown: no tournament allows them
        _printing("wc", "2002-01-01", "gold art", border_color="gold"),
        _printing("wc2", "2002-01-01", "gold art", border_color="gold"),
        _printing("wc3", "2002-01-01", "gold art", border_color="gold"),
    ]
    assert _chosen_set(printings) == "sld2"


def test_a_card_with_only_gold_bordered_or_oversized_printings_is_not_shown() -> None:
    printings = [
        _printing("wc", "2002-01-01", "a", border_color="gold"),
        _printing("olep", "1998-10-23", "a", oversized=True),
    ]
    assert choose_printing(printings) is None


def test_a_joke_printing_gives_way_to_a_regular_one() -> None:
    printings = [
        _printing("unf", "2022-10-07", "joke", set_type="funny"),
        _printing("unf2", "2022-10-07", "joke", set_type="funny"),
        _printing("sld", "2023-01-01", "secret lair"),
    ]
    assert _chosen_set(printings) == "sld"


def test_a_card_printed_only_in_a_joke_set_shows_that_printing() -> None:
    printings = [_printing("unf", "2022-10-07", "joke", set_type="funny")]
    assert _chosen_set(printings) == "unf"


def _numbered(set_code: str, number: str) -> dict[str, Any]:
    return {
        **_printing(set_code, "2024-06-14", "same art"),
        "id": f"id-{set_code}-{number}",
        "collector_number": number,
    }


def _chosen_number(printings: list[dict[str, Any]]) -> str:
    chosen = choose_printing(printings)
    assert chosen is not None
    return f"{chosen['set']} {chosen['collector_number']}"


# Scryfall's card data file lists printings in no useful order, so the
# order they come in must never decide which one is shown
@pytest.mark.parametrize(
    "printings, shown",
    [
        # A set numbers its special versions after its regular cards:
        # Priest of Titania's retro frame is 428, the regular card 286
        ([_numbered("mh3", "428"), _numbered("mh3", "286")], "mh3 286"),
        # Numbers compare as numbers, not text
        ([_numbered("mh3", "1000"), _numbered("mh3", "99")], "mh3 99"),
        # The plain number before a marked one
        ([_numbered("7ed", "133★"), _numbered("7ed", "133")], "7ed 133"),
        # Between sets, by set code, as Scryfall's search listed them
        ([_numbered("frc", "37"), _numbered("fdc", "53")], "fdc 53"),
        # A number without digits comes last
        ([_numbered("plst", "A25-82"), _numbered("plst", "5")], "plst 5"),
    ],
)
def test_a_tie_on_the_same_day_is_decided_by_set_and_number(
    printings: list[dict[str, Any]], shown: str
) -> None:
    assert _chosen_number(printings) == shown
    assert _chosen_number(list(reversed(printings))) == shown


def test_a_newer_printing_wins_over_a_lower_number() -> None:
    older = _numbered("mh3", "286")
    newer = {**_numbered("mh3", "428"), "released_at": "2024-06-15"}
    assert _chosen_number([older, newer]) == "mh3 428"
