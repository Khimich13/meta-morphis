# Decisions and rules

The choices that shape the project, and the rules it has to follow. What's
next is in the [issues](https://github.com/Khimich13/meta-morphis/issues);
what has been done is in the commit history.

## How the project is built

- **Two halves, a set of files between them.** Python fetches the data and
  writes JSON files of cards. The app reads those files and
  loads card pictures from Scryfall's image servers. The app never calls
  Scryfall's API or mtgo.com itself, so its users can never overload
  them.
- **The exporter is one command,** `meta_morphis/export.py`, with three
  modules beside it: `card_layout.py`, where things are printed on a
  card's picture, `export_card.py`, what the app gets for each card, and
  `export_search.py`, the search file below.
  It writes one file per format (`pauper.json`, …), of every card its
  decks play, and `formats.json`, which lists what exists. It also writes
  every card, for the player's own lists, in `cards/`: 256 files by the
  first two characters of their oracle id, so a phone loads only the
  files of the cards it adds. Their names are found in the search file
  below (the index of names that `cards/` once had went on 2026-12-08). A card's file never changes, as its oracle id doesn't.
  Left out: cards no format names in Scryfall's `legalities` (legal,
  restricted or banned): playtest cards (Mystery Booster 2's), most
  joke cards, souvenir front cards, planes, schemes, Vanguards, 822
  cards on 2026-12-02 outside the joke sets. A new set's previewed cards come in
  on its release day, when Scryfall marks them legal.
- **One search file for finding cards by what they are,** `search.json`:
  a short row for each card in `cards/`, with its colors, mana value,
  every face's type line, the app's formats it is legal in, the day of its first
  printing, EDHREC's rank, and each format's rank and share of decks for
  every card played there. The filters that add cards to the player's
  lists pick and order cards by these, and the names entered are found
  in it. Every card in the other files has
  them too, but a filter would have to load all 256 files in `cards/`
  (5.0 MB compressed). Each
  row is an array rather than an object, so field names aren't repeated
  on 32,000 cards: 4.8 MB, 1.5 MB as GitHub Pages sends
  it compressed (2026-12-01), most of it the oracle ids, which stay, as
  progress is kept by them. A card's colors are its own, not its color
  identity, and a double-faced card's are its front's. Its types are its
  front's too, as it is in hand: Emeria's Call, "Sorcery // Land", is a
  sorcery. The Type line filter finds a word on any face, so "Adventure"
  finds the Adventure cards and a back's creature type its card: the
  file had only the front's type line until 2026-12-17, and no filter
  could find them (20 KB more, 5 KB compressed, for 847 cards).
- **The data refreshes once a day.** A home computer counts the
  decklists at 8 pm Eastern, 01:00 UTC, just after mtgo.com's day ends,
  and sends the counts (below), which starts a run on GitHub Actions at
  once. mtgo.com fills each day's League page through the day, so each
  count also downloads yesterday's events again. GitHub runs again daily
  at 21:17 UTC, for Scryfall's new card data and to report counts that
  stopped coming. cEDH's decks are counted there, on GitHub, from
  TopDeck.gg's API (below), once in any 20 hours.
- **Scryfall's card data comes from its file of every printing** ("Default
  cards" bulk data), not from looking cards up one by one: Scryfall asks for
  its bulk files when many cards are looked up, and they have no rate
  limit. It is downloaded only when Scryfall has made a newer one, and kept
  between runs. If the download fails the last copy is used, and after a
  week of that the run is marked as failed, so GitHub reports it. A name on
  a list must match a card's name exactly, ignoring case and accents: its
  full name first, then a front face, then another face, then the name
  Magic Online sells a Universes Beyond card under (Scryfall's
  `printed_name`: Peter Parker is "Surris, Spidersilk Innovator"). A
  name two cards share stands for the one some format names, if only one
  does: Pick Your Poison, not its playtest card.
- **A change in Scryfall's values is reported** (issue #96). Where things
  are on a card's picture is decided by Scryfall's layout, frame, frame
  effects and border color, and by some words of the type line. By
  2026-12-17 battles had changed from the layout "battle" to
  "transform", and nothing failed: they just showed wrong. So the values
  known are listed in `known_values.py`, and each export compares them
  with the paper cards in Scryfall's file. A new value, or a known one no
  card has any more, marks the run as failed after the app is published,
  so GitHub reports it, and the run's page lists them. Once a value is
  handled its list is changed, and the report stops. A value that stays
  but changes its meaning isn't noticed.
- **One format failing doesn't stop the others.** It keeps its previous
  file, the other formats are published, and the run is then marked as
  failed, so GitHub reports it. A format whose decks couldn't be counted
  for three days fails on purpose, rather than its file being published
  again unchanged.
- **The app is React, TypeScript and Vite,** in `web/`. It is a progressive
  web app: installable, and usable offline once a list has been opened:
  all of it, or a big list's next lessons (below).
- **Hosting is GitHub Pages,** free for a public repository.
- **Progress is saved on the device,** in the browser's storage, under each
  card's Scryfall `oracle_id`, which stays the same across reprints. So what
  a player knows about a card counts in every format and list it appears in.
- **Saved data lives in IndexedDB, not localStorage** (issue #89).
  localStorage allows a site about 5 MB, and progress shared it with the
  player's lists: three lists of every card (about 1.25 MB each) and two
  more filled it, so a new list was refused and progress would have
  stopped saving without a word. IndexedDB's room is a share of the
  device's free space. The app reads everything into memory once as it
  opens, so the screens read it at once, as they did localStorage, and
  the share sheet for a backup still opens in the tap. Each list is
  saved on its own, so a change to one doesn't write all of them.
  Nothing saved in localStorage was carried over: there were no players
  yet.
- **Cards come back by how well they're known** (Leitner boxes): a right
  answer makes a card wait longer before it is asked again, a wrong one moves
  it back a step and brings it back the next day. Only a card's first answer
  each day counts.
- **A big list gets only its next lessons ready** (issue #58). A list of
  up to 200 cards, as many as a meta list takes, has every card's data
  and pictures loaded and saved for offline use. A bigger one, which can
  have thousands, has only the 50 cards its next five lessons are likely
  to ask: the cards due, the most overdue first, then the next 15 new
  ones (three a lesson), then seen cards not due yet, the soonest first,
  then more new ones - the order a lesson picks in, so it asks the same
  cards from these as from the whole list. They are worked out again
  when a lesson ends or is left, never during one, and a card's pictures
  are deleted once it leaves them. New cards come in an order shuffled
  once on each device (by a saved seed and the oracle id), rather than
  drawn again each lesson, so the next ones are known ahead. The limit
  was 50 at first; 200 was chosen on 2026-12-05 so that every meta
  list's card list still shows every picture offline.
  The card list shows any list's first 50 cards, and 50 more each time
  its end comes within a screen of view or the large view nears its last
  card, so a list of thousands opens as fast as a short one.
- **A player's list loads its cards' data when it is needed** (issue
  #75). It keeps only their oracle ids, about 39 bytes a card, and its
  cards are always the latest export's.
  Their data comes from the every-card files: the next lessons' cards
  (every card of a list of up to 200), and the card list's as it
  scrolls. Only the cards asked for are kept, not the rest of their
  files, and they stay while the app is open, so each loads once. A file
  that can't load (offline, never downloaded) leaves only its cards out
  of a lesson, rather than failing the whole list. A meta list's cards
  come from its format's file, which has them all, and are found the
  same way.
- **The card list sorts, for viewing only** (issue #76). A meta list:
  most played (its file's order, the default), newest first (first
  printing), A to Z, cost (mana value) or color (white, blue, black,
  red, green, then two colors or more, then colorless; each by cost).
  A player's list has Commander's most played (EDHREC rank) in place of
  most played, as its cards come from many formats, and is A to Z by
  default. The order the cards were added in is not offered: cards
  added by filters come in no particular order. One order is saved for
  every meta list, so it stays as the size, colors or types change;
  each player's list saves its own with it. Lessons pick cards by
  progress, whatever the order. A big list sorts by its rows in the
  search file, which has every field the orders need, kept for the
  list's cards while the app is open; a list whose cards are all loaded
  sorts at once. The cards an edit screen would add sort as a player's
  list, A to Z at first, by the search file its form has loaded; their
  order is kept while the screen is open, not saved, as they are no
  list yet.
- **Two kinds of question about the name:** a card's artwork alone, or its full picture with
  the name painted over by the title bar around it, the mana cost still
  showing, and painted over in the text box too. The second is asked only
  about a card with one name on one side, in English. A saga, class or
  case counts: its title bar is a normal card's, and its text is read
  beside its artwork, with its type line when that has a word of the
  name (Urza's Saga). So does a planeswalker in the modern frame: its
  title bar, thinner and higher, has its own measures, and its type
  line, which nearly always names it ("— Teferi"), is read with its
  text, always. Its type must be found there and covered, or the card is
  left out: a short one like "Ral" read badly would show. So does a
  transform card, by either side: each shows only its own name and
  text. The front's name starts after an icon; the back's after one
  too, or, when the icon sits on the right where a mana cost would be,
  where a normal card's starts. So does a modal double-faced card, by
  either side: the strip at its bottom left shows the other side's type
  and mana cost or ability, never its name, and both sides' names start
  after an icon. An adventure or a prepare card does, by
  each part: see below. A card that can be asked both ways gets
  either, half the time each.
- **A card can be asked its mana cost too,** a third kind of question,
  as often as each of the others, and sharing the card's one level with
  them: its full picture with the cost painted over the same way and
  the name in sight, and four costs to choose from, drawn with
  Scryfall's symbol pictures. The wrong ones are near the right one:
  one generic mana more or less, one more or one fewer of a symbol it
  has, or one swapped for a generic mana or the other way round. Every
  kind of symbol stays at least once: the frame shows the colors. Asked
  for now only of a card with one side and one cost, in a frame whose
  title bar is measured. The cost is covered a little wider than
  measured, and the 1997 frame's symbols were measured again for it:
  see COST_AREAS in `card_layout.py`.
- **A creature can be asked its power and toughness too,** the same
  way: as often as each of the other kinds, sharing the card's one
  level, its full picture with the two painted over in their box at the
  bottom right, and four answers to choose from. The answers are the
  corners of a square: the card's own, the power one more or one less,
  the toughness one more or one less, and both - a 2/2 offers 2/2, 3/2,
  2/3 and 3/3, or another square around it. Each shares a number with
  two others, so none stands out; answers all around the card's own
  would give it away as the one in the middle. Never below 0, and a
  toughness of 0 only on a card that has it. Asked for now only of a
  card with one side, or an adventure's or prepare card's main part, in
  the modern or 2003 frame, whose box was measured (see
  POWER_TOUGHNESS_BOXES in `card_layout.py`), and only when both are whole
  numbers - not Tarmogoyf's */1+*. The older frames print them on the
  frame itself, with no box to paint them over with. A spacecraft
  prints them in its text box, and isn't asked.
- **A creature can be asked its creature types too,** the same way: as
  often as each of the other kinds, sharing the card's one level, its
  full picture with the type line painted over in its bar, and four
  answers to choose from. The answers are the corners of a square, as
  for the power and toughness: its own types, the first swapped for
  another, the last swapped for another, and both - a Goblin Warrior
  offers Goblin Warrior, Elf Warrior, Goblin Scout and Elf Scout. A word
  is swapped for one other creatures have in the same place, a first for
  a first and a last for a last, from the cards being learned first; a
  single type for three other single types. Asked for now only of a
  creature with one side, or an adventure's or prepare card's main
  part, in the modern frame (see CREATURE_TYPE_LINES in `card_layout.py`),
  and not of one whose name holds every word of its types (Goblin King,
  a Goblin): the question would answer itself and move the card up a
  level for nothing. The 2003 frame's set symbols fill the bar's height,
  and smear the paint (#47). The types are today's Oracle ones, which an
  older printing may not print (Hound for today's Dog, Viashino for
  Lizard): one card on the lists on 2026-11-22, Wild Mongrel, which is
  in the 2003 frame, and about one in twenty over every card (#48).
- **The set symbol stays in sight** on the type line: the paint stops a
  few pixels before it. Symbols differ in width, so where a set's symbol
  starts is measured once, on one of its cards with a short type line,
  and kept in git (`set_symbols.json`, see `set_symbols.py`); the daily
  run measures a new set's. A long line never runs into the symbol - the
  card squeezes it to fit - but can end 3 pixels before it, and a set's
  symbol sits up to 2 pixels apart from one scan to the next. So the
  paint's right edge takes its colors, row by row, from the column past
  it closest to the bar's color at the left end, which leaves out the
  edge of a round symbol reaching in. Chosen on 2026-11-22 on the 313
  creatures in the modern frame on the lists then and drawn at random:
  every letter covered and every symbol whole. Of the 169 sets with
  such creatures then, 4 couldn't be measured, their creatures all with
  long lines, and aren't asked.
- **A double-faced card is asked by either side,** half the time each:
  by its back's artwork, as by its front's, and a transform or modal
  double-faced card's by its back's full picture too. The answers name
  one side each: the side asked for the card itself, either side for a
  wrong answer, so a back's name never tells the right one apart. After the
  answer the card shows the side asked first; the other is a flip away.
- **An adventure or a prepare card is asked by either part,** half the
  time each: its main part, as any card, or the second, smaller spell
  printed on it (Petty Theft on Brazen Borrower), by its full picture
  only - the artwork is the main part's. One part is asked at a time,
  with the other's name left in sight. The spell's name is covered in its
  own small title bar, measured on the six on the lists on 2026-11-16 -
  on the left on an adventure (an omen too), on the right on a prepare
  card - and the text box is read for each part's name, its own half
  first. The answers name one part each, as a double-faced card's name
  one side: the part asked for the card itself, either part for a wrong
  answer.
- **A split card printed sideways is asked by either half,** half the
  time each (Wear // Tear, the Rooms), in the modern frame and, since
  2026-12-18, the 2003 and 1997 ones (Hit // Run, Life // Death): by its
  half of the artwork, which Scryfall crops with both side by side and
  the app cuts in two, or by its full picture with its name covered and
  the other half's left in sight. Each name bar runs up the card's left
  side, in the same place with fuse or without, measured on 2026-12-18
  in each frame on every card shown in it, 68 in all; a Room's sits
  elsewhere, measured on 2026-12-19 on all 28. A half whose name may be
  in either half's rules text too ("Fire deals 2 damage") is asked by
  its artwork only. The name is painted along its own line, as it reads.
  The answers name one half each, as for a part above. Turning the phone
  sideways during the question opens the card in the large view the
  right way up, its name still covered, as the answer card does after
  it.
- **A flip card is asked by either half,** half the time each (Kamigawa's
  20: Akki Lavarunner // Tok-Tok, Volcano Born), since 2026-12-19: by the
  artwork the two share, or by its full picture with that half's name
  covered. For the half printed upside down the card and the artwork are
  shown turned around, so it reads the right way up, and so is the answer
  card, and its large view: a card asked one way up and answered the other
  would be hard to follow. A button turns the card around to read the other
  half, there and in the card list, like a double-faced card's. The other
  half's name is left in sight, as on a split card, unless the two share a
  word (Erayo, Soratami Ascendant and Erayo's Essence, Kitsune Mystic and
  Autumn-Tail, Kitsune Sage: 6 of the 20): then each would give the other
  away, and both are covered, in the text too. Both halves' texts are always
  read for their names, the flipped one's on the picture turned around: the
  Oracle text says "Goka" where the card prints "Goka the Unjust". Costs,
  power and toughness and creature types aren't asked yet (#46, #47).
- **An aftermath card counts as upright** (Rags // Riches): it is asked
  whole, by its upright first half's artwork. Only its second half is
  printed sideways, turned the other way from a split card's halves, so
  the large view turns it a quarter counterclockwise in landscape, and
  turning the phone opens the answer card there, as it does a split
  card.
- **A card that melds flips to its back, half of the melded card**
  (since 2026-12-16). Two cards meld into one (Bruna, the Fading Light
  and Gisela, the Broken Blade into Brisela, Voice of Nightmares),
  printed in halves on their backs, turned a quarter clockwise.
  Scryfall has no picture of those backs, only the melded card's whole
  picture, so the app shows its half of that, turned as printed:
  Card Kingdom's photos of the backs (four sets) showed the card that
  shares the melded card's collector number (Bruna 15, Brisela 15b)
  carries the bottom half, its partner the top half, with the name.
  The melded printing is the one in the same set: Scryfall's own link
  can point at another. The back reads turned counterclockwise, as an
  aftermath card's second half. Lessons never ask about it: it is half
  a card. The melded cards themselves have no back to flip to: on the
  table they are the two backs put together.
  - **Stretched, an exception to Scryfall's rules** (below), chosen
    on purpose: the melded card's picture is one card's size though
    printed across two, so a half, turned, is 3% narrower than a card.
    Filling the card's shape undoes that squeeze, matching the printed
    back. Pictures of the real backs from elsewhere were the other way;
    Card Kingdom's are a store's own, with no terms found that allow
    them, and no other source has them.
  - **No credit beside a top half, as printed:** the artist and
    copyright are on the bottom half, which the top half's back leaves
    out, as the real card does.
  - **A line under the card in the large view names the partners:**
    "Melded from Bruna, the Fading Light and Gisela, the Broken Blade"
    under Brisela, whose picture names neither, and "Melds into
    Brisela, Voice of Nightmares" under either of those, and "Part of
    Brisela, Voice of Nightmares" while its back shows, as a bottom
    half shows no name. Only in the large view: under a small card in the list it would push that row
    out of line. Plain names, not links: the other cards are rarely on
    the same list, and opening one would need a view of a card over
    another, too much for 7 melded cards. Not on a question's card,
    where the names would point to the answer.
- **The artwork comes from Scryfall,** cut out by them, except where
  their cut catches text around it: then the app cuts it from the card's
  large picture itself, at the measured art box. Only Summon: Esper
  Maduin, as of 2026-11-15, when every card's cut was compared with its
  art box; it is named in the code, not found by its kind. Its name is
  shown without "Summon:" too, which read oddly and was the only one on
  the lists: the word alone told it apart. Since 2026-12-16 the app cuts
  two kinds of card's artwork too. An aftermath card's: Scryfall's holds
  both halves' side by side, and the question shows the first half's
  alone, the one upright on the card (Rags // Riches), so a right answer
  flies it into its place. A melded card's (Brisela, Voice of
  Nightmares): its artwork runs out to the card's border on both sides,
  past Scryfall's cut, which left the card's buttons short of its
  corner.
- **The name in the text box is found by reading the picture** with
  Tesseract, once per printing, whenever it may be printed there: in the
  Oracle or flavor text, a word of it alone in the flavor text ("Lórien"
  on Lórien Revealed), as "this creature" and the like on a printing
  older than Foundations or a reprint (which may print the name instead),
  or as an old creature's "Summon" type line. A keyword's reminder text
  doesn't count: it says "this card" on every printing. A word of the
  name standing alone is left in sight when it is a subtype from
  Scryfall's lists ("a Goblin card"), or when the card's own Oracle text
  uses it, or its plural, apart from the name ("a card from a graveyard"
  on Graveyard Trespasser, "cards from graveyards" on Graveyard Glutton,
  though not in an ability's name like "Wasp's Sting"): a word of the
  rules tells nothing of which card it is. Any other is covered,
  up to three: a place or a person, like
  "Locthwain's" in a flavor text, gives the answer away. So is a word
  that only starts like one of the name's: "coastline" on Stormcarved
  Coast. Two or more words of the name side by side in its order are
  covered together, short ones and subtypes too, which alone would stay:
  "Bala Ged" on Bane of Bala Ged, "Kyoshi Warriors" on Kyoshi Warrior
  Exemplars. Not subtypes only ("a Goblin Warrior token"), nor "of" or
  "the" at either end. A word of the card's own Oracle text that is no word or piece of
  the name is plain text, never the name read badly: "can't" on Orim's
  Chant. A reading that leaves anything else like a word of the name -
  run together, broken at a line's end, or with a piece of the name next
  to it - or reads the text poorly, leaves the card to its artwork: a
  missed name gives the answer away. A picture is read enlarged and in color first; when that
  leaves the card out, it is read again in grayscale at its own size,
  which reads the textured text box of an old frame far better and a few
  other cards worse - so it only gets the cards the first reading gave up
  on. What was read is kept in git, as the first reading of many cards
  takes hours. The app paints over the name there from the paper just
  above and below it, which leaves out the print and the box's border.
- **Each card is shown in its most familiar printing:** the artwork that
  appears on the most regular English paper printings, in its newest
  printing. The question and the full card after answering always show the
  same printing. A card with no regular printing outside the joke sets
  is chosen the same way from its special ones (borderless, promo,
  "future" frame and the like), or its joke ones, leaving out only
  gold-bordered, oversized and memorabilia cards, which no tournament
  allows. Their frames change from set to set, and joke sets break the
  rules, so such a card is asked about by its artwork only: 305 legal
  cards printed only in special versions on 2026-12-15 (Flash
  Photography, Permission Denied in cEDH), and Unfinity's 119 legal
  ones (Clowning Around). Most of Unfinity's are in the plain modern
  frame, black-bordered, with the artwork where that frame's art box
  says: they keep the art box, for the buttons over the card and the
  artwork flying into place after an answer, but nothing else is placed
  on them. Its Attractions and showcase versions get no box.
- **The lists are this project's own count of Magic Online's decklists,**
  not another site's statistics, except Commander's (below); cEDH's are
  this project's own count of TopDeck.gg's (below). Magic Online publishes the decks of its
  events at <https://www.mtgo.com/decklists>. Each daily run downloads
  the new events of the last 30 days (below) and counts every format's
  decks: a card's share is the share of decks playing it, in the main
  deck or the sideboard. A format's file has every card its decks play, the most
  played first, basic lands left out, and the app cuts the player's list
  from it: the first 50, 100 or 200 of the colors and types chosen, by
  the types on the card's front, by the filters' rules (below): leaving
  out Creature and Land gives the spells (issue #74). A second tap on a
  type's button leaves it out, and the button then says so as Magic
  writes it, "Noncreature"; a third makes it neither. The choice is made
  on the Formats screen and taken by a button, so the list changes once.
  A new player starts on the 50 most played nonland cards: lands took 4
  (Pauper) to 21 (Commander) of each format's 50 most played on
  2026-12-02. One file rather than one per list, as before: 77 KB
  (Premodern, 535 cards) to 189 KB (Modern, 1,185 cards) compressed on
  2026-12-02, and any list of the format works offline once its file has
  loaded. Magic Online publishes
  only the top finishers of its Challenges and the undefeated League
  decks, so the lists describe winning decks. The app shows the newest
  day with an event, which stops moving if mtgo.com stops posting or
  can't be read. The 30 days counted end on that day rather than today,
  so meanwhile the lists stay as full as on the last day instead of
  emptying as the days age out (issue #79). When the newest decks
  counted are more than 4 days old the lists are still published, and
  the run is then marked as failed, so GitHub reports it (issue #82).
  Checked against MTGGoldfish's lists on 2026-11-18: 30
  days with sideboards put 74-94% of each format's 50 most played cards
  in the counted top 50, more than any other rule tried (issue #27).
- **The decklists are read from mtgo.com itself** (issue #84): a page
  for each month lists its events, and each event's page has its decks
  as JSON. Until 2026-12-14 they came from
  [fbettega's archive](https://github.com/fbettega/MTG_decklistcache), a
  copy of the same pages on GitHub, which stopped on 2026-11-29, and
  before that for 3 days in April and about 4 weeks in July. Another
  copy, Jiliac/MTGODecklistCache, updates weekly and has no Premodern.
  A copy is no fallback either: it reads the same pages, so it breaks
  when they change. Each event is saved under its day and name in the
  archive's shape, so the archive's files kept counting until their
  days were over. mtgo.com takes 12 to 27 s to build a big event's page
  and gives up at 30 s, sending its list of events instead; it finishes
  the page anyway and sends it later at once, so the run asks again
  twice, 90 s apart, and leaves the rest to the next run. A month's
  page it gives up on comes with no events (November 2026's, more than
  once on 2026-12-14), so the months of the days counted are asked for
  again the same way, and the events saved count whatever a month's
  page lists. Today's and yesterday's events are
  downloaded again on each run, as a League's page fills in through its
  day. mtgo.com writes a split card "Wear/Tear" where Scryfall writes
  "Wear // Tear", so names are compared with " // " as "/"; a name with
  a slash of its own, "Summon: Choco/Mog", stays as it is. So 1,321 of
  the 1,323 names on 11 of its pages, of the five formats, matched
  Scryfall's data on 2026-12-14; the other two were left out from the
  archive's decks too.
- **The decks are counted on a home computer** (issue #85): mtgo.com
  doesn't answer GitHub's servers. Both runs after #84 timed out
  connecting on every try (2026-12-14), while a home connection got
  through in 0.4 s; mtgo.com runs on Daybreak's own network, so its
  firewall most likely drops traffic from cloud servers. The home
  computer runs `meta_morphis/send_counts.py` once a day: it counts each
  format, replaces the `counts` branch with one commit of the count
  files, no history, and starts the Deploy workflow, which takes the
  counts from there and never calls mtgo.com. Only the counts are sent,
  the numbers the app shows anyway; a branch or private repo of the
  decklists themselves would republish them or need a token. A server
  may be refused the same way, and paid proxies through home connections
  would get around Daybreak's block. While the home computer is off the
  app keeps its last lists; counts more than 3 days old are not
  published again, and decks more than 4 days old fail the daily run,
  so GitHub reports it.
- **Commander's lists follow EDHREC's rank of each card,** which
  Scryfall's card data carries as `edhrec_rank`: "this card's overall
  rank/popularity on EDHREC". Magic Online publishes no Commander decks,
  only Duel Commander's - a one-on-one format with a ban list of its own -
  and only 63 of those in the 30 days to 2026-11-23, a fifth of
  Premodern's 333. EDHREC counts the decks players build on deck-building
  sites, not winning decks, and Scryfall doesn't say how recent the rank
  is, so the app shows no day of the newest decks for Commander. The
  1,000 highest ranked cards legal in Commander stand in for its count,
  and its file has them all, as another format's has its count (issue
  #2).
- **cEDH's lists are counted from TopDeck.gg's tournaments** (issue #55).
  cEDH is Commander played to win, under Commander's rules and ban list,
  so it is a format of its own in the app, with its own list, but not a
  legality: the filters for adding cards offer Commander's and not
  cEDH's. EDHREC's rank follows casual decks, and Magic Online holds no
  cEDH events; TopDeck.gg runs most of them and has a free API
  (<https://topdeck.gg/docs/tournaments-v2>). Each daily run asks it for
  the finished "EDH" events of the last 30 days with 16 players or more,
  6 days a call to stay within its 5 searches a minute, and counts every
  player's deck with a list, commanders included: every deck, where
  Magic Online publishes only the winners', so the count says what cEDH
  plays. A deck whose list is a link to another site (Moxfield and the
  like) is left out rather than fetched from there. Counting every deck
  runs on to cards a single deck plays: 11,131 cards in 7,368 decks of
  324 events on 2026-12-15. Only the 1,000 most played are kept, as many
  as Commander's, down to cards in about 1% of decks; the whole count
  would make a file of some 16 MB and pictures of thousands of cards to
  read. Only the count is kept, like Commander's, and the day shown is
  the newest event's with a list. The 16 players are a first guess, to be set by what the first
  counts give. The API needs a key, read from `TOPDECK_API_KEY`: a
  repository secret for the daily run.
- **The player's own lists are fixed:** they change only when the player
  changes them; meta lists are the ones that follow the meta. A list
  keeps only its cards' oracle ids, about 39 bytes a card, saved on the
  device. Cards go in on one form, by name, typed or pasted from a
  decklist, and by filters (issue #75): the filters narrow the names
  entered, or with none pick from every card. Every card picked is
  added, skipping those the list has already, so filtering again after
  a new set adds only its cards. No format is chosen when the form
  opens, so a pasted decklist comes in whole rather than losing the
  cards not legal in the format being played. Cards picked by filters
  alone are added in no particular order (the search file's, by name),
  named ones in the order entered: the card list sorts them for
  viewing (issue #76), and lessons take new cards in an order of their
  own. Cards are taken out where they are seen (issue #99): Remove cards,
  in the ⋯ of the list's own card list, makes a tap choose a card
  rather than enlarge it, and Remove in the bar takes out all those
  chosen. Not an × on every card: tiny with many cards to a row, and easy
  to hit while scrolling. Chosen cards get a ring and a tick, never
  dimmed, as Scryfall's pictures are shown as they are. The form only
  adds: once the cards are in, the list's cards show, with what was
  added said under the name. It stays open only for names that are no
  card, left in the box to be fixed. Beside what was added is Undo, for
  all that one visit to the form put in, until the list is changed,
  sorted or left: with no name and no filter, one stray tap on Add puts
  all 32,000 cards in. Turning Add off then was tried instead, but a
  player may want a list of every card, and Undo takes back a forgotten
  filter too. Lists made from
  filters were saved as their filters and worked out again each time
  they opened (issue #57) until 2026-12-05, when they gave way to this.
  Filters take cards from the cards legal in a format or every card
  (the cards played in a format were a third choice, dropped the same
  day), and pick them by colors, types and mana value. The search file
  has what they need, so the screen counts the matches as they change.
  A card shows when it has any chosen mana value. Colors and types
  have a field for each set a card may have, as type lines do: a card
  fits a field when it has every color or type chosen in it and none
  left out (blue-red; artifact creatures; noncreature artifacts), and
  "+ Or" adds another field it may fit instead. Until 2026-12-17 one
  field took any of its colors and types, as a player facing a
  blue-red deck needs blue cards, red cards and cards that are both;
  taking only cards with every chosen color left too few, 6 of
  Pauper's played cards against 238 (2026-12-01). That list is still
  there, as Blue "+ Or" Red, and one field now also says blue-red or
  artifact creature, which "any" couldn't. An instant or a sorcery
  chosen takes out the other types chosen but Kindred, and colorless
  the colors, as no card is both. A meta list's colors and types work
  the same way.

## Rules to follow

- **Show the fan-content notice** in the app, word for word, as the
  [Wizards of the Coast Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy)
  requires.
- **Free to use in full, with no required sign-up.** Every card, list and
  quiz stays free for everyone; both Wizards of the Coast and Scryfall
  require this. Income may come only from donations, ads, sponsors,
  affiliate links and supporter perks that hide no content (no ads, themes,
  a badge). Ads never cover a card.
  A paid app or subscription would need Wizards' written permission.
- **Follow [Scryfall's rules for card pictures](https://scryfall.com/docs/api):**
  - never cover, crop or clip off the artist name or the copyright;
  - never distort, skew or stretch a picture;
  - never blur, sharpen, desaturate or color-shift it;
  - never add watermarks, stamps or logos to it;
  - never show a card as if someone other than Wizards of the Coast made
    it, or as if it were from another game;
  - when the artwork is shown on its own, name the artist and the copyright
    next to it.

  Two exceptions, chosen on purpose, both on a meld card's back (see
  above): it is stretched 3%, back to the shape it is printed in, and
  the top half's shows without the artist and copyright, as printed.

  So buttons may sit over the artwork, and a question may hide the card's
  name under a layer painted from the title bar around it, never drawn
  into the picture itself. Turning a card printed sideways the right
  way up is fine too: the picture itself stays as it is, and Scryfall's
  own site has a button for it.
- **Stay within Scryfall's rate limit** of 2 requests per second, and wait 30
  seconds after being told to slow down. The backend does both.
- **Never use Daybreak's names or trademarks in the app's name, and never
  suggest Daybreak endorses it.** Daybreak runs Magic Online, and its
  [Terms of Service](https://www.daybreakgames.com/terms-of-service?locale=en_US)
  (section 14) let fan sites and apps earn money through ads, which fits
  the rule above; a subscription or access fee would need a separate
  fansite license. Not yet confirmed: that mtgo.com is one of the sites
  those terms list.
- **Use only Magic Online's decklists, TopDeck.gg's API for cEDH, and for
  Commander EDHREC's rank as Scryfall gives it,** not other paper events'
  or EDHREC's own site. EDHREC's [terms](https://edhrec.com/terms) allow
  its site only for "personal, noncommercial use"; Scryfall's terms for
  its data set no other condition on `edhrec_rank`. MTGmelee's
  [terms](https://melee.gg/Policy/Terms) need written permission to use
  its data (contact@melee.gg, issue #49).
- **TopDeck.gg's data comes only through its API, credited where it is
  shown.** Its [developer terms](https://topdeck.gg/developer-terms)
  (2026-10-27, read on 2026-12-14) allow displaying the public event data
  the API gives with "a visible credit and link to TopDeck.gg where users
  see the data" (6.1, 8.3), and ban scraping its site (7): the app's
  notice on Home and the README credit it with a link. The same section 7
  bans to "commercialize API Data" or give it to ad networks, without
  saying what "commercialize" covers. This project takes play rates
  counted from the decks, shown in a free app that may carry ads, as
  allowed: TopDeck hasn't said so in writing. If it says otherwise, cEDH
  comes out of the app.
