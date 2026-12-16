// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { readingTime } from '../src/playback';

it('gives short controls a readable minimum and long text more time', () => {
  expect(readingTime('Save, button.', 1)).toBe(2000);
  expect(readingTime('one two three four five six seven eight nine', 1)).toBe(3700);
  expect(readingTime('…', 2)).toBe(1000);
  expect(readingTime('a'.repeat(160), 1)).toBeGreaterThan(4000);
});
it('scales the whole delay with the selected speed', () => {
  const text = 'Review your shipping address before you place the order.';
  const normal = readingTime(text, 1);
  expect(readingTime(text, 0.5)).toBeCloseTo(normal * 2, -1);
  expect(readingTime(text, 2)).toBeCloseTo(normal / 2, -1);
});
it('counts words without requiring spaces between them', () => {
  expect(readingTime('今日は東京で美しい花をたくさん見ました。', 1)).toBeGreaterThan(2000);
});
