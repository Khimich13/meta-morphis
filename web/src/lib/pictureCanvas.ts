// Cutting and painting a card's picture on a canvas, for the lesson
// screen: the artwork cut out of a large picture (Artwork.tsx), and the
// paint over what a question hides on the full card (CoveredCard.tsx).
// No React in here. The web tests run without a canvas, so this has no
// tests; the colors of the paint are worked out in nameFill.ts, which
// does.

import { FILL_REACH, fillName, type RightSide } from './nameFill';

/**
 * A box cut out of a picture at the picture's own size, `box` being
 * [left, top, width, height] as shares of it. Null if the picture doesn't
 * load or its pixels can't be read.
 */
export function cutBox(url: string, box: readonly number[]): Promise<Blob | null> {
  return new Promise((resolve) => {
    const picture = new Image();
    // Lets its pixels be read, and the copy saved on the device be used
    picture.crossOrigin = 'anonymous';
    picture.onerror = () => resolve(null);
    picture.onload = () => {
      const [left, top, width, height] = box;
      const across = picture.naturalWidth;
      const down = picture.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * across);
      canvas.height = Math.round(height * down);
      const context = canvas.getContext('2d');
      if (!context) return resolve(null);
      context.drawImage(
        picture,
        Math.round(left * across),
        Math.round(top * down),
        canvas.width,
        canvas.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      try {
        canvas.toBlob(resolve);
      } catch {
        // The browser won't share the picture's pixels
        resolve(null);
      }
    };
    picture.src = url;
  });
}

/** The paint over a box of a picture, and where it goes */
export interface Paint {
  /** The paint, as a picture, as many pixels as it covers on the card's */
  painted: string;
  /**
   * The whole pixels it covers, as [left, top, width, height] shares of
   * the picture: the box rounded to them, so the paint lines up with the
   * picture's own pixels exactly
   */
  place: number[];
}

/** How many times the paint is tried at most (see paintCover) */
const PAINT_TRIES = 5;

/** How long to wait before trying the paint again, in milliseconds */
const PAINT_WAIT = 100;

/**
 * The paint that hides `box` (shares of the picture, as in cutBox) on a
 * loaded picture, from the bar around it (see fillName in nameFill.ts).
 * `sideways` is for a side printed sideways, whose name runs up the
 * picture: it is painted along its own line, as it reads. `rightSide`
 * is where the box's right side takes its colors from. Null if the
 * picture hasn't loaded or its pixels can't be read: the plain bar stays.
 *
 * Safari on iPhone (seen with iOS 18.3) can draw a picture that has just
 * loaded, but isn't decoded yet, as nothing at all: the paint, worked out
 * from those empty pixels, covered the name in black. So the paint waits
 * until the picture is decoded, and if it still fails, tries again a
 * little later, as a second showing of the same card did paint it.
 */
export async function paintCover(
  image: HTMLImageElement,
  box: readonly number[],
  sideways: boolean,
  rightSide: RightSide,
): Promise<Paint | null> {
  // A picture that can't be decoded is tried all the same
  await image.decode().catch(() => {});
  for (let tries = 1; ; tries++) {
    const paint = paintNow(image, box, sideways, rightSide);
    if (paint !== null || tries === PAINT_TRIES) return paint;
    await new Promise((resolve) => setTimeout(resolve, PAINT_WAIT));
  }
}

/** paintCover, tried once: null also if the picture drew as nothing */
function paintNow(
  image: HTMLImageElement,
  box: readonly number[],
  sideways: boolean,
  rightSide: RightSide,
): Paint | null {
  if (!image.naturalWidth) return null;
  const across = image.naturalWidth;
  const down = image.naturalHeight;
  const reach = Math.round(FILL_REACH * across);
  const [x, w] = [box[0], box[2]].map((share) => Math.round(share * across));
  const [y, h] = [box[1], box[3]].map((share) => Math.round(share * down));
  // Along the name and across it: a name printed sideways runs up the
  // picture, and is painted turned a quarter clockwise, as it reads
  const [along, crosswise] = sideways ? [h, w] : [w, h];
  try {
    // The area with a row more above and below it, and room to each side
    const around = document.createElement('canvas');
    around.width = along + 2 * reach;
    around.height = crosswise + 2;
    const context = around.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    if (sideways) {
      context.translate(around.width, 0);
      context.rotate(Math.PI / 2);
    }
    // The same area of the picture either way, turned or not
    const [fromX, fromY] = sideways ? [x - 1, y - reach] : [x - reach, y - 1];
    const [fromW, fromH] = sideways ? [around.height, around.width] : [around.width, around.height];
    context.drawImage(image, fromX, fromY, fromW, fromH, 0, 0, fromW, fromH);
    const pixels = context.getImageData(0, 0, around.width, around.height).data;
    if (drewNothing(pixels)) return null;
    const filled = new ImageData(
      fillName(pixels, around.width, reach, Math.random, rightSide),
      along,
      crosswise,
    );
    // The paint, kept as a picture: the large view lays it over its own
    // copy of the card too
    const target = document.createElement('canvas');
    target.width = w;
    target.height = h;
    const out = target.getContext('2d');
    if (!out) return null;
    if (sideways) {
      // Turned back: putImageData ignores turning, drawImage doesn't
      const flat = document.createElement('canvas');
      flat.width = along;
      flat.height = crosswise;
      flat.getContext('2d')?.putImageData(filled, 0, 0);
      out.translate(0, h);
      out.rotate(-Math.PI / 2);
      out.drawImage(flat, 0, 0);
    } else {
      out.putImageData(filled, 0, 0);
    }
    return {
      painted: target.toDataURL(),
      place: [x / across, y / down, w / across, h / down],
    };
  } catch {
    // The browser won't share the picture's pixels
    return null;
  }
}

/**
 * Whether every pixel read back (RGBA) is still fully clear: the picture
 * drew as nothing. A card's picture is solid around its name, so once
 * drawn, its pixels there aren't clear.
 */
function drewNothing(pixels: Uint8ClampedArray): boolean {
  for (let alpha = 3; alpha < pixels.length; alpha += 4) {
    if (pixels[alpha] !== 0) return false;
  }
  return true;
}
