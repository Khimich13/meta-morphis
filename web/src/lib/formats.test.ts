import { expect, test } from 'vitest';

import { formatLabel } from './cards';
import { legalityFormats } from './formats';

test('a format is named as players write it', () => {
  expect(formatLabel('pauper')).toBe('Pauper');
  expect(formatLabel('cedh')).toBe('cEDH');
});

test("cEDH isn't a legality: its cards are legal where Commander's are", () => {
  expect(legalityFormats(['modern', 'commander', 'cedh'])).toEqual(['modern', 'commander']);
});
