import re
import unicodedata


def normalize_name(name: str) -> str:
    """A card's name as names are compared: lower case, accents taken
    off, and a split card's halves joined by a bare slash. Magic Online
    writes "Wear/Tear" where Scryfall writes "Wear // Tear"; a name with
    a slash of its own, "Summon: Choco/Mog", stays as it is."""
    name = name.lower().replace("æ", "ae").replace(" // ", "/")
    # decompose accents (á → a)
    nfkd = unicodedata.normalize("NFKD", name)
    ascii_only = "".join(c for c in nfkd if not unicodedata.combining(c))
    return ascii_only.strip()


def normalize(word: str) -> str:
    """Lower case, letters and digits only, accents taken off: "Lórien's"
    and "lorien's," both become "loriens\""""
    plain = unicodedata.normalize("NFKD", word)
    plain = "".join(char for char in plain if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]", "", plain.lower())


def card_count(count: int) -> str:
    """How many cards, e.g. "1 card" or "5 cards"."""
    return f"{count} card" if count == 1 else f"{count} cards"
