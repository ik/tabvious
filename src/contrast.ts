import type { Finding } from './types';

type Color = [number, number, number, number];
const white: Color = [255, 255, 255, 1];
const black: Color = [0, 0, 0, 1];

// Chromium serializes computed sRGB colors as rgb()/rgba(). Other color
// spaces need conversion before applying the sRGB luminance formula.
export function srgb(value: string): Color | undefined {
  const parts = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(value);
  if (parts) return [+parts[1], +parts[2], +parts[3], Number(parts[4] ?? 1)];
}

export function over(top: Color, bottom: Color): Color {
  const a = top[3], b = bottom[3] * (1 - a);
  if (!a) return bottom;
  const channel = (i: number) => (top[i] * a + bottom[i] * b) / (a + b);
  return [channel(0), channel(1), channel(2), a + b];
}

function luminance(color: Color) {
  const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(color[0] / 255) + 0.7152 * linear(color[1] / 255) + 0.0722 * linear(color[2] / 255);
}

export function ratio(a: Color, b: Color) {
  const one = luminance(a), two = luminance(b);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

export function minimumRatio(size: number, weight: number) {
  return size >= 24 || (weight >= 700 && size >= 14 * 96 / 72) ? 3 : 4.5;
}

function hex(rgb: Color) {
  return '#' + rgb.slice(0, 3).map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
}

function background(el: HTMLElement, rect: DOMRect) {
  let bg: Color = [0, 0, 0, 0];
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.opacity !== '1' || style.mixBlendMode !== 'normal' || style.filter !== 'none' ||
        style.clipPath !== 'none' || style.clip !== 'auto') return;
    if (node !== el && node !== document.body && node !== document.documentElement &&
        (style.overflowX !== 'visible' || style.overflowY !== 'visible')) {
      const box = node.getBoundingClientRect();
      if (style.overflowX !== 'visible' && (rect.right <= box.left || rect.left >= box.right)) return;
      if (style.overflowY !== 'visible' && (rect.bottom <= box.top || rect.top >= box.bottom)) return;
    }
    if (bg[3] === 1) continue;
    if (style.backgroundImage !== 'none') return;
    const layer = srgb(style.backgroundColor);
    if (!layer) return;
    bg = over(bg, layer);
    // Transparent floating layers may sit over siblings, media or scrolling content.
    if (bg[3] < 1 && (style.position === 'fixed' || style.position === 'sticky')) return;
  }
  if (bg[3] === 1) return bg;
  if (getComputedStyle(document.documentElement).colorScheme.includes('dark')) return;
  return over(bg, white);
}

export function contrastFinding(el: Element): Omit<Finding, 'element' | 'id'> | undefined {
  if (!(el instanceof HTMLElement) || el.isContentEditable || el.matches('input,textarea,select,option,script,style')) return;
  const text = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  if (!text || (/^[\s|/·•–—-]+$/.test(text) && el.childElementCount > 0) ||
      el.closest(':disabled,[aria-disabled="true"],[contenteditable],textarea,select')) return;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const style = getComputedStyle(el);
  if (style.visibility !== 'visible' || style.textShadow !== 'none' || parseFloat(style.fontSize) < 1) return;
  const fg = srgb(style.webkitTextFillColor || style.color);
  if (!fg?.[3]) return;
  const bg = background(el, rect);
  if (!bg) return;
  const ink = over(fg, bg);
  const measured = ratio(ink, bg);
  const minimum = minimumRatio(parseFloat(style.fontSize), Number(style.fontWeight));
  if (measured >= minimum) return;
  const suggested = ratio(black, bg) > ratio(white, bg) ? black : white;
  return {
    kind: 'problem', title: 'Low text contrast', preview: text.slice(0, 110),
    evidence: `${(Math.floor(measured * 100) / 100).toFixed(2)}:1 for ${hex(ink)} on ${hex(bg)}. WCAG AA calls for ${minimum}:1 at ${style.fontSize}, weight ${style.fontWeight}.`,
    impact: 'This text can be hard to read for people with low vision.',
    fix: 'Adjust the text or background color. Check the contrast on the page in every interactive state.',
    example: `color: ${hex(suggested)};\nbackground-color: ${hex(bg)};`, exampleLanguage: 'CSS'
  };
}
