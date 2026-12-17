// What a question about the full card shows (see Shows in
// questionKinds.ts). Its styles are with the lesson's, in Lesson.css.

import { useEffect, useRef, useState } from 'react';

import { type Card, isHorizontal, type Part, partOf } from '../lib/cards';
import { useLargeView } from '../lib/largeView';
import { paintCover } from '../lib/pictureCanvas';
import type { Cover } from '../lib/questionKinds';
import NameCovers, { type NameCover } from './NameCovers';
import { standsIn, TurningLargeView, useOpenOnTurn } from './OpenOnTurn';

/**
 * The question's full card with what it asks for hidden, as `hides`, its
 * kind's cover (see questionKinds.ts), says: the name, the mana cost, the
 * power and toughness, or the type line up to its set symbol. The first
 * box is painted over by the bar around it (see paintCover in
 * lib/pictureCanvas.ts); a name also printed in the text box gets a
 * plain bar there (see NameCovers). Everything else on the card stays in
 * sight. The paint is a layer over the picture, which stays as it is,
 * and never covers the artist or copyright. Until it is painted - or if
 * the picture's pixels can't be read - a plain bar covers the first box
 * too. `part` picks what is asked about: a transform card's back, with
 * its own name hidden, a card's spell, with the spell's name hidden
 * instead of its own, or a split card's half, with that half's name
 * hidden. A name printed sideways is painted along its own line, as it
 * reads.
 *
 * A card printed sideways opens in the large view when the phone turns
 * sideways, the right way up and its name still hidden, as the answer
 * card does (see OpenOnTurn.tsx).
 */
export default function CoveredCard({
  card,
  part,
  hides,
}: {
  card: Card;
  part: Part;
  hides: Cover;
}) {
  const { back, picture: src } = partOf(card, part);
  const sideways = isHorizontal(card, back);
  const boxes = hides.boxes(card, part);
  const picture = useRef<HTMLImageElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  // Where each cover sits, as shares of the card: the name's box, then,
  // once the title is painted, the whole pixels it was painted on, so the
  // paint lines up with the picture's own pixels exactly
  const [cover, setCover] = useState<NameCover>({ places: boxes, painted: null });
  const large = useLargeView();
  const turn = useOpenOnTurn(sideways, cardBox, large);

  async function paint() {
    if (!picture.current) return;
    const layer = await paintCover(picture.current, boxes[0], sideways, hides.rightSide);
    // Not painted: the plain bar stays
    if (layer === null) return;
    setCover({ places: [layer.place, ...boxes.slice(1)], painted: layer.painted });
  }

  // A picture already saved on the device may have loaded before onLoad
  // was listening. Each card gets its own CoveredCard (see its key in
  // Lesson.tsx), so this runs once per card.
  useEffect(() => {
    if (picture.current?.complete) void paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on purpose
  }, []);

  return (
    <div className="covered-card">
      <div
        ref={cardBox}
        className="covered-card-box"
        // The large view's copy stands in for it as it eases back
        style={{ visibility: standsIn(turn, large) ? 'hidden' : undefined }}
      >
        {/* The alt text must not give the answer away. crossOrigin lets
            the picture's pixels be read, and the saved copy be used. */}
        <img
          ref={picture}
          className="card-side"
          src={src}
          alt={hides.alt}
          crossOrigin="anonymous"
          onLoad={() => void paint()}
        />
        <NameCovers cover={cover} />
      </div>
      <TurningLargeView
        card={card}
        showingBack={back}
        onFlip={() => {}}
        large={large}
        turn={turn}
        cover={cover}
      />
    </div>
  );
}
