// What a question about the artwork shows (see Shows in
// questionKinds.ts), and where the artwork lands on the full card after
// an answer. Its styles are with the lesson's, in Lesson.css.

import { type CSSProperties, useEffect, useState } from 'react';

import { type ArtSide, type CardPart, turnedAround } from '../lib/cards';
import { cutBox } from '../lib/pictureCanvas';

/**
 * The artwork of the part of the card asked about, with its artist and
 * copyright, turned around for a flip card's half printed upside down. A
 * figure ties the credit to the artwork, for screen readers
 * too.
 */
export default function Artwork({ part }: { part: CardPart }) {
  return (
    <figure className="artwork">
      <ArtworkImage
        side={part.artwork}
        turned={part.turned}
        transition={artTransition(part.artBox)}
      />
      {/* Scryfall asks for this whenever the artwork is shown by itself */}
      <figcaption className="credit">
        Illustrated by {part.artwork.artist} · © Wizards of the Coast
      </figcaption>
    </figure>
  );
}

/**
 * Where the artwork lands after an answer, on the full card: an invisible
 * box over the part's art box, or, for a card without a known place for
 * it, over the card's middle (see .art-target in Lesson.css). On a card
 * shown turned around, where its art box is then, and turned as the
 * artwork is, so it doesn't spin on the way.
 */
export function ArtTarget({ part }: { part: CardPart }) {
  const box = part.artBox ?? [0.3, 0.3, 0.4, 0.4];
  const [left, top, width, height] = part.turned ? turnedAround(box) : box;
  return (
    <div
      className={[
        'art-target',
        part.artTurn && `turned ${part.artTurn}`,
        part.turned && 'turned-around',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
      style={
        {
          viewTransitionName: artTransition(part.artBox),
          '--box-left': left,
          '--box-top': top,
          '--box-width': width,
          '--box-height': height,
        } as CSSProperties
      }
    />
  );
}

/**
 * The artwork itself: Scryfall's, or for a side whose artwork from
 * Scryfall catches text around it, its art box cut from the side's large
 * picture (see art_from in cards.ts, and cutBox in lib/pictureCanvas.ts).
 * Nothing shows until the cut is made; if the picture's pixels can't be
 * read, Scryfall's shows instead.
 */
function ArtworkImage({
  side,
  turned,
  transition,
}: {
  side: ArtSide;
  turned: boolean;
  transition: string;
}) {
  const from = side.art_from;
  const [src, setSrc] = useState<string | null>(from ? null : side.art);

  useEffect(() => {
    if (!from) return;
    let cancelled = false;
    let cut: string | null = null;
    void cutBox(from.picture, from.box).then((blob) => {
      // Gone from the screen meanwhile, or a new cut started
      if (cancelled) return;
      if (blob === null) {
        setSrc(side.art);
        return;
      }
      cut = URL.createObjectURL(blob);
      setSrc(cut);
    });
    return () => {
      cancelled = true;
      if (cut) URL.revokeObjectURL(cut);
    };
  }, [from, side.art]);

  if (src === null) return null;
  return (
    /* The alt text must not give the answer away */
    <img
      className={turned ? 'turned-around' : undefined}
      src={src}
      alt="Card artwork"
      crossOrigin="anonymous"
      style={{ viewTransitionName: transition }}
    />
  );
}

/**
 * The view transition the artwork takes part in after an answer (see
 * Lesson.css): flying into the card's art, at artBox (see CardPart in
 * cards.ts), or, for a card without a known place for it, shrinking
 * towards the card's middle and fading
 */
function artTransition(artBox: number[] | null): string {
  return artBox ? 'card-art' : 'card-art-soft';
}
