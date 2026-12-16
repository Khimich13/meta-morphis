# MetaMorphis

An app for learning the most played cards of a Magic: The Gathering format,
in short quiz lessons.

Pick a format (Pauper, Premodern, Pioneer, Standard, Modern or Commander)
and learn its 50, 100 or 200 most played cards, of the colors and types
you choose: "Pauper's 50 most played blue creatures", or its noncreature
artifacts. Each question shows a card's artwork, or the whole card with
its name covered, and asks which card it is - or the whole card with its
mana cost, or a creature's power and toughness or types, covered, and
asks what they are. Cards you miss come back sooner, and cards you know
come back later, so lessons spend their time where it's needed.

It runs in the browser on phones and computers, installs to the home screen
like an app, and works offline once a list has been opened: all of it, or
the next few lessons of a list of hundreds of cards.

## Features

- Lessons of ten cards, with missed cards repeated until answered right
- Spaced repetition: each card has a level from 0 to 5 that decides when it
  comes back. A right answer moves it up a level and a wrong one down, and
  only the first answer of each day counts.
- A daily streak, cards seen and mastered, and cards due for review on the
  start screen
- A card list for each list, with three pips above each card for
  the steps to Mastered (level 3 and up), sorted by how much each card
  is played, newest first, A to Z, cost or color. It also works with
  the phone turned sideways, with its own number of cards per row.
- Lists of your own: cards typed in or pasted from a decklist, or every
  card some filters pick - a format's legal cards or every card, by
  color, type and mana value - added at once, even thousands
- Full-size card view, swiping between cards, flipping double-faced cards, and
  turning the phone to read cards printed sideways (and an aftermath
  card's second half)
- Card names read aloud
- Installable and usable offline

## How it works

```
 Magic Online ─► decklists ─► counts ──┐
                 (daily, on a home     │
                  computer)            │
 TopDeck.gg ───► cEDH decklists ───────┼─► Python exporter ──► JSON files ──► web app
 Scryfall ─────► card data, ───────────┘   (daily, on           (GitHub Pages)
                 EDHREC rank                GitHub Actions)
```

- **`meta_morphis/`** (Python) counts the most played cards of each
  format in the last 30 days of decklists Magic Online publishes on
  [mtgo.com](https://www.mtgo.com/decklists), keeping each format's last
  count in a JSON file. mtgo.com doesn't answer GitHub's servers, so a
  home computer counts the decks once a day and sends the counts to the
  `counts` branch. cEDH's, competitive Commander's, are counted from the
  tournament decklists TopDeck.gg's API gives. Commander's, which
  Magic Online publishes no decks of, follow EDHREC's rank of each card,
  which Scryfall's card data carries. It reads each card's
  data from Scryfall's daily file of every card, downloaded only when
  Scryfall has made a newer one. Its exporter writes a JSON file for each
  format, of every card its decks play, every card in `cards/`, and a
  search file with each card's colors, cost, types, legality and how much
  it is played. It reads
  card pictures with Tesseract to find a card's name in its text box, and
  keeps what it found in `meta_morphis/name_in_text.json`, in git.
- **`web/`** (React, TypeScript, Vite) is the app. It reads those JSON files
  and loads card pictures from Scryfall's image servers. Progress is kept in
  the browser.
- **`.github/workflows/deploy.yml`** runs once a day, on every push to
  main and when new counts are sent: it checks the code, runs the
  exporter with the counts sent, builds the app and publishes it to GitHub
  Pages.

The reasoning behind these choices is in [docs/decisions.md](docs/decisions.md).

## Running it locally

You need [uv](https://docs.astral.sh/uv/) for Python 3.10 or newer,
Node.js 26, and [Tesseract](https://tesseract-ocr.github.io/) (`sudo apt
install tesseract-ocr`). Without Tesseract the export still works, but cards
with their name in their text box are asked only by their artwork.

Write the card files (the first run downloads Scryfall's card data, about
80 MB, and the last 30 days of decklists, about 300 pages of mtgo.com,
which builds a big event's page slowly: 146 of them took 48 minutes on
2026-12-14, so the first run takes over an hour, and later ones about
ten minutes):

```bash
uv run python -m meta_morphis.export
```

cEDH's count needs a TopDeck.gg API key, free from
[topdeck.gg/developers](https://topdeck.gg/developers), in the
`TOPDECK_API_KEY` environment variable; without it, the export of cEDH
fails and the other formats are still written. The daily run takes it
from the repository secret of the same name (Settings → Secrets and
variables → Actions).

It reads the pictures of printings not yet in
`meta_morphis/name_in_text.json` and adds them there: commit the file, so
the daily run doesn't read them again.

The export reads the pictures of cards a format plays, and of other
cards not read yet for at most 15 minutes, which covers a new set. To read
every other card's too, so cards on a player's own list are asked by their
full picture with the name covered (about 2 hours on 12 cores; stop it with
Ctrl+C at any time, and run it again to go on):

```bash
uv run python -m meta_morphis.read_every_picture
```

Then commit `meta_morphis/name_in_text.json`.

Start the app at http://localhost:5173:

```bash
cd web
npm ci
npm run dev
```

The offline features only work in a built copy: `npm run build`, then
`npm run preview`.

### Sending the counts

GitHub's servers can't reach mtgo.com, so the published lists come from
counts made on a computer that can. Once a day it runs:

```bash
uv run python -m meta_morphis.send_counts
```

This downloads the new decklists, counts each format, replaces the
`counts` branch with one commit of the count files (only the numbers the
app shows, no decklists), and starts the Deploy workflow with the GitHub
CLI's login. A Windows scheduled task can run it every evening:

```powershell
$run = New-ScheduledTaskAction -Execute "wsl.exe" -Argument '-e bash -lc "cd ~/meta-morphis && uv run python -m meta_morphis.send_counts > data/send_counts.log 2>&1"'
$at = New-ScheduledTaskTrigger -Daily -At 8pm
$when = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3)
Register-ScheduledTask -TaskName "MetaMorphis counts" -Action $run -Trigger $at -Settings $when
```

`-StartWhenAvailable` runs it as soon as the computer is back on after a
missed evening. The last run's log is `data/send_counts.log`.

### Tests and checks

```bash
uv run pytest        # Python tests
uv run mypy .        # Python type check
uv run ruff check .  # Python lint
uv run ruff format . # Python formatting
cd web
npm test             # app tests
npm run check        # TypeScript type check
```

## Credits

Card data and images come from [Scryfall](https://scryfall.com). The most
played cards are counted from the decklists
[Magic Online](https://www.mtgo.com/decklists) publishes, and cEDH's from
the tournament decklists provided by [TopDeck.gg](https://topdeck.gg);
Commander's follow [EDHREC](https://edhrec.com)'s rank of
each card, as Scryfall's card data gives it. This project is not affiliated
with any of them.

MetaMorphis is unofficial Fan Content permitted under the Fan Content Policy.
Not approved/endorsed by Wizards. Portions of the materials used are property
of Wizards of the Coast. ©Wizards of the Coast LLC.
