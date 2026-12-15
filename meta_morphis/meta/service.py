import logging
import time
from pathlib import Path

from meta_morphis import config
from meta_morphis.scryfall.bulk import read_edhrec_ranks

from .decklists import DeckCount, count_meta_cards
from .saved_count import SavedCount, is_fresh, read_count, save_count
from .topdeck import count_topdeck_cards

log = logging.getLogger(__name__)


def get_count(
    counts_dir: Path, format_name: str, bulk_path: Path = config.BULK_PATH
) -> SavedCount:
    """The format's count of its decks: every card played in them, most
    played first - see count_meta_cards, or for TOPDECK_FORMATS
    count_topdeck_cards - or for EDHREC_FORMATS the cards EDHREC ranks
    highest, from Scryfall's card data at `bulk_path` - see
    read_edhrec_ranks. It is saved in `counts_dir`, with the day of its
    newest decks, and counted again after META_REFRESH_RATE. A run that
    can't count the decks uses the last count instead, which keeps the
    time it was made, so the export can tell how old it is. So does a
    run whose counts are sent from another computer - see COUNTS_SENT -
    for DECKLIST_FORMATS: it never counts their decks.
    """
    # Validated before the saved count is read, so an unknown format
    # always fails the same way - otherwise a leftover count for it would
    # be served silently, and no count would mean an empty one
    if format_name not in config.FORMATS:
        known = ", ".join(config.FORMATS)
        raise ValueError(f"Unknown format {format_name!r}, expected one of: {known}")

    saved = read_count(counts_dir, format_name)
    if config.COUNTS_SENT and format_name in config.DECKLIST_FORMATS:
        if saved is None:
            raise RuntimeError(f"No count of the {format_name} decks was sent")
        hours = (time.time() - saved.counted_at) / 3600
        log.info(
            f"Using the {format_name} decks counted on another computer "
            f"{hours:.0f} hours ago"
        )
        return saved
    if saved is not None and is_fresh(saved):
        log.info(f"Using the {format_name} decks counted earlier")
        return saved

    if format_name in config.EDHREC_FORMATS:
        # With no day of its newest decks: Scryfall doesn't say how
        # recent EDHREC's rank is
        ranked = read_edhrec_ranks(bulk_path, format_name, config.EDHREC_RANKED_CARDS)
        count: DeckCount | None = DeckCount(ranked, None)
    elif format_name in config.TOPDECK_FORMATS:
        count = count_topdeck_cards()
    else:
        count = count_meta_cards(format_name)
    if count is None or not count.cards:
        # Why was logged by the function that counted
        log.warning(f"Could not count the {format_name} decks")
        if saved is not None:
            log.warning("Using the last count instead")
            return saved
        raise RuntimeError(f"The {format_name} decks were never counted")

    return save_count(counts_dir, format_name, count)
