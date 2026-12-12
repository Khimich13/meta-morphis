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
