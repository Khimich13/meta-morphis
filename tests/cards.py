"""Card makers shared by more than one test file: those of the export,
of where things are on a card's picture, and of the reader"""

from typing import Any

from meta_morphis.models.card import Card


def _raw(name: str, oracle_id: str = "oid", **extra: Any) -> dict[str, Any]:
    # Scryfall's picture links carry the printing's id, like these
    printing = "id-" + name
    return {
        "id": printing,
        "oracle_id": oracle_id,
        "name": name,
        "image_uris": {
            "grid": f"grid/{printing}.webp",
            "normal": f"normal/{printing}.jpg",
            "large": f"large/{printing}.jpg",
            "art": f"art/{printing}.webp",
        },
        "artist": "Some Artist",
        "frame": "2015",
        # Every card has one: the export leaves out one without
        "cmc": 1.0,
        **extra,
    }


def _english(name: str, **extra: Any) -> Card:
    return Card.from_raw(_raw(name, lang="en", type_line="Instant", **extra))


TITLE = [0.08, 0.052, 0.828, 0.051]


class _ReadAs:
    """Reads every picture with the same result, and remembers which"""

    def __init__(self, boxes: list[list[float]] | None) -> None:
        self.boxes = boxes
        self.cards: list[str] = []

    def __call__(self, card: Card) -> list[list[float]] | None:
        self.cards.append(card.name)
        return self.boxes


def _transform(front: dict[str, Any], **extra: Any) -> Card:
    return Card.from_raw(
        {
            **_raw("Front // Back", lang="en", layout="transform", **extra),
            "card_faces": [
                {"type_line": "Creature — Human", **front},
                {"name": "Back", "type_line": "Creature — Horror"},
            ],
        }
    )


def _typed(name: str, type_line: str, **extra: Any) -> Card:
    return Card.from_raw(_raw(name, type_line=type_line, set="tst", **extra))


def _card(**extra: Any) -> Card:
    return Card.from_raw(
        {
            "id": "printing",
            "oracle_id": "oid",
            "name": "Masticore",
            "lang": "en",
            "type_line": "Artifact Creature — Masticore",
            "released_at": "2020-01-01",
            "cmc": 4.0,
            "oracle_text": "Masticore deals 1 damage to target creature.",
            "image_uris": {"png": "png/printing.png?1"},
            **extra,
        }
    )


def _walker(**extra: Any) -> Card:
    return _card(
        **{
            "name": "Ral, Crackling Wit",
            "type_line": "Legendary Planeswalker — Ral",
            "oracle_text": "Put a counter on Ral.",
            **extra,
        }
    )


def _with_spell(layout: str) -> Card:
    """An adventure or prepare card as a whole, as Scryfall gives it"""
    return _card(
        name="Jadzi, Steward of Fate // Oracle's Gift",
        layout=layout,
        oracle_text=None,
        card_faces=[
            {
                "name": "Jadzi, Steward of Fate",
                "mana_cost": "{2}{U}",
                "type_line": "Legendary Creature — Human Wizard",
                "oracle_text": "Jadzi enters prepared.",
            },
            {
                "name": "Oracle's Gift",
                "mana_cost": "{X}{X}{U}",
                "type_line": "Sorcery",
                "oracle_text": "Create X 0/0 Fractal creature tokens.",
            },
        ],
    )
