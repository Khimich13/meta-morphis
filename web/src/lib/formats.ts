// Which formats the app can teach.

import { loadDataFile } from './cards';

/** The shape of data/formats.json - see FormatsFile in meta_morphis/export.py */
export interface FormatsFile {
  /** The formats that have card data */
  formats: string[];
}

export function loadFormats(): Promise<FormatsFile> {
  return loadDataFile('formats');
}

/**
 * Formats with no legality of their own: cEDH is Commander played to
 * win, its cards legal where Commander's are, and the card data names no
 * cEDH legality, so a filter for it would find no card
 */
const NO_LEGALITY: ReadonlySet<string> = new Set(['cedh']);

/** The formats a card can be legal in, for the filters */
export function legalityFormats(formats: readonly string[]): string[] {
  return formats.filter((format) => !NO_LEGALITY.has(format));
}
