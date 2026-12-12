from pathlib import Path

DAY = 24 * 60 * 60

# The formats the app teaches
FORMATS = ["pauper", "premodern", "pioneer", "standard", "modern", "commander"]
# The formats whose lists follow EDHREC's rank of each card, which
# Scryfall's card data carries, instead of a count of Magic Online's
# decklists: MTGO publishes no Commander decks, only Duel Commander's -
# see docs/decisions.md
EDHREC_FORMATS = {"commander"}
# How many of the highest ranked cards are kept as such a format's
# count, which its file has whole: about as many cards as the other
# formats' counts have, 558 to 1,210 on 2026-12-01.
EDHREC_RANKED_CARDS = 1000
# The run's log names the cards that entered and left each format's 50
# most played, the app's shortest list of them: the whole file changes
# every day at its end, where a card a deck or two play comes and goes
LOGGED_MOST_PLAYED = 50


# How long a format's count of its decks is used before it is counted
# again. 20 hours rather than a full day: the daily run on GitHub starts
# a few minutes earlier or later each day, and with a 24-hour limit a run
# that started early would find yesterday's count still "fresh" and skip it.
META_REFRESH_RATE = 20 * 60 * 60

# Magic Online's decklists, from fbettega's archive on GitHub - see
# meta/decklists.py. Its files are listed through GitHub's API, which
# allows 60 calls an hour without a login and 1,000 with the workflow's
# GITHUB_TOKEN, and downloaded from raw.githubusercontent.com, which
# doesn't count against that limit.
DECKLISTS_API_URL = "https://api.github.com/repos/fbettega/MTG_decklistcache/"
DECKLISTS_RAW_URL = "https://raw.githubusercontent.com/fbettega/MTG_decklistcache/main/"
# The archive's folder of MTGO events: <yyyy>/<mm>/<dd>/<format>-....json
DECKLISTS_FOLDER = "Tournaments/MTGO"
# How many days of events are counted, ending on the archive's newest
# day, which is today or yesterday while the archive is updating
DECKLISTS_DAYS = 30
# How many days back, today included, the archive is listed to find its
# newest day. While the archive is stopped the counted days stay where
# they were; after this long they start falling out, and by then the
# daily run has warned of the old count for weeks.
DECKLISTS_LOOKBACK_DAYS = 90
DECKLISTS_HEADERS = {
    "User-Agent": "meta-morphis (https://github.com/Khimich13/meta-morphis)",
    "Accept": "application/vnd.github+json",
}

# Scryfall
# Scryfall's file of every printing, one card per line - see
# scryfall/bulk.py. This address says where today's file is; the file
# itself comes from data.scryfall.io, which has no rate limit.
SCRYFALL_BULK_DATA_URL = "https://api.scryfall.com/bulk-data/default-cards"
SCRYFALL_SYMBOLOGY_URL = "https://api.scryfall.com/symbology"
SCRYFALL_CATALOG_URL = "https://api.scryfall.com/catalog/"
# The subtypes printed on type lines, which a card's text uses as plain
# game words: "a Goblin card". Planeswalker types are left out: they are
# people's names, like "Jace".
SCRYFALL_SUBTYPE_CATALOGS = [
    "creature-types",
    "land-types",
    "artifact-types",
    "enchantment-types",
    "spell-types",
    "battle-types",
]
SCRYFALL_HEADERS = {
    "User-Agent": "meta-morphis/0.1.0 (+https://github.com/Khimich13/meta-morphis)",
    "Accept": "application/json",
}
# For downloading files that are not JSON: card pictures and the card data
SCRYFALL_FILE_HEADERS = {"User-Agent": SCRYFALL_HEADERS["User-Agent"]}
# Scryfall's API allows 2 requests a second, and a 429 locks the client
# out for 30 seconds (https://scryfall.com/docs/api/rate-limits)
SCRYFALL_MIN_DELAY = 0.5
SCRYFALL_RATE_LIMIT_COOLDOWN = 30.0

# PWA data export
# A format's file with fewer usable cards than this fails instead of
# being written, so a failed count can't publish an empty or half-empty
# list: the app's longest list of most played cards takes 200 (META_SIZES
# in web/src/lib/metaLists.ts), and every format's count had over 550 on
# 2026-12-01.
EXPORT_MIN_CARDS = 200

# The same for the files of every card (see export_every_card): today's
# Scryfall data gives 32,441 cards less basic lands, so fewer than this
# means its data or the export broke
EXPORT_MIN_EVERY_CARD = 30_000

# A format's count of its decks older than this makes the export fail, so
# a lasting breakage of the decklist archive's listing fails the daily
# run and GitHub reports it, instead of the old lists being published day
# after day. A short outage still publishes the slightly older lists.
EXPORT_STALE_AFTER = 3 * DAY

# Scryfall's card data older than this makes the run fail after the
# export, so GitHub reports a download that has failed for a week. The
# export still uses the old file: cards change little in a week.
SCRYFALL_STALE_AFTER = 7 * DAY

# A format's newest counted decks more than this many days before today
# make the run fail after the export, so GitHub reports a decklist
# archive that has stopped updating. Its file is still published: the
# day the app shows is honest. The archive usually updates the same day;
# its longest normal gap seen was 3 days, Nov 20 to Nov 23, 2026.
DECKS_STALE_AFTER_DAYS = 4

PROJECT_ROOT = Path(__file__).resolve().parents[1]

# Each format's last count of its decks, a JSON file each - see
# meta/saved_count.py. Kept between runs, like everything in data/,
# which the daily run caches and git ignores.
COUNTS_DIR = PROJECT_ROOT / "data" / "counts"

# The last downloaded copy of Scryfall's card data, next to the counts,
# so the daily run keeps it between runs too
BULK_PATH = PROJECT_ROOT / "data" / "default-cards.jsonl.gz"

# The downloaded decklists of the DECKLISTS_DAYS days counted, in the
# archive's <yyyy>/<mm>/<dd> folders, kept between runs like the above
DECKLISTS_DIR = PROJECT_ROOT / "data" / "decklists"

# Where each printing's name was found in its text box, read from its
# picture - see name_in_text.py. Kept in git, unlike data/: the
# first reading of every card takes hours, and the daily run reads only
# printings missing from it.
NAME_IN_TEXT_PATH = PROJECT_ROOT / "meta_morphis" / "name_in_text.json"

# Where each set's symbol starts on a card's type line - see
# set_symbols.py. Kept in git like name_in_text.json: the daily run
# measures only the sets missing from it, a picture each.
SET_SYMBOLS_PATH = PROJECT_ROOT / "meta_morphis" / "set_symbols.json"

# How long the export reads the pictures of cards on no list that
# read_every_picture.py hasn't read, a new set's mostly, in seconds: a
# set's few hundred take minutes, and thousands, after READER_VERSION
# was raised without reading every card again, can't hold up the run
NEW_PICTURES_TIME_LIMIT = 15 * 60

# Tesseract's words on each picture read for its name, one file per
# picture - see name_in_text.Picture. Not in git: about 4.4 KB a picture,
# some 90 MB for every card, and rebuilt by reading the pictures again.
WORDS_DIR = PROJECT_ROOT / "data" / "words"

# Web app data: one <format>.json per format, read by the app, and
# formats.json listing the formats that have one
EXPORT_DIR = PROJECT_ROOT / "web" / "public" / "data"
# Every card, in EXPORT_DIR: one file per first two characters of the
# oracle id - see export_every_card
EVERY_CARD_DIR = "cards"
# A short row for each of those cards, in EXPORT_DIR, for adding cards to
# the player's lists by name or by filters - see export_search.py
SEARCH_FILE = "search.json"
