import os
from pathlib import Path

DAY = 24 * 60 * 60

# The formats the app teaches
FORMATS = ["pauper", "premodern", "pioneer", "standard", "modern", "commander", "cedh"]
# The formats whose lists follow EDHREC's rank of each card, which
# Scryfall's card data carries, instead of a count of Magic Online's
# decklists: MTGO publishes no Commander decks, only Duel Commander's -
# see docs/decisions.md
EDHREC_FORMATS = {"commander"}
# The formats counted from the tournament decklists TopDeck.gg's API
# gives - see meta/topdeck.py. cEDH is competitive Commander: Commander's
# rules and ban list, played to win, in tournaments MTGO doesn't hold.
TOPDECK_FORMATS = {"cedh"}
# The formats counted from Magic Online's decklists
DECKLIST_FORMATS = [
    name for name in FORMATS if name not in EDHREC_FORMATS | TOPDECK_FORMATS
]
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

# Magic Online's decklists, read from its site - see meta/decklists.py:
# a page for each month lists its events, and each event's page has its
# decks
DECKLISTS_URL = "https://www.mtgo.com/"
# How many days of events are counted, ending on the newest day with
# an event, which is today while mtgo.com is posting them
DECKLISTS_DAYS = 30
# How many days back, today included, mtgo.com's month pages are listed
# to find that newest day. While it posts no events the counted days
# stay where they were, as the decks already saved keep them.
DECKLISTS_LOOKBACK_DAYS = 90
# Seconds between two calls to mtgo.com, to go easy on it. The five
# formats counted had about 10 events a day in December 2026, so a daily
# run makes about 35 calls (with today's and yesterday's again), and an
# empty data folder takes about 300.
DECKLISTS_PAUSE = 1.0
# How long mtgo.com is given to answer. It builds a big event's page
# slowly: 12 to 27 s was common on 2026-12-14, and at 30 s it gives up
# and sends its list of events instead.
DECKLISTS_TIMEOUT = 60
# How many more times, and how many seconds apart, to ask for the event
# pages mtgo.com gave up on, and the month pages it sent with no event.
# It goes on building such a page and later sends it at once: on 2026-12-14 a Legacy League's that gave up came in
# 0.6 s at the next try, and a Modern League's that gave up three times
# in two minutes came in 2 s three minutes after the first.
DECKLISTS_RETRIES = 2
DECKLISTS_RETRY_AFTER = 90
DECKLISTS_HEADERS = {
    "User-Agent": "meta-morphis (https://github.com/Khimich13/meta-morphis)",
}

# TopDeck.gg's tournament API - see meta/topdeck.py and
# https://topdeck.gg/docs/tournaments-v2. Its key, free from
# https://topdeck.gg/developers, is read from this environment variable:
# a GitHub secret of the same name on the daily run.
TOPDECK_URL = "https://topdeck.gg/api/v2/tournaments"
TOPDECK_KEY_VARIABLE = "TOPDECK_API_KEY"
# How TopDeck names the game and the format: cEDH events are "EDH",
# casual ones "Casual EDH"
TOPDECK_GAME = "Magic: The Gathering"
TOPDECK_FORMAT = "EDH"
# Only events of this many players or more are counted: a smaller one is
# mostly a store's weekly night, less tuned to win. A first guess, to be
# set by the first counts: how many events and decks it keeps.
TOPDECK_MIN_PLAYERS = 16
# How many days of events are counted, ending today, as for Magic Online
TOPDECK_DAYS = DECKLISTS_DAYS
# How many of the most played cards are kept as cEDH's count, as many as
# Commander's (EDHREC_RANKED_CARDS): every player's deck is counted, so
# the count runs on to cards one deck plays, 11,131 of them on
# 2026-12-15, where the 1,000th was in 1.1% of the 7,368 decks
TOPDECK_KEPT_CARDS = 1000
# The days are asked for this many at a time, so no answer carries a
# month of decklists at once
TOPDECK_DAYS_PER_CALL = 6
# Seconds between two calls: TopDeck allows 5 searches a minute
TOPDECK_PAUSE = 13.0
# A search with every deck's list is a big answer, built slowly
TOPDECK_TIMEOUT = 120
TOPDECK_HEADERS = {
    "User-Agent": "meta-morphis (https://github.com/Khimich13/meta-morphis)",
}

# Whether the counts of Magic Online's decklists are made on another
# computer and sent here, rather than made here. mtgo.com doesn't answer
# GitHub's servers (issue #85), so a home computer counts the decks and
# sends the counts to COUNTS_BRANCH - see send_counts.py - and the daily
# run on GitHub sets META_MORPHIS_COUNTS_SENT=1 to use them as they are.
COUNTS_SENT = os.environ.get("META_MORPHIS_COUNTS_SENT") == "1"
# The branch of this repo the counts are sent to: one commit of their
# files, with no history, replaced each time
COUNTS_BRANCH = "counts"

# Scryfall
# Scryfall's file of every printing, one card per line - see
# scryfall/bulk.py. This address says where today's file is; the file
# itself comes from data.scryfall.io, which has no rate limit.
SCRYFALL_BULK_DATA_URL = "https://api.scryfall.com/bulk-data/default-cards"
SCRYFALL_SYMBOLOGY_URL = "https://api.scryfall.com/symbology"
SCRYFALL_CATALOG_URL = "https://api.scryfall.com/catalog/"
SCRYFALL_SETS_URL = "https://api.scryfall.com/sets"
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
# mtgo.com's month pages failing for long, or changing, fails the daily
# run and GitHub reports it, instead of the old lists being published day
# after day. A short outage still publishes the slightly older lists.
EXPORT_STALE_AFTER = 3 * DAY

# Scryfall's card data older than this makes the run fail after the
# export, so GitHub reports a download that has failed for a week. The
# export still uses the old file: cards change little in a week.
SCRYFALL_STALE_AFTER = 7 * DAY

# A format's newest counted decks more than this many days before today
# make the run fail after the export, so GitHub reports Magic Online's
# decklists no longer coming in. Its file is still published: the day
# the app shows is honest. mtgo.com posts Leagues every day, so the
# newest day is today; this leaves room for a short outage.
DECKS_STALE_AFTER_DAYS = 4

PROJECT_ROOT = Path(__file__).resolve().parents[1]

# Each format's last count of its decks, a JSON file each - see
# meta/saved_count.py. Kept between runs, like everything in data/,
# which the daily run caches and git ignores.
COUNTS_DIR = PROJECT_ROOT / "data" / "counts"

# The last downloaded copy of Scryfall's card data, next to the counts,
# so the daily run keeps it between runs too
BULK_PATH = PROJECT_ROOT / "data" / "default-cards.jsonl.gz"

# The downloaded decklists of the DECKLISTS_DAYS days counted, in
# <yyyy>/<mm>/<dd> folders by the event's day, kept between runs like
# the above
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
