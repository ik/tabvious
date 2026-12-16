import { expect, it } from 'vitest';
import { minimumRatio, over, ratio, srgb } from '../src/contrast';

it('measures WCAG sRGB contrast including alpha layers', () => {
  const white = srgb('rgb(255, 255, 255)')!;
  const black = srgb('rgb(0, 0, 0)')!;
  expect(ratio(white, black)).toBe(21);
  expect(ratio(black, black)).toBe(1);
  expect(ratio(srgb('rgb(255, 185, 37)')!, white)).toBeCloseTo(1.71, 1);
  expect(ratio(white, srgb('rgb(0, 143, 117)')!)).toBeCloseTo(4.04, 1);
  const gray = over(srgb('rgba(0, 0, 0, 0.5)')!, white);
  expect(gray).toEqual([127.5, 127.5, 127.5, 1]);
  expect(ratio(gray, white)).toBeCloseTo(3.98, 2);
  expect(srgb('color(display-p3 1 0 0)')).toBeUndefined();
});
it('uses unrounded ratios and CSS pixels for large text', () => {
  expect(minimumRatio(23.99, 400)).toBe(4.5);
  expect(minimumRatio(24, 400)).toBe(3);
  expect(minimumRatio(18, 700)).toBe(4.5);
  expect(minimumRatio(19, 600)).toBe(4.5);
  expect(minimumRatio(19, 700)).toBe(3);
  const near = ratio(srgb('rgb(119, 119, 119)')!, srgb('rgb(255, 255, 255)')!);
  expect(near).toBeLessThan(4.5);
  expect(near.toFixed(1)).toBe('4.5');
});
