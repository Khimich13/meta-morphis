from typing import Any

from meta_morphis.scryfall.meld import (
    MeldBack,
    MeldResults,
    keep_meld_result,
    meld_back,
)

BRISELA = "Brisela, Voice of Nightmares"
RAGNAROK = "Ragnarok, Divine Deliverance"


def _meld(
    name: str, into: str, number: str, set_code: str = "emn", border: str = "black"
) -> dict[str, Any]:
    """A printing of a card that melds into `into`, or of `into` itself"""
    return {
        "name": name,
        "layout": "meld",
        "set": set_code,
        "collector_number": number,
        "border_color": border,
        "image_uris": {
            "grid": f"grid/{set_code}-{number}.webp",
            "large": f"large/{set_code}-{number}.jpg",
        },
        "all_parts": [{"component": "meld_result", "name": into}],
    }


def _results(*printings: dict[str, Any]) -> MeldResults:
    results: MeldResults = {}
    for printing in printings:
        keep_meld_result(printing, results)
    return results


def test_the_card_sharing_the_melded_cards_number_carries_its_bottom_half() -> None:
    results = _results(
        _meld(BRISELA, BRISELA, "15b"),
        _meld(BRISELA, BRISELA, "14b", set_code="inr"),
    )
    bruna = _meld("Bruna, the Fading Light", BRISELA, "15")
    assert meld_back(bruna, results) == MeldBack(
        "grid/emn-15b.webp", "large/emn-15b.jpg", "bottom"
    )
    # Its partner the top half, of the same set's printing
    gisela = _meld("Gisela, the Broken Blade", BRISELA, "28")
    assert meld_back(gisela, results) == MeldBack(
        "grid/emn-15b.webp", "large/emn-15b.jpg", "top"
    )
    # A promo's numbers end in s: 15s and 15bs
    results = _results(_meld(BRISELA, BRISELA, "15bs", set_code="pemn"))
    promo = _meld("Bruna, the Fading Light", BRISELA, "15s", set_code="pemn")
    back = meld_back(promo, results)
    assert back and back.half == "bottom"


def test_a_set_with_more_versions_pairs_by_border_and_nearest_number() -> None:
    # Final Fantasy, 2026-12-16: Fang 99 and Vanille 211, Fang 446 and
    # Vanille 475, both borderless pairs too
    results = _results(
        _meld(RAGNAROK, RAGNAROK, "99b", set_code="fin"),
        _meld(RAGNAROK, RAGNAROK, "446b", set_code="fin"),
        _meld(RAGNAROK, RAGNAROK, "381b", set_code="fin", border="borderless"),
        _meld(RAGNAROK, RAGNAROK, "526b", set_code="fin", border="borderless"),
    )

    def back_of(number: str, border: str = "black") -> tuple[str, str] | None:
        vanille = _meld("Vanille", RAGNAROK, number, set_code="fin", border=border)
        back = meld_back(vanille, results)
        return (back.picture, back.half) if back else None

    assert back_of("99") == ("grid/fin-99b.webp", "bottom")
    assert back_of("211") == ("grid/fin-99b.webp", "top")
    assert back_of("475") == ("grid/fin-446b.webp", "top")
    assert back_of("392", "borderless") == ("grid/fin-381b.webp", "top")
    assert back_of("537", "borderless") == ("grid/fin-526b.webp", "top")


def test_no_back_without_the_melded_card_in_the_same_set() -> None:
    results = _results(_meld(BRISELA, BRISELA, "15b"))
    elsewhere = _meld("Bruna, the Fading Light", BRISELA, "17", set_code="sir")
    assert meld_back(elsewhere, results) is None


def test_no_back_on_the_melded_card_or_any_other() -> None:
    brisela = _meld(BRISELA, BRISELA, "15b")
    results = _results(brisela)
    assert meld_back(brisela, results) is None
    bolt = {"name": "Lightning Bolt", "layout": "normal", "set": "emn"}
    assert meld_back(bolt, results) is None
    # Only a melded card's printings are kept
    assert _results(bolt, _meld("Bruna, the Fading Light", BRISELA, "15")) == {}
