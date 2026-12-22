import io
import shutil
from typing import Any

import pytest
from PIL import Image, ImageDraw, ImageFont
from pytest import MonkeyPatch

from meta_morphis import card_layout, name_in_text
from meta_morphis.models.card import Card
from meta_morphis.name_in_text import (
    READER_VERSION,
    LeftOut,
    NameInText,
    Word,
    edits,
    fetch_game_words,
    find_name,
    matches,
    may_show_name_in_text,
    parse_tsv,
    rules_words,
    short_name,
)
from tests.cards import _card, _walker, _with_spell

GAME_WORDS = frozenset({"goblin", "frog", "desert", "giant", "phyrexian"})


def _words(*lines: str) -> list[Word]:
    """Words as Tesseract would read them: each line 20 pixels below the
    one before, each word 10 pixels wide per letter, a space between"""
    words = []
    for number, line in enumerate(lines):
        left = 0.0
        for text in line.split():
            width = 10.0 * len(text)
            words.append(
                Word(
                    text,
                    left,
                    20.0 * number,
                    left + width,
                    20.0 * number + 15,
                    ("1", "1", str(number)),
                )
            )
            left += width + 10
    return words


@pytest.mark.parametrize(
    "read, wanted, same",
    [
        ("masticore", "masticore", True),
        # A possessive
        ("outs", "out", True),
        # One letter wrong, missing or extra, in a word of 4 letters or more
        ("rnasticore", "masticore", False),
        ("mastlcore", "masticore", True),
        ("masticor", "masticore", True),
        ("masticores", "masticore", True),
        # A short word must be read exactly
        ("ont", "out", False),
        ("jackalpup", "jackal", False),
    ],
)
def test_matches(read: str, wanted: str, same: bool) -> None:
    assert matches(read, wanted) is same


def test_find_name_on_one_line_and_across_two() -> None:
    words = _words(
        "If Phyrexian Devourer's power is 7",
        "a counter on Phyrexian",
        "Devourer, where X is",
    )
    assert find_name(words, "Phyrexian Devourer") == [
        [30.0, 0.0, 230.0, 15.0],
        # One box on each line
        [130.0, 20.0, 220.0, 35.0],
        [0.0, 40.0, 90.0, 55.0],
    ]


def test_find_name_also_finds_a_legends_short_name() -> None:
    words = _words("Discard Otawara, Soaring City: Return", "Otawara is legendary")
    boxes = find_name(words, "Otawara, Soaring City", short="Otawara")
    # The full name first, then the short name alone
    assert boxes == [[80.0, 0.0, 300.0, 15.0], [0.0, 20.0, 70.0, 35.0]]


@pytest.mark.parametrize(
    "name, type_line, oracle_text, short",
    [
        (
            "Gandalf the Grey",
            "Legendary Creature — Avatar Wizard",
            "Put Gandalf on top of its owner's library.",
            "Gandalf",
        ),
        (
            "Starke of Rath",
            "Legendary Creature — Human Rogue",
            "That permanent's controller gains control of Starke.",
            "Starke",
        ),
        # A comma comes first: its text calls it "Seven of Nine", not "Seven"
        (
            "Seven of Nine, Unassimilated",
            "Legendary Artifact Creature — Borg",
            "Seven of Nine's base power becomes seven.",
            "Seven of Nine",
        ),
        # The start of the name is a word of the rules
        (
            "Hand of Vecna",
            "Legendary Artifact — Equipment",
            "X is the number of cards in your hand.",
            "Hand of Vecna",
        ),
        # Its text never calls it by the start alone
        (
            "Spirit of the Night",
            "Legendary Creature — Demon Spirit",
            "Spirit of the Night has first strike as long as it's attacking.",
            "Spirit of the Night",
        ),
        # The first word
        (
            "Edgar Markov",
            "Legendary Creature — Vampire Knight",
            "Whenever Edgar attacks, put a +1/+1 counter on each Vampire.",
            "Edgar",
        ),
        (
            "Garruk Relentless",
            "Legendary Planeswalker — Garruk",
            "0: Garruk deals 3 damage to target creature.",
            "Garruk",
        ),
        # The first words
        (
            "King Darien XLVIII",
            "Legendary Creature — Human Soldier",
            "Put a +1/+1 counter on King Darien.",
            "King Darien",
        ),
        # A title and the last name, also before a comma
        (
            "Captain James T. Kirk",
            "Legendary Creature — Human Officer",
            "Whenever Captain Kirk enters or attacks, choose one.",
            "Captain Kirk",
        ),
        (
            "Ensign Harry Kim, Operations",
            "Legendary Creature — Human Officer",
            "Put a +1/+1 counter on Ensign Kim.",
            "Ensign Kim",
        ),
        # The first word is the creature's own type
        (
            "Sliver Queen",
            "Legendary Creature — Sliver",
            "{2}: Create a 1/1 colorless Sliver creature token.",
            "Sliver Queen",
        ),
        # The first word is a word of the rules
        (
            "The Twelfth Doctor",
            "Legendary Creature — Time Lord Doctor",
            "The first spell you cast from anywhere but your hand has demonstrate.",
            "The Twelfth Doctor",
        ),
        (
            "Space Beleren",
            "Legendary Planeswalker — Jace",
            "Space sculptor (Space Beleren divides the battlefield.)",
            "Space Beleren",
        ),
        (
            "Mutagen Man, Living Ooze",
            "Legendary Creature — Ooze Mutant",
            "When Mutagen Man enters, create X Mutagen tokens.",
            "Mutagen Man",
        ),
        # The first word is another's name, on a card that isn't a creature
        (
            "Marit Lage's Slumber",
            "Legendary Snow Enchantment",
            "Create Marit Lage, a legendary 20/20 black Avatar creature token.",
            "Marit Lage's Slumber",
        ),
        # Not a legend
        (
            "Storm of Memories",
            "Sorcery",
            "Storm (When you cast this spell, copy it.)",
            "Storm of Memories",
        ),
    ],
)
def test_short_name(name: str, type_line: str, oracle_text: str, short: str) -> None:
    card = _card(name=name, type_line=type_line, oracle_text=oracle_text)
    assert short_name(card) == short


def test_a_legend_called_by_its_short_name_alone_is_read_and_covered() -> None:
    card = _card(
        name="Gandalf the Grey",
        type_line="Legendary Creature — Avatar Wizard",
        oracle_text="Put Gandalf on top of its owner's library.",
    )
    assert may_show_name_in_text(card)
    # No word of the rules, left in sight
    assert rules_words(card) == frozenset()


def test_the_beside_a_word_of_the_name_is_no_piece_of_the_name() -> None:
    words = _words("The rings are heavy")
    boxes = find_name(words, "Shang-Chi and the Ten Rings", short="Shang-Chi")
    assert boxes == [[40.0, 0.0, 90.0, 15.0]]


def test_the_beside_a_word_run_together_may_be_the_name() -> None:
    # Only "Resolute" would be covered, and "Avatar of the" left in sight
    words = _words("Avatar of the Resoluteenters the battlefield")
    with pytest.raises(LeftOut):
        find_name(words, "Avatar of the Resolute", frozenset({"avatar"}))


def test_a_word_run_together_is_not_covered_where_it_was_read_alone() -> None:
    # "Rasputin or add" read as one word by one reading, not by another
    alone, together = [0.361, 0.69, 0.125, 0.02], [0.36, 0.69, 0.487, 0.02]
    found = [alone]
    name_in_text.add_run_together(found, [together], [])
    assert found == [[0.361, 0.69, 0.125, 0.02]]
    # Covered when no other reading has the name there
    found = []
    name_in_text.add_run_together(found, [together], [])
    assert found == [together]
    # And when a word that would leave the card out is under it alone
    found = [alone]
    name_in_text.add_run_together(found, [together], [[0.5, 0.69, 0.2, 0.02]])
    assert found == [[0.36, 0.69, 0.487, 0.02]]


def test_find_name_finds_nothing_when_the_name_is_not_printed() -> None:
    assert (
        find_name(_words("When this creature enters, draw a card."), "Glint Hawk") == []
    )


def test_edits() -> None:
    assert edits("matron", "matron") == 0
    assert edits("mafr0n", "matron") == 2
    assert edits("frog", "from") == 1
    assert edits("", "pup") == 3


@pytest.mark.parametrize(
    "line, name",
    [
        # A creature type in the rules, or its plural in a flavor text
        ("Search for a Goblin card. Goblin Matron enters", "Goblin Matron"),
        ("Some goblins are expendable", "Squee, Goblin Nabob"),
        # A word a letter off a creature type: "from" for "frog"
        ("Exile three cards from your graveyard", "Psychic Frog"),
        # A name in the plural: Storm Giants, with the Giant type
        ("becomes a 7/7 blue Giant creature", "Hall of Storm Giants"),
    ],
)
def test_find_name_leaves_a_game_word_of_the_name_in_sight(
    line: str, name: str
) -> None:
    boxes = find_name(_words(line), name, GAME_WORDS)
    expected = [[260.0, 0.0, 390.0, 15.0]] if name == "Goblin Matron" else []
    assert boxes == expected


def test_find_name_covers_any_other_word_of_the_name_standing_alone() -> None:
    # A place, which gives the answer away
    words = _words("Without Locthwain's persistence")
    assert find_name(words, "Castle Locthwain", GAME_WORDS) == [
        [80.0, 0.0, 190.0, 15.0]
    ]
    # The name itself is a game word: nothing else to tell it by
    assert find_name(_words("Sacrifice two Deserts"), "Desert", GAME_WORDS) == [
        [140.0, 0.0, 210.0, 15.0],
    ]


def test_find_name_covers_words_of_the_name_side_by_side() -> None:
    # A short word beside a word of the name: "Ged" alone would stay
    words = _words("The continent of Bala Ged")
    assert find_name(words, "Bane of Bala Ged", GAME_WORDS) == [
        [170.0, 0.0, 250.0, 15.0]
    ]
    # A game word beside one, across two lines
    words = _words("The Kyoshi", "Giants keep watch")
    assert find_name(words, "Kyoshi Giant Guard", GAME_WORDS) == [
        [40.0, 0.0, 100.0, 15.0],
        [0.0, 20.0, 60.0, 35.0],
    ]
    # Going on from a legend's short name
    words = _words("create Icingdeath, Frost Tongue")
    boxes = find_name(words, "Icingdeath, Frost Tyrant", short="Icingdeath")
    assert boxes == [[70.0, 0.0, 180.0, 15.0], [70.0, 0.0, 240.0, 15.0]]
    # Out of the name's order, each is looked at alone
    assert find_name(_words("Ged and Bala"), "Bane of Bala Ged", GAME_WORDS) == [
        [80.0, 0.0, 120.0, 15.0]
    ]


def test_find_name_does_not_cover_words_side_by_side_beside_a_doubt() -> None:
    # Covered, they would pass over the doubt and leave "Guarcl" in sight
    doubts: list[tuple[str, Word]] = []
    words = _words("The Kyoshi Warrior Guarcl stood")
    assert find_name(words, "Kyoshi Warrior Guard", GAME_WORDS, doubts=doubts) == []
    assert [word.text for _, word in doubts] == ["Kyoshi", "Warrior"]


def test_find_name_leaves_game_words_side_by_side_in_sight() -> None:
    words = _words("Create a 1/1 Phyrexian Goblin creature token")
    assert find_name(words, "Phyrexian Goblin Horde", GAME_WORDS) == []


@pytest.mark.parametrize(
    "lines, name",
    [
        # Run together at the name's end: its box may not cover both words
        (["Whenever Jackal,Pup is dealt damage"], "Jackal Pup"),
        # ... or at a line's end
        (["Put Chalice.of", "the Void onto"], "Chalice of the Void"),
        # A piece of the name next to a word of it
        (["Put Chalice.of the Vod onto"], "Chalice of the Void"),
        # The rest of the name read badly past words of it read right
        (["an act of the gods. Anger of the Gocls"], "Anger of the Gods"),
        # A game word next to the rest of the name read badly
        (["When Goblin Mafr0n enters"], "Goblin Matron"),
        # ... or past a speck of the border read as a word
        (["a counter on Phyrexian", "a Devourer, where X is"], "Phyrexian Devourer"),
        # Words of the name side by side, a speck before the rest of it
        (["removed from Green Mana a", "Battery, add"], "Green Mana Battery"),
    ],
)
def test_find_name_gives_up_when_the_name_may_be_read_badly(
    lines: list[str], name: str
) -> None:
    with pytest.raises(LeftOut):
        find_name(_words(*lines), name, GAME_WORDS)


def test_find_name_finds_a_name_broken_at_a_lines_end() -> None:
    words = _words("You may have Superior Spider-", "Man enter as a copy")
    assert find_name(words, "Superior Spider-Man") == [
        [130.0, 0.0, 290.0, 15.0],
        [0.0, 20.0, 30.0, 35.0],
    ]


def test_find_name_finds_a_name_run_together_before_more_of_it() -> None:
    # The box of "Void" reaches past "Chalice.of", which may end short
    words = _words("Put Chalice.of the Void onto")
    assert find_name(words, "Chalice of the Void") == [[40.0, 0.0, 230.0, 15.0]]


def test_find_name_trusts_the_name_found_next_to_a_word_of_it() -> None:
    # An ability named after a word of the name, before the name itself
    # As Tesseract gives it: the dashes are no words (see parse_tsv)
    words = _words("Fire 0 Fire Magic deals 1")
    assert find_name(words, "Fire Magic") == [
        [70.0, 0.0, 170.0, 15.0],
        [0.0, 0.0, 40.0, 15.0],
    ]


def test_find_name_passes_over_words_of_the_name_read_right() -> None:
    # "of the" before "gods": the start of the name isn't there
    words = _words("Anger of the Gods deals 3", "already an act of the gods.")
    assert find_name(words, "Anger of the Gods") == [
        [0.0, 0.0, 170.0, 15.0],
        [220.0, 20.0, 270.0, 35.0],
    ]


def test_find_name_covers_a_word_that_starts_like_a_word_of_the_name() -> None:
    # In a flavor text: a hint at the name
    words = _words("storms shape the Nephalia coastline, sculpting cliffs")
    assert find_name(words, "Stormcarved Coast", GAME_WORDS) == [
        [260.0, 0.0, 360.0, 15.0]
    ]
    # The keyword a card is named after, read together with the next word
    words = _words("gains flashback-until end of turn")
    assert find_name(words, "Flashback", GAME_WORDS) == [[60.0, 0.0, 210.0, 15.0]]


def test_find_name_takes_a_word_of_the_oracle_text_for_plain_text() -> None:
    # "can't" is like "Chant" with a letter missing, next to "cast"
    words = _words("Target player can't cast spells this turn.")
    text = frozenset({"target", "player", "cant", "cast", "spells", "this", "turn"})
    with pytest.raises(LeftOut):
        find_name(words, "Orim's Chant", GAME_WORDS)
    assert find_name(words, "Orim's Chant", GAME_WORDS, text) == []
    # A keyword that starts like a word of the name
    words = _words("Flashback—® Remove X cards. You can't remove Flash of Insight")
    text = frozenset({"flashback", "remove", "cards", "you", "cant", "this", "card"})
    assert find_name(words, "Flash of Insight", GAME_WORDS, text) == [
        [450.0, 0.0, 610.0, 15.0]
    ]


def test_find_name_still_covers_a_word_of_the_name_in_the_oracle_text() -> None:
    # The name of an ability, "Wasp's Sting", gives the answer away
    words = _words("Wasp's Sting — When The Wondrous Wasp enters")
    text = frozenset({"wasps", "sting", "when", "the", "wondrous", "wasp", "enters"})
    assert find_name(words, "The Wondrous Wasp", GAME_WORDS, text) == [
        [200.0, 0.0, 370.0, 15.0],
        [0.0, 0.0, 60.0, 15.0],
    ]
    # A piece of the name is no plain text either: "Spider" is in the
    # Oracle text, as a creature type and in the name. Here with the
    # rest of the name read badly, so it isn't found whole.
    words = _words("You may have Superior Spider-", "Mon enter as a copy")
    text = frozenset({"you", "may", "have", "superior", "spider", "man", "enter"})
    with pytest.raises(LeftOut):
        find_name(words, "Superior Spider-Man", GAME_WORDS, text)


def test_rules_words_are_words_of_the_name_its_rules_use_apart_from_it() -> None:
    trespasser = Card.from_raw(
        {
            "id": "id",
            "name": "Graveyard Trespasser",
            "type_line": "Creature — Human Werewolf",
            "oracle_text": "Whenever this creature enters or attacks, exile up to "
            "one target card from a graveyard.",
        }
    )
    assert rules_words(trespasser) == {"graveyard"}
    # Also when the rules use it in the plural: "cards from graveyards"
    # on Graveyard Glutton
    glutton = Card.from_raw(
        {
            "id": "id",
            "name": "Graveyard Glutton",
            "type_line": "Creature — Werewolf",
            "oracle_text": "Whenever this creature enters or attacks, exile up to "
            "two target cards from graveyards.",
        }
    )
    assert rules_words(glutton) == {"graveyard"}
    # The name itself, or a legend's short name, is no rules word
    ajani = Card.from_raw(
        {
            "id": "id",
            "name": "Ajani, Nacatl Pariah",
            "type_line": "Legendary Creature — Cat Warrior",
            "oracle_text": "When Ajani, Nacatl Pariah enters, create a token.\n"
            "You may exile Ajani.",
        }
    )
    assert rules_words(ajani) == frozenset()
    # Nor is a word of the name of an ability
    wasp = Card.from_raw(
        {
            "id": "id",
            "name": "The Wondrous Wasp",
            "type_line": "Legendary Creature — Insect",
            "oracle_text": "Wasp Sting — When this creature enters, tap a creature.",
        }
    )
    assert rules_words(wasp) == frozenset()


def test_find_name_leaves_a_rules_word_of_the_name_in_sight() -> None:
    words = _words("exile up to one target card from a graveyard.")
    name = "Graveyard Trespasser"
    assert find_name(words, name, GAME_WORDS) == [[350.0, 0.0, 450.0, 15.0]]
    assert find_name(words, name, GAME_WORDS | {"graveyard"}) == []


def test_find_name_gives_up_when_too_many_words_are_like_the_name() -> None:
    words = _words("Goblin Goblin Goblin Goblin and Goblin Matron")
    with pytest.raises(LeftOut):
        find_name(words, "Goblin Matron")


def test_find_name_gives_up_on_a_name_of_short_words_only() -> None:
    with pytest.raises(LeftOut):
        find_name(_words("Prevent all combat damage."), "Fog")


def test_parse_tsv_places_words_back_on_the_whole_picture() -> None:
    tsv = (
        "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
        "4\t1\t1\t1\t1\t0\t0\t0\t100\t20\t-1\t\n"
        "5\t1\t1\t1\t1\t1\t10\t20\t40\t30\t90\tMasticore\n"
        "5\t1\t1\t1\t1\t2\t60\t20\t40\t30\t70\tdeals\n"
        # Bits of the border, read as punctuation: left out
        "5\t1\t1\t1\t1\t3\t90\t20\t5\t30\t10\t|\n"
    )
    words, confidence = parse_tsv(tsv, left=100, top=600)
    # Enlarged twice, from (100, 600)
    assert words[0] == Word("Masticore", 105.0, 610.0, 125.0, 625.0, ("1", "1", "1"))
    assert [word.text for word in words] == ["Masticore", "deals"]
    assert confidence == 80
    # Not enlarged: as it is
    words, _ = parse_tsv(tsv, left=100, top=600, scale=1)
    assert words[0] == Word("Masticore", 110.0, 620.0, 150.0, 650.0, ("1", "1", "1"))


def _finds(boxes: list[list[float]]) -> Any:
    """A stand-in for name_in_text that finds these boxes, opening the
    picture as the real one does: it is downloaded only then"""

    def find(card: Card, picture: Any, game_words: frozenset[str]) -> Any:
        picture.content()
        return boxes

    return find


def test_a_printing_is_read_once(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    downloads: list[str] = []

    def download(url: str) -> bytes:
        downloads.append(url)
        return b"png"

    monkeypatch.setattr(name_in_text, "_download", download)
    monkeypatch.setattr(
        name_in_text,
        "name_in_text",
        _finds([[0.1, 0.7, 0.2, 0.03]]),
    )

    read = NameInText({}, GAME_WORDS)
    assert read(_card()) == [[0.1, 0.7, 0.2, 0.03]]
    assert read(_card()) == [[0.1, 0.7, 0.2, 0.03]]
    assert downloads == ["png/printing.png?1"]
    assert read.changed
    assert read.results == {
        "printing": {
            "name": "Masticore",
            "picture": "png/printing.png?1",
            "reader": READER_VERSION,
            "boxes": [[0.1, 0.7, 0.2, 0.03]],
        }
    }


def test_a_back_side_is_kept_apart_from_its_front(monkeypatch: MonkeyPatch) -> None:
    # Both sides of a transform card share the printing's id: each kept
    # under its own key, neither is read again on the next run
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    downloads: list[str] = []

    def download(url: str) -> bytes:
        downloads.append(url)
        return b"png"

    monkeypatch.setattr(name_in_text, "_download", download)
    monkeypatch.setattr(name_in_text, "name_in_text", _finds([]))
    front = _card(image_uris={"png": "png/front/printing.png?1"})
    back = _card(name="Back", image_uris={"png": "png/back/printing.png?1"})

    read = NameInText({}, GAME_WORDS)
    for _ in range(2):
        assert read(front) == []
        assert read(back) == []
    assert downloads == ["png/front/printing.png?1", "png/back/printing.png?1"]
    assert read.results["printing"]["name"] == "Masticore"
    assert read.results["printing/back"]["name"] == "Back"


def test_a_card_left_out_is_saved_with_why(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    monkeypatch.setattr(name_in_text, "_download", lambda url: b"png")

    def give_up(card: Card, picture: bytes, game_words: frozenset[str]) -> Any:
        raise LeftOut("color: unsure", "gray: unsure too")

    monkeypatch.setattr(name_in_text, "name_in_text", give_up)
    read = NameInText({}, GAME_WORDS)
    assert read(_card()) is None
    assert read.results["printing"]["boxes"] is None
    assert read.results["printing"]["left_out"] == ["color: unsure", "gray: unsure too"]


def test_summary_lists_the_cards_left_out_in_this_run(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    monkeypatch.setattr(name_in_text, "_download", lambda url: None)
    saved = {
        "name": "Masticore",
        "picture": "png/printing.png?1",
        "reader": READER_VERSION,
        "boxes": None,
        "left_out": ["color: unsure", "gray: unsure too"],
    }
    read = NameInText({"printing": saved}, GAME_WORDS)
    assert read.summary() == []
    # Read on an earlier run, and asked about in two formats: listed once
    read(_card())
    read(_card())
    # Not read: its picture could not be downloaded
    read(_card(id="other", name="Ball Lightning"))
    assert read.summary() == [
        "Name in the text box not covered on 1 card, asked only by the artwork:",
        "- Masticore: color: unsure; gray: unsure too",
        (
            "Picture not read on 1 card, asked only by the artwork and tried "
            "again on the next run:"
        ),
        "- Ball Lightning: its picture could not be downloaded",
    ]


def test_summary_leaves_out_a_picture_read_after_failing_once(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    pictures: list[bytes | None] = [None, b"png"]
    monkeypatch.setattr(name_in_text, "_download", lambda url: pictures.pop(0))
    monkeypatch.setattr(name_in_text, "name_in_text", _finds([]))
    read = NameInText({}, GAME_WORDS)
    assert read(_card()) is None
    assert read(_card()) == []
    assert read.summary() == []


@pytest.mark.parametrize(
    "change",
    [
        {"picture": "png/printing.png?0"},
        {"name": "Masticore of Old"},
        {"reader": READER_VERSION - 1},
    ],
)
def test_a_printing_is_read_again_when_something_changed(
    monkeypatch: MonkeyPatch, change: dict[str, Any]
) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    monkeypatch.setattr(name_in_text, "_download", lambda url: b"png")
    monkeypatch.setattr(name_in_text, "name_in_text", _finds([]))
    saved = {
        "name": "Masticore",
        "picture": "png/printing.png?1",
        "reader": READER_VERSION,
        "boxes": None,
    }
    # The saved result as it is
    assert NameInText({"printing": saved}, GAME_WORDS)(_card()) is None
    # Read again
    assert NameInText({"printing": saved | change}, GAME_WORDS)(_card()) == []


def test_saved_gives_an_earlier_reading_and_never_reads(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    downloads: list[str] = []
    monkeypatch.setattr(name_in_text, "_download", lambda url: downloads.append(url))
    saved = {
        "name": "Masticore",
        "picture": "png/printing.png?1",
        "reader": READER_VERSION,
        "boxes": [[0.1, 0.7, 0.2, 0.03]],
    }
    read = NameInText({"printing": saved}, GAME_WORDS)
    assert read.saved(_card()) == [[0.1, 0.7, 0.2, 0.03]]
    # Never read, or read before its picture or name or the reader changed
    assert read.saved(_card(id="other")) is None
    assert read.saved(_card(image_uris={"png": "png/printing.png?2"})) is None
    assert read.saved(_card(name="Molten Masticore")) is None
    old = NameInText({"printing": saved | {"reader": READER_VERSION - 1}}, GAME_WORDS)
    assert old.saved(_card()) is None
    assert read.saved(_card(image_uris={})) is None
    assert downloads == []
    # Not in the run's summary, which would then list most cards
    assert not read.changed
    assert read.summary() == []


def test_nothing_is_saved_when_the_picture_could_not_be_read(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr("meta_morphis.name_in_text.shutil.which", lambda name: None)
    read = NameInText({}, GAME_WORDS)
    assert read(_card()) is None
    assert not read.changed
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    monkeypatch.setattr(name_in_text, "_download", lambda url: None)
    read = NameInText({}, GAME_WORDS)
    assert read(_card()) is None
    assert not read.changed


def test_nothing_is_read_without_the_game_words(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    downloads: list[str] = []
    monkeypatch.setattr(name_in_text, "_download", lambda url: downloads.append(url))
    read = NameInText({}, frozenset())
    assert read(_card()) is None
    assert downloads == []


def test_fetch_game_words(monkeypatch: MonkeyPatch) -> None:
    lists = {"creature-types": ["Goblin", "Frog"], "land-types": ["Urza's", "Desert"]}
    monkeypatch.setattr(
        name_in_text, "fetch_catalog", lambda name: lists.get(name, ["Aura"])
    )
    assert fetch_game_words() == {"goblin", "frog", "urzas", "desert", "aura"}
    # One list missing: none at all, so nothing is read without them
    monkeypatch.setattr(name_in_text, "fetch_catalog", lambda name: lists.get(name))
    assert fetch_game_words() == frozenset()


def _picture(*lines: str) -> bytes:
    """A plain card-sized picture with the lines in its text box"""
    image = Image.new("RGB", (745, 1040), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default(size=30)
    for number, line in enumerate(lines):
        draw.text((80, 650 + 40 * number), line, fill="black", font=font)
    png = io.BytesIO()
    image.save(png, format="PNG")
    return png.getvalue()


@pytest.mark.skipif(
    shutil.which("tesseract") is None, reason="Tesseract is not installed"
)
def test_name_in_text_reads_a_picture() -> None:
    picture = _picture(
        "Masticore deals 1 damage to", "target creature. Regenerate", "Masticore."
    )
    boxes = name_in_text.name_in_text(_card(), picture)
    assert boxes is not None and len(boxes) == 2
    # Shares of the picture, around the first word of the first line
    left, top, width, height = boxes[0]
    assert 0.09 < left < 0.11 and 0.61 < top < 0.64
    assert 0.15 < width < 0.3 and 0.02 < height < 0.05


def _reading(*texts: str, confidence: float = 90) -> Any:
    """What read_words gives for a text box with these words in a line"""
    words = [
        Word(text, 100.0 * i, 700.0, 100.0 * i + 90, 730.0, ("1", "1", "1"))
        for i, text in enumerate(texts)
    ]
    return words, confidence, (745, 1040)


def test_a_new_frame_color_is_unsure_of_is_covered_by_its_gray_reading(
    monkeypatch: MonkeyPatch,
) -> None:
    asked: list[str] = []

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        asked.append(reading)
        # In color, words seen in the box's texture leave it unsure
        sure = 90 if reading == "gray" else 40
        return _reading("Masticore", "deals", confidence=sure)

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    boxes = name_in_text.name_in_text(_card(oracle_text="Masticore deals"), b"png")
    assert asked == ["color", "gray"]
    assert boxes is not None and len(boxes) == 1


def test_a_new_frame_is_read_in_color_and_gray_an_old_one_smoothed_too(
    monkeypatch: MonkeyPatch,
) -> None:
    asked: list[str] = []

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        asked.append(reading)
        return _reading("Masticore", "deals")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    for frame, readings in [
        ("2015", ["color", "gray"]),
        ("1997", ["color", "gray", "smooth"]),
    ]:
        asked.clear()
        card = _card(oracle_text="Masticore deals", frame=frame)
        boxes = name_in_text.name_in_text(card, b"png")
        assert asked == readings
        # Found in every reading, in the same place: one box
        assert boxes is not None and len(boxes) == 1


def test_a_card_is_left_out_when_every_reading_gives_up(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        name_in_text,
        "read_words",
        lambda picture, area, reading="color", turned=False: _reading(
            "Masticore", confidence=40
        ),
    )
    with pytest.raises(LeftOut) as left_out:
        name_in_text.name_in_text(_card(oracle_text="Masticore"), b"png")
    # Why, for each reading of a new frame
    assert left_out.value.args == (
        "color: its text was read only 40% sure",
        "gray: its text was read only 40% sure",
    )


@pytest.mark.skipif(
    shutil.which("tesseract") is None, reason="Tesseract is not installed"
)
@pytest.mark.parametrize("reading", ["gray", "smooth"])
def test_read_words_in_gray_places_words_as_the_first_reading_does(
    reading: str,
) -> None:
    picture = _picture("Masticore deals 1 damage to", "target creature.")
    area = card_layout.areas_to_read(_card())[0]
    color, _, size = name_in_text.read_words(picture, area)
    other, _, other_size = name_in_text.read_words(picture, area, reading)
    assert size == other_size == (745, 1040)
    assert color[0].text == other[0].text == "Masticore"
    for side in ("left", "top", "right", "bottom"):
        assert abs(getattr(color[0], side) - getattr(other[0], side)) < 4


def test_reminder_text_is_not_counted_among_the_words_to_read(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        name_in_text,
        "read_words",
        lambda picture, area, reading="color", turned=False: _reading(
            "Masticore", "deals"
        ),
    )
    # A printing without the reminder text has far fewer words
    reminder = "(If you discard this card, discard it into exile and so on.)"
    card = _card(oracle_text=f"Masticore deals. Madness {reminder}")
    assert name_in_text.name_in_text(card, b"png") is not None
    # As many words outside the brackets: too few were read
    card = _card(oracle_text=f"Masticore deals. Madness {reminder[1:-1]}")
    with pytest.raises(LeftOut):
        name_in_text.name_in_text(card, b"png")


def test_every_area_is_read_and_must_be_trusted(monkeypatch: MonkeyPatch) -> None:
    urzas = _card(
        name="Urza's Saga",
        layout="saga",
        type_line="Enchantment Land — Urza's Saga",
        oracle_text="Urza's Saga gains",
    )
    sure = {"text": 90.0, "type line": 90.0}

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        if area == card_layout.LOW_TYPE_LINE:
            return _reading("Land", "Urza's", "Saga", confidence=sure["type line"])
        return _reading("Urza's", "Saga", "gains", confidence=sure["text"])

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    boxes = name_in_text.name_in_text(urzas, b"png", GAME_WORDS)
    # One in the text, one in the type line
    assert boxes is not None and len(boxes) == 2
    # The type line read poorly, in color and in gray: left out
    sure["type line"] = 40.0
    with pytest.raises(LeftOut):
        name_in_text.name_in_text(urzas, b"png", GAME_WORDS)


def test_planeswalker_type_is_its_type_when_a_word_of_its_name() -> None:
    assert name_in_text.planeswalker_type(_walker()) == "ral"
    nixilis = _walker(
        name="Ob Nixilis, the Adversary", type_line="Legendary Planeswalker — Nixilis"
    )
    assert name_in_text.planeswalker_type(nixilis) == "nixilis"
    onyx = _walker(name="Professor Onyx", type_line="Legendary Planeswalker — Liliana")
    assert name_in_text.planeswalker_type(onyx) is None
    assert name_in_text.planeswalker_type(_card()) is None


def _two_lines(type_line: list[str], text: list[str]) -> Any:
    """What read_words gives for a planeswalker: its type line, then its
    text. The dash isn't a word: parse_tsv leaves it out."""
    words = [
        Word(
            word,
            100.0 * i,
            100.0 * row,
            100.0 * i + 90,
            100.0 * row + 30,
            ("1", "1", str(row)),
        )
        for row, line in enumerate((type_line, text))
        for i, word in enumerate(line)
    ]
    return words, 90.0, (745, 1040)


def test_a_planeswalkers_type_must_be_read_and_covered(
    monkeypatch: MonkeyPatch,
) -> None:
    shown = {"type": "Ral", "text": "Ral."}

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        return _two_lines(
            ["Legendary", "Planeswalker", shown["type"]],
            ["Put", "a", "counter", "on", shown["text"]],
        )

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    boxes = name_in_text.name_in_text(_walker(), b"png", GAME_WORDS)
    # In the type line and in the text
    assert boxes is not None and len(boxes) == 2
    # Too short for find_name to know "RaI" for the name read badly:
    # left out, even with the name read right in the text
    shown["type"] = "RaI"
    with pytest.raises(LeftOut):
        name_in_text.name_in_text(_walker(), b"png", GAME_WORDS)


def test_a_planeswalkers_type_line_is_read_alone_when_missed(
    monkeypatch: MonkeyPatch,
) -> None:
    # A transform back's white type line, missed when read with the text
    type_line = ["Legendary", "Planeswalker", "Ral"]
    areas: list[Any] = []

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        areas.append(area)
        if area == (0.07, 0.552, 0.93, 0.627):
            return _two_lines(type_line, [])
        return _two_lines(["on", "ES"], ["Put", "a", "counter", "on", "Ral."])

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    boxes = name_in_text.name_in_text(_walker(), b"png", GAME_WORDS)
    # In the text, then in the type line read alone
    assert boxes is not None and len(boxes) == 2
    assert areas[-1] == (0.07, 0.552, 0.93, 0.627)
    # Missed there too: left out
    type_line[2] = "RaI"
    with pytest.raises(LeftOut):
        name_in_text.name_in_text(_walker(), b"png", GAME_WORDS)


def test_a_planeswalkers_type_is_covered_when_its_text_uses_it_too(
    monkeypatch: MonkeyPatch,
) -> None:
    # "Jace" in its text apart from its name is a rules word, which would
    # be left in sight - but in the type line it tells which card it is
    jace = _walker(
        name="The Theorist, Jace Beleren",
        type_line="Legendary Planeswalker — Jace",
        oracle_text="Then Jace draws",
    )
    assert "jace" in rules_words(jace)
    monkeypatch.setattr(
        name_in_text,
        "read_words",
        lambda picture, area, reading="color", turned=False: _two_lines(
            ["Legendary", "Planeswalker", "Jace"], ["Then", "Jace", "draws"]
        ),
    )
    boxes = name_in_text.name_in_text(jace, b"png", GAME_WORDS)
    assert boxes is not None and len(boxes) == 2


def test_a_flipped_half_is_read_turned_around_and_its_boxes_turned_back(
    monkeypatch: MonkeyPatch,
) -> None:
    whole = _card(
        name="Initiate of Blood // Goka the Unjust",
        layout="flip",
        frame="2003",
        card_faces=[
            {"name": name, "type_line": "Creature", "oracle_text": text}
            for name, text in (
                ("Initiate of Blood", "Initiate of Blood deals"),
                ("Goka the Unjust", "Goka deals"),
            )
        ],
    )
    asked: list[bool] = []

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        asked.append(turned)
        return _reading("Goka", "the", "Unjust", "deals")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    flipped = card_layout.part_of(whole, 1)
    [box] = name_in_text.name_in_text(flipped, b"png")
    assert asked == [True, True]
    # Read at the left, two thirds down: printed at the right, a third down
    assert box[0] > 0.55 and 0.29 < box[1] < 0.31


def test_both_parts_text_is_printed_text() -> None:
    spell = card_layout.part_of(_with_spell("prepare"), 1)
    # The other part's words are printed too: never the name read badly
    assert {"create", "fractal", "enters", "prepared"} <= name_in_text.words_of_text(
        spell
    )


def test_find_name_finds_a_name_run_on_into_a_short_word() -> None:
    # "Lu Bu is" read as "Lu Buis": its box covers "is" too
    words = _words("Lu Buis unaffected by summoning sickness")
    boxes = find_name(words, "Lu Bu, Master-at-Arms", short="Lu Bu")
    assert boxes == [[0.0, 0.0, 70.0, 15.0]]


def test_find_name_does_not_take_a_longer_word_for_the_name() -> None:
    # "Lu Bushes" isn't "Lu Bu": more than MAX_RUN_ON letters run on
    words = _words("Lu Bushes")
    assert find_name(words, "Lu Bu, Master-at-Arms", short="Lu Bu") == []


def test_an_old_frame_is_covered_wherever_any_reading_finds_the_name(
    monkeypatch: MonkeyPatch,
) -> None:
    asked: list[str] = []

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        asked.append(reading)
        # In color, sure of itself but missing the line with the name
        if reading == "color":
            return _reading("deals", "damage")
        return _reading("Masticore", "deals")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(oracle_text="Masticore deals", frame="1997")
    boxes = name_in_text.name_in_text(card, b"png")
    assert asked == ["color", "gray", "smooth"]
    # Gray and smooth found it in the same place: one box
    assert boxes is not None and len(boxes) == 1


def test_an_old_frame_is_covered_when_only_smoothing_reads_it_well(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        sure = 90 if reading == "smooth" else 40
        return _reading("Masticore", "deals", confidence=sure)

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(oracle_text="Masticore deals", frame="1993")
    boxes = name_in_text.name_in_text(card, b"png")
    assert boxes is not None and len(boxes) == 1


def test_an_old_frame_covers_what_an_unsure_reading_finds(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        # Only color, unsure, sees the name a second time
        if reading == "color":
            return _reading("Masticore", "deals", "Masticore", confidence=50)
        return _reading("Masticore", "deals")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(oracle_text="Masticore deals", frame="1993")
    boxes = name_in_text.name_in_text(card, b"png")
    assert boxes is not None and len(boxes) == 2


def test_an_old_frame_is_left_out_when_a_reading_doubts_a_word_left_in_sight(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        # Gray, unsure, reads the name run together, its box maybe short;
        # the others miss that line
        if reading == "gray":
            return _reading("Whenever", "Jackal,Pup", "is", confidence=40)
        return _reading("Whenever", "it", "is")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(name="Jackal Pup", oracle_text="Whenever Jackal Pup is", frame="1997")
    with pytest.raises(LeftOut) as left_out:
        name_in_text.name_in_text(card, b"png")
    assert left_out.value.args[0].startswith("gray: 'Jackal,Pup' is left")


def test_a_doubt_about_a_word_another_reading_covers_is_passed_over(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        # Gray reads the name run together where the others read it right
        if reading == "gray":
            return _reading("Whenever", "Jackal,Pup", "is", confidence=40)
        return _reading("Whenever", "Jackal", "Pup", "is")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(name="Jackal Pup", oracle_text="Whenever Jackal Pup is", frame="1997")
    boxes = name_in_text.name_in_text(card, b"png")
    assert boxes is not None and len(boxes) == 1


def test_an_old_frame_is_left_out_when_every_reading_is_unsure(
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        name_in_text,
        "read_words",
        lambda picture, area, reading="color", turned=False: _reading(
            "Masticore", confidence=40
        ),
    )
    card = _card(oracle_text="Masticore", frame="1993")
    with pytest.raises(LeftOut) as left_out:
        name_in_text.name_in_text(card, b"png")
    assert left_out.value.args == (
        "color: its text was read only 40% sure",
        "gray: its text was read only 40% sure",
        "smooth: its text was read only 40% sure",
    )


@pytest.mark.parametrize(
    "line, after",
    [
        ("Summon Lurker", ["Lurker"]),
        # Read with letters wrong
        ("Stmmom People of the Woods", ["People", "of", "the", "Woods"]),
        # Run together with its type
        ("SummonWolves", ["Wolves"]),
        # The set symbol read as words past the type
        ("Summon People of the Woods ee 4", ["People", "of", "the", "Woods"]),
        # A creature of the time printed without "Summon"
        ("Creature — Merchant", ["—", "Merchant"]),
        ("Artifact Creature", []),
        ("Enchantment", None),
    ],
)
def test_words_after_type_start(line: str, after: list[str] | None) -> None:
    words = name_in_text.words_after_type_start(_words(line))
    assert (None if words is None else [word.text for word in words]) == after


def test_words_after_type_start_places_a_type_run_together_in_its_part() -> None:
    [wolves] = name_in_text.words_after_type_start(_words("SummonWolves")) or []
    # "SummonWolves" is 120 pixels wide: "Wolves" is its second half
    assert (wolves.left, wolves.right) == (60.0, 120.0)


def _summon_card(name: str, **extra: Any) -> Card:
    return _card(
        name=name,
        oracle_text="Banding",
        type_line="Creature — Wolf",
        released_at="1995-04-01",
        frame="1993",
        **extra,
    )


def test_a_summon_type_line_is_covered_where_it_shows_the_name(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        if area in card_layout.SUMMON_TYPE_LINES:
            # Only gray reads the type line
            return _reading("Summon", "Wolves") if reading == "gray" else _reading()
        return _reading("Banding")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    boxes = name_in_text.name_in_text(_summon_card("Timber Wolves"), b"png")
    # "Wolves" is no game word: "wolf" is
    assert boxes is not None and len(boxes) == 1


def test_a_summon_type_line_with_another_type_covers_nothing(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        if area in card_layout.SUMMON_TYPE_LINES:
            return _reading("Summon", "Giant")
        return _reading("Banding")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _summon_card("Tor Giant")
    assert name_in_text.name_in_text(card, b"png", GAME_WORDS) == []


def test_a_card_is_left_out_when_summon_is_not_read_on_its_type_line(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        if area in card_layout.SUMMON_TYPE_LINES:
            return _reading("Sitbecicetovel", "Hei")
        return _reading("Banding")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    with pytest.raises(LeftOut) as left_out:
        name_in_text.name_in_text(_summon_card("Serra Paladin"), b"png")
    assert left_out.value.args == ('"Summon" was not read on its type line',)


def test_boxes_over_the_same_word_are_merged() -> None:
    found = [[0.1, 0.6, 0.18, 0.025]]
    # The same word read a little wider, and another word
    name_in_text.add_boxes(found, [[0.1, 0.6, 0.19, 0.026], [0.1, 0.7, 0.18, 0.025]])
    assert found == [[0.1, 0.6, 0.19, 0.026], [0.1, 0.7, 0.18, 0.025]]


def test_a_box_reaching_over_the_words_beside_the_name_stops_at_the_other() -> None:
    # One reading's box over the name reaches over "gets" after it, and
    # over the line under it, where another reading read words of their own
    name = [0.1, 0.6, 0.2, 0.03]
    gets = (False, [0.32, 0.6, 0.06, 0.03])
    under = (False, [0.1, 0.635, 0.12, 0.03])
    found = [name.copy()]
    name_in_text.add_boxes(found, [[0.1, 0.6, 0.5, 0.065]], [gets, under])
    assert found == [name]
    # The same, the other way round
    found = [[0.1, 0.6, 0.5, 0.065]]
    name_in_text.add_boxes(found, [name.copy()], [gets, under])
    assert found == [name]
    # Kept whole where no reading read a word there
    found = [name.copy()]
    name_in_text.add_boxes(found, [[0.1, 0.6, 0.5, 0.03]], [under])
    assert found == [[0.1, 0.6, 0.5, 0.03]]


def test_a_box_reaching_over_a_word_of_the_name_is_kept_whole() -> None:
    # "Jackal" found alone by one reading, "Jackal Pup" by another, and
    # "Pup" read by itself as well as a word after it
    jackal, jackal_pup = [0.1, 0.6, 0.15, 0.03], [0.1, 0.6, 0.3, 0.03]
    pup = (True, [0.27, 0.6, 0.1, 0.03])
    after = (False, [0.39, 0.6, 0.1, 0.03])
    found = [jackal.copy()]
    name_in_text.add_boxes(found, [jackal_pup.copy()], [pup, after])
    assert found == [jackal_pup]


def test_a_box_over_two_lines_is_not_cut_into_the_name_on_either() -> None:
    # A box over "Orcish Mine," and the line under it, merged with a box
    # over "Orcish Mine" on that line further right: stopping its left edge
    # at the other's, past "enchants;", would cut into "Orcish" above
    two_lines, under = [0.49, 0.75, 0.2, 0.06], [0.55, 0.78, 0.18, 0.03]
    orcish = (True, [0.5, 0.755, 0.09, 0.025])
    enchants = (False, [0.41, 0.785, 0.12, 0.025])
    found = [two_lines.copy()]
    name_in_text.add_boxes(found, [under.copy()], [orcish, enchants])
    assert found[0][0] == 0.49


def test_a_box_reaching_over_the_next_word_in_every_reading_ends_before_it() -> None:
    # "Lembas:" read with a box over "You" too, by both readings, which
    # read "You" by itself as well
    lembas = [0.37, 0.7, 0.23, 0.03]
    you = (False, [0.53, 0.7, 0.05, 0.03])
    seen = [(True, lembas), you, (True, lembas), you]
    assert name_in_text.ended_before_text(lembas, seen) == [0.37, 0.7, 0.16, 0.03]
    # Not at a word one reading alone read there: a speck read as "is"
    assert name_in_text.ended_before_text(lembas, seen[:3]) == lembas
    # Nor where another reading took that word for the name: "each" on
    # Mana Cache, read as "cach" in smooth
    cach = (True, [0.53, 0.7, 0.05, 0.03])
    assert name_in_text.ended_before_text(lembas, [*seen, cach]) == lembas


@pytest.mark.parametrize(
    "read, name, known, part",
    [
        # The name run together with the words after it
        ("Kudzuis", "Kudzu", {"is"}, "Kudzu"),
        ("Pest.creature", "Pest Rescuer", {"creature"}, "Pest"),
        ("Phantasmal.Bear.becomes", "Phantasmal Bear", {"becomes"}, "Phantasmal.Bear"),
        ("djinn—and", "Benthic Djinn", {"and"}, "djinn"),
        # A word of the text starting like the name's
        (
            "banditstosurvive.",
            "Mountain Bandit",
            {"bandits", "to", "survive"},
            "bandits",
        ),
        # One of the card's own words, which gives the name away
        ("coastline,", "Stormcarved Coast", {"coastline"}, "coastline,"),
        # The name read badly, past "Simic"
        ("Simi€-Cluestone:", "Simic Cluestone", {"luestone"}, "Simi€-Cluestone:"),
        # The rest a word of the name: "Forerunners" would be left in sight
        (
            "Kolaghan)Forerunners’s",
            "Kolaghan Forerunners",
            {"forerunnerss"},
            "Kolaghan)Forerunners’s",
        ),
    ],
)
def test_name_part(read: str, name: str, known: set[str], part: str) -> None:
    [word] = _words(read)
    found = name_in_text.name_part(word, name, frozenset(known))
    assert found.text == part
    if part == read:
        assert found == word
    else:
        assert word.left < found.right < word.right


def test_name_part_ends_by_the_letters_widths() -> None:
    # "Mm" takes far more room than "il": past the middle of "Mmil"
    [word] = _words("Mmil")
    found = name_in_text.name_part(word, "Mm", frozenset({"il"}), margin=0)
    assert found.right == pytest.approx(40 * (0.89 + 0.78) / (0.89 + 0.78 + 0.56))


def test_a_word_of_the_name_run_together_is_doubted_only_for_its_part(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        if reading == "color":
            return _reading("When", "Squadron", "Hawkenters", "the")
        return _reading("When", "Squadron", "Hawk", "enters", "the")

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(
        name="Squadron Hawk", oracle_text="When Squadron Hawk enters the battlefield"
    )
    # "Hawk" of color's "Hawkenters" is under gray's cover over the name:
    # the card isn't left out, and "enters" stays in sight
    boxes = name_in_text.name_in_text(card, b"png")
    assert boxes is not None and len(boxes) == 1
    assert boxes[0][0] + boxes[0][2] == pytest.approx(
        290 / 745 + name_in_text.PAD_RIGHT, abs=0.0001
    )


def test_seen_words_leave_out_specks_read_as_words() -> None:
    card = _card(oracle_text="Masticore deals damage", flavor_text="Run, now.")
    words = _reading("SRSA", "Masticore", "deals", "now.", "eee")[0]
    seen = name_in_text.seen_words(card, words, 745, 1040)
    assert [is_name for is_name, _ in seen] == [True, False, False]


def test_a_box_a_little_wider_than_the_other_is_kept_whole() -> None:
    # Tesseract's boxes differing by a pixel or two, onto the next word
    found = [[0.1, 0.6, 0.2, 0.03]]
    beside = (False, [0.303, 0.6, 0.06, 0.03])
    name_in_text.add_boxes(found, [[0.1, 0.6, 0.204, 0.03]], [beside])
    assert found == [[0.1, 0.6, 0.204, 0.03]]


def test_a_box_read_too_wide_is_cut_back_by_another_reading(
    monkeypatch: MonkeyPatch,
) -> None:
    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        words, confidence, size = _reading("Masticore", "deals", "2", "damage")
        if reading == "gray":
            # The name's box reaching over "deals 2", which gray misses
            wide = Word("Masticore", 0.0, 700.0, 290.0, 730.0, ("1", "1", "1"))
            words = [wide, words[3]]
        return words, confidence, size

    monkeypatch.setattr(name_in_text, "read_words", read_words)
    card = _card(oracle_text="Masticore deals 2 damage")
    boxes = name_in_text.name_in_text(card, b"png")
    # Color's box alone: from the name's left to past its 90 pixels
    assert boxes is not None and len(boxes) == 1
    assert boxes[0][0] + boxes[0][2] == pytest.approx(
        90 / 745 + name_in_text.PAD_RIGHT, abs=0.0001
    )


@pytest.mark.parametrize(
    "text, of_name",
    [
        ("Gargoyle,", True),
        # One letter read wrong
        ("Gargoylc", True),
        # A piece of the name, or run on into the next word
        ("Gar-", True),
        ("Sunto", True),
        ("gets", False),
        ("-2/+2", False),
    ],
)
def test_is_name_word(text: str, of_name: bool) -> None:
    assert name_in_text.is_name_word(text, "Leering Gargoyle Sun") == of_name


def _counting_reader(monkeypatch: MonkeyPatch) -> tuple[list[str], list[str]]:
    """Stands in for downloading and Tesseract, counting each: one word,
    "Masticore", wherever it reads"""
    downloads: list[str] = []
    readings: list[str] = []

    def download(url: str) -> bytes:
        downloads.append(url)
        return b"png"

    def read_words(
        picture: bytes, area: Any, reading: str = "color", turned: bool = False
    ) -> Any:
        readings.append(reading)
        words = [Word("Masticore", 10.0, 20.0, 90.0, 40.0, ("1", "1", "1"))]
        return words, 91.5, (745, 1040)

    monkeypatch.setattr(name_in_text, "_download", download)
    monkeypatch.setattr(name_in_text, "read_words", read_words)
    monkeypatch.setattr(name_in_text, "tesseract_version", lambda: "tesseract 5.3.4")
    return downloads, readings


AREA = (0.07, 0.6, 0.93, 0.94)


def test_a_picture_read_before_is_not_downloaded_or_read_again(
    monkeypatch: MonkeyPatch, tmp_path: Any
) -> None:
    downloads, readings = _counting_reader(monkeypatch)
    first = name_in_text.Picture("png/printing.png?1", saved_in=tmp_path)
    read = first.read(AREA, "gray")
    assert downloads == ["png/printing.png?1"]
    # On the next run, the same words from the file
    again = name_in_text.Picture("png/printing.png?1", saved_in=tmp_path)
    assert again.read(AREA, "gray") == read
    assert readings == ["gray"]
    assert downloads == ["png/printing.png?1"]
    # Another reading of it is read, and the first one kept
    again.read(AREA, "color")
    assert readings == ["gray", "color"]
    name_in_text.Picture("png/printing.png?1", saved_in=tmp_path).read(AREA, "gray")
    assert readings == ["gray", "color"]
    # So is another area, and a new version of the picture
    again.read((0.07, 0.55, 0.93, 0.6), "gray")
    name_in_text.Picture("png/printing.png?2", saved_in=tmp_path).read(AREA, "gray")
    assert readings == ["gray", "color", "gray", "gray"]


@pytest.mark.parametrize(
    "change",
    [
        ("PREPARED", name_in_text.PREPARED + 1),
        ("SCALE", name_in_text.SCALE + 1),
        ("SMOOTH_SIZE", name_in_text.SMOOTH_SIZE + 2),
        ("tesseract_version", lambda: "tesseract 5.5.0"),
    ],
)
def test_a_picture_is_read_again_when_its_reading_changed(
    monkeypatch: MonkeyPatch, tmp_path: Any, change: tuple[str, Any]
) -> None:
    _, readings = _counting_reader(monkeypatch)
    name_in_text.Picture("png/printing.png?1", saved_in=tmp_path).read(AREA)
    monkeypatch.setattr(name_in_text, *change)
    name_in_text.Picture("png/printing.png?1", saved_in=tmp_path).read(AREA)
    assert readings == ["color", "color"]


def test_a_picture_is_read_again_when_its_file_is_broken(
    monkeypatch: MonkeyPatch, tmp_path: Any
) -> None:
    _, readings = _counting_reader(monkeypatch)
    name_in_text.Picture("png/printing.png?1", saved_in=tmp_path).read(AREA)
    for path in tmp_path.iterdir():
        path.write_bytes(b"not gzip")
    name_in_text.Picture("png/printing.png?1", saved_in=tmp_path).read(AREA)
    assert readings == ["color", "color"]


def test_a_picture_without_a_folder_saves_nothing(
    monkeypatch: MonkeyPatch, tmp_path: Any
) -> None:
    _, readings = _counting_reader(monkeypatch)
    for _ in range(2):
        name_in_text.Picture("png/printing.png?1").read(AREA)
    assert readings == ["color", "color"]


def test_the_reader_saves_the_words_where_it_is_told(
    monkeypatch: MonkeyPatch, tmp_path: Any
) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    downloads, readings = _counting_reader(monkeypatch)
    words = tmp_path / "words"
    NameInText({}, GAME_WORDS, words)(_card())
    assert readings
    assert len(list(words.iterdir())) == 1
    # READER_VERSION raised: read again, from the saved words only
    count = len(readings)
    NameInText({}, GAME_WORDS, words)(_card())
    assert len(readings) == count
    assert downloads == ["png/printing.png?1"]


def test_is_read_only_for_a_current_reading(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setattr(
        "meta_morphis.name_in_text.shutil.which", lambda name: "/usr/bin/tesseract"
    )
    saved = {
        "name": "Masticore",
        "picture": "png/printing.png?1",
        "reader": READER_VERSION,
        "boxes": None,
        "left_out": ["unsure"],
    }
    assert NameInText({"printing": saved}, GAME_WORDS).is_read(_card())
    assert not NameInText({}, GAME_WORDS).is_read(_card())
    older = saved | {"reader": READER_VERSION - 1}
    assert not NameInText({"printing": older}, GAME_WORDS).is_read(_card())
    new_picture = _card(image_uris={"png": "png/printing.png?2"})
    assert not NameInText({"printing": saved}, GAME_WORDS).is_read(new_picture)
