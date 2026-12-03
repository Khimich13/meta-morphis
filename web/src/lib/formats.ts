// Which formats the app can teach, and which it starts with.

import { loadDataFile } from './cards';

/** The format a player who used the app before formats existed was using */
export const FIRST_FORMAT = 'pauper';

/** The shape of data/formats.json - see FormatsFile in meta_morphis/export.py */
export interface FormatsFile {
  /** The formats that have card data */
  formats: string[];
}

export function loadFormats(): Promise<FormatsFile> {
  return loadDataFile('formats');
}

/**
 * The format to open the app with: the saved choice, or Pauper for a
 * player who has progress from before the choice existed. null means
 * the player should choose.
 */
export function startFormat(saved: string | null, hasProgress: boolean): string | null {
  if (saved !== null) return saved;
  return hasProgress ? FIRST_FORMAT : null;
}
