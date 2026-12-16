import { expect, it } from 'vitest';
import { headingStyle } from '../src/visual';

it.each([
  [16, 700, 16, false],
  [20, 700, 16, true],
  [20, 700, 20, false],
  [20, 400, 16, false],
  [24, 400, 16, true],
  [32, 400, 16, true],
  [14, 900, 10, false]
])('compares %ipx text at weight %i against the %ipx page base', (size, weight, base, expected) => {
  expect(headingStyle(size, weight, base)).toBe(expected);
});
