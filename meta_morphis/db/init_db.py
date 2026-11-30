import sqlite3

# Bump this whenever the schema changes, and add a `if current_version < N:`
# block below with the migration steps. CREATE TABLE IF NOT EXISTS alone
# can't detect an existing table whose columns have drifted from what the
# code now expects - this guard makes that drift loud instead of silent.
SCHEMA_VERSION = 6

# The version a new database is made at. The steps to versions 1 to 5,
# most of them undone by a later one, were folded into the one that makes
# today's tables, so a database still at one of them can't be upgraded.
FIRST_VERSION = 6


def init_db(conn: sqlite3.Connection) -> None:
    c = conn.cursor()

    # Enable WAL mode for better concurrency and safer writes
    c.execute("PRAGMA journal_mode=WAL;")

    current_version: int = c.execute("PRAGMA user_version").fetchone()[0]

    if current_version > SCHEMA_VERSION:
        raise RuntimeError(
            f"Database is at schema version {current_version}, but this "
            f"build only understands up to version {SCHEMA_VERSION}. "
            f"Refusing to run against a newer schema - update the app."
        )

    if 0 < current_version < FIRST_VERSION:
        raise RuntimeError(
            f"Database is at schema version {current_version}, older than "
            f"version {FIRST_VERSION}, and can't be upgraded. Delete it and "
            f"run again: it holds only each format's count, which is made "
            f"again."
        )

    # A new database, which SQLite starts at version 0
    if current_version == 0:
        _create_tables(c)
        current_version = FIRST_VERSION

    # Next schema change adds a block here, e.g.:
    # if current_version < 7:
    #     _migrate_to_v7(c)
    #     current_version = 7

    c.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    conn.commit()


def _create_tables(c: sqlite3.Cursor) -> None:
    # IF NOT EXISTS, since each CREATE is saved on its own: a run stopped
    # before the version was stamped leaves a database at version 0 that
    # already has some of the tables.

    # When each format was last counted, as Unix time, and the day of the
    # newest decks in that count, e.g. "2026-11-19", which the app shows -
    # see count_meta_cards. No day for a format ranked by EDHREC.
    c.execute("""
        CREATE TABLE IF NOT EXISTS meta_refresh (
            format TEXT PRIMARY KEY,
            last_updated INTEGER NOT NULL,
            decks_to TEXT
        )
    """)

    # Each format's count of its decks, one row per card - see rank_cards
    c.execute("""
        CREATE TABLE IF NOT EXISTS meta (
            name TEXT NOT NULL,
            format TEXT NOT NULL,
            rank INTEGER,
            percent REAL,
            avg_copies FLOAT,
            PRIMARY KEY (format, name)
        )
    """)
