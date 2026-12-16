import type { Finding } from './types';
import { outsideTabOrder } from './keyboard';

export interface Typography {
  bodySize: number;
  headings: Map<string, string>;
}

export function fontKey(style: CSSStyleDeclaration) {
  return `${style.fontFamily}|${style.fontSize}|${style.fontWeight}`;
}

// Compare the rendered text with the page's own type scale. A visual cue is
// evidence for a human to review, never proof of the author's intent.
export function headingStyle(size: number, weight: number, bodySize: number) {
  return size >= 18 && (size >= bodySize * 1.5 || (weight >= 600 && size >= bodySize * 1.18));
}

const semanticParent = 'h1,h2,h3,h4,h5,h6,button,a[href],summary,label,legend,option,nav,th,td,' +
  '[role~="heading"],[role~="button"],[role~="link"],[role~="tab"],[role~="menuitem"],[role~="navigation"]';
const inlineText = 'span,strong,b,i,em,small,u,br,mark,sup,sub';

// A bold phrase inside a sentence is not a standalone title.
function standalone(el: HTMLElement) {
  let piece: HTMLElement | null = el;
  while (piece && getComputedStyle(piece).display === 'inline') {
    const parent: HTMLElement | null = piece.parentElement;
    if (!parent) break;
    for (const sibling of parent.childNodes) {
      if (sibling === piece || sibling.nodeType === Node.COMMENT_NODE) continue;
      if (sibling instanceof Element && !getComputedStyle(sibling).display.startsWith('inline')) continue;
      if (sibling.textContent?.trim()) return false;
    }
    piece = parent;
  }
  return true;
}

function isCaption(el: HTMLElement) {
  if (el.matches('strong,b,span,small') && el.nextElementSibling?.matches('h1,h2,h3,h4,h5,h6,[role="heading"]')) return true;
  if (el.closest('cite,figcaption,[rel="author"],[itemprop="author"],[data-campaign-type]')) return true;
  if (/(?:^|[\s_-])(?:author|byline|eyebrow|kicker|badge|offer|logo|brand)(?:$|[\s_-])/i.test(el.className)) return true;
  return el.matches('strong,b,span') && !!el.closest('blockquote,[class*="testimonial" i]') &&
    !!el.previousElementSibling && !!el.nextElementSibling?.matches('p,small,span');
}

const slideSelector = '.swiper-slide,.slick-slide,.splide__slide,.carousel-item,.owl-item,[aria-roledescription="slide" i]';

// Identify a repeated control by its position *inside* a slide. Identical
// labels in another carousel or on two controls in one slide stay independent.
export function slideOccurrence(el: Element, finding: Finding) {
  const slide = el.closest(slideSelector);
  if (!slide?.parentElement) return;
  const path = [];
  for (let node = el; node !== slide; node = node.parentElement!) {
    path.push([...node.parentElement!.children].indexOf(node));
  }
  const target = el.closest('a[href],[data-target]') || el;
  const identity = slide.getAttribute('data-swiper-slide-index') ?? slide.textContent?.trim().replace(/\s+/g, ' ');
  if (!identity && !finding.preview && !target.hasAttribute('href')) return;
  const key = JSON.stringify([identity, path, el.localName, target.getAttribute('href'), target.getAttribute('data-target'),
    finding.title, finding.preview, finding.evidence]);
  const clone = slide.matches('.swiper-slide-duplicate,.slick-cloned,.splide__slide--clone,.cloned');
  const active = slide.matches('.swiper-slide-active,.slick-active,.is-active,.active');
  return { group: slide.parentElement, key, priority: active ? 2 : clone ? 0 : 1 };
}

type Review = Omit<Finding, 'id' | 'element'>;
const interactive = 'a[href],button,input,select,textarea,summary,label,option,[contenteditable],' +
  '[role~="button"],[role~="link"],[role~="tab"],[role~="menuitem"],[role~="checkbox"],[role~="switch"],[role~="radio"]';

function escaped(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function clickFinding(el: HTMLElement, style: CSSStyleDeclaration, rect: DOMRect, handler: boolean): Review | undefined {
  if (style.pointerEvents === 'none' || el.closest(interactive + ',[aria-disabled="true"]') ||
      el.querySelector(interactive + ',[onclick]')) return;
  // A pointer cursor is inherited by the label and icon inside a clickable card.
  if (!handler && el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer') return;
  const label = (el.innerText || el.getAttribute('aria-label') || el.title || '').trim().replace(/\s+/g, ' ');
  const filled = style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.backgroundImage !== 'none';
  const boxed = filled || parseFloat(style.borderTopWidth) > 0;
  if (!handler && !boxed && !label && !el.childElementCount && !el.matches('a')) return;
  const position = !label && el.parentElement && el.parentElement.childElementCount > 1 ?
    ` · ${[...el.parentElement.children].indexOf(el) + 1} of ${el.parentElement.childElementCount}` : '';
  const preview = label.slice(0, 110) || `No text · ${Math.round(rect.width)} × ${Math.round(rect.height)} px${position}`;
  const button = boxed && parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) >= 10;
  const link = !button && style.textDecorationLine.includes('underline');
  const keyboard = outsideTabOrder(el) ? 'It is outside the Tab order.' :
    el.tabIndex > 0 ? '' : 'It has a Tab stop. Check whether you can activate it with the keyboard.';
  const cue = handler ? 'A click handler' : 'A pointer cursor';
  return {
    kind: 'review', preview, title: button ? 'Looks like a button' : link ? 'Looks like a link' : 'Looks clickable',
    evidence: `${cue} suggests an action. ${el.matches('a:not([href])') ? 'This anchor has no href.' : 'No button or link role is exposed.'} ${keyboard}`.trim(),
    impact: 'People navigating by controls or links may miss this action.',
    fix: 'Use a labeled button for an action or a link with an href for navigation. Test Tab and Enter, plus Space for buttons.',
    example: link ? `<a href="/destination">${escaped(label || 'View details')}</a>` :
      `<button type="button">${escaped(label.slice(0, 80) || 'Show next item')}</button>`
  };
}

export function visualFinding(el: Element, role: string, type?: Typography): Review | undefined {
  if (!(el instanceof HTMLElement) || el.isContentEditable) return;
  const linked = role === 'link' && el.matches('a[href]');
  if (!linked && !['generic', 'paragraph', 'strong', 'emphasis', 'none', 'presentation', 'listitem'].includes(role)) return;
  const style = getComputedStyle(el);
  const size = parseFloat(style.fontSize);
  const weight = Number(style.fontWeight);
  const bodySize = type?.bodySize ?? 16;
  const match = size > bodySize ? type?.headings.get(fontKey(style)) : undefined;
  const handler = el.hasAttribute('onclick') || typeof el.onclick === 'function';
  const pointer = !linked && (style.cursor === 'pointer' || handler);
  const titleContext = linked && size >= 18 && size > bodySize && weight >= 600 &&
    /(?:^|[\s_-])(?:title|heading)(?:$|[\s_-])/i.test(`${el.className} ${el.parentElement?.className}`);
  if (!pointer && !match && !titleContext && !headingStyle(size, weight, bodySize)) return;
  if (style.visibility !== 'visible' || style.display === 'contents') return;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return;
  for (let parent: HTMLElement | null = el; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).opacity === '0') return;
  }
  if (pointer) return clickFinding(el, style, rect, handler);
  if (!el.matches('div,p,span,strong,b,em,a,h1,h2,h3,h4,h5,h6') || isCaption(el) ||
      el.childElementCount > 8 || rect.height > size * 4.5 || el.parentElement?.closest(semanticParent) ||
      [...el.children].some(child => !child.matches(inlineText)) ||
      el.querySelector('input,textarea,select,button,a[href],[role],[contenteditable]')) return;
  const preview = el.innerText.trim().replace(/\s+/g, ' ');
  if (!preview || preview.length > 110 || !/\p{L}/u.test(preview)) return;
  if (linked && (el.closest('footer,[role="contentinfo"]') ||
      (parseFloat(style.paddingInlineStart) > 0 && (style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
      style.backgroundImage !== 'none' || parseFloat(style.borderTopWidth) > 0)))) return;
  if ((!linked && el.childElementCount < 2 && ![...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) ||
      preview.split(' ').length > 14 || !standalone(el)) return;
  const text = linked ? `<a href="/destination">${escaped(preview)}</a>` : escaped(preview);
  return {
    kind: 'review', preview, title: 'Looks like a heading',
    evidence: linked ? `This link uses ${size}px text at weight ${weight}. It won’t appear in the heading list.` :
      match ? `Matches the page’s ${match} style (${size}px, weight ${weight}) but has no heading role.` :
      `This text is ${size}px at weight ${weight}. The page uses ${bodySize}px body text. The element has no heading role.`,
    impact: 'People who jump between headings may miss this section.',
    fix: linked ? 'If this link names a card or section, wrap it in a heading at the right level. Keep the same href.' :
      'If this starts a section, choose a heading from h1 to h6 that fits the page outline. Use CSS for styling.',
    example: `<${match || 'h2'}>${text}</${match || 'h2'}>`
  };
}
