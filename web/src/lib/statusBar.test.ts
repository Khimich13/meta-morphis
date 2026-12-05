import { expect, test } from 'vitest';

import { statusBarColor } from './statusBar';

// Each color is the one Chromium works out for the view's strip at the
// same numbers (color-mix in App.css)

test('the page keeps its own color with the view not dimmed', () => {
  expect(statusBarColor('#eef0f2', 0, 0)).toBe('#eef0f2');
});

test('the page darkens under 85% black with the view', () => {
  expect(statusBarColor('#eef0f2', 0.5, 0)).toBe('#898a8b');
  expect(statusBarColor('#eef0f2', 1, 0)).toBe('#242424');
  expect(statusBarColor('#1c1e22', 1, 0)).toBe('#040505');
});

test('a zoomed card darkens it further, to black at 2x', () => {
  expect(statusBarColor('#eef0f2', 1, 0.5)).toBe('#121212');
  expect(statusBarColor('#eef0f2', 1, 1)).toBe('#000000');
});
