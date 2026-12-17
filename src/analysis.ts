import { computeAccessibleName, computeAccessibleDescription, getRole, isInaccessible } from 'dom-accessibility-api';
import type { Filter, Finding, Item } from './types';
import { fontKey, visualFinding, type Typography } from './visual';
import { contrastFinding } from './contrast';
import { keyboardFinding } from './keyboard';

const controls = new Set(['textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'slider', 'spinbutton', 'switch']);
const supported = new Set(['heading', 'link', 'button', 'img', ...controls, 'option', 'tab', 'progressbar', 'meter']);
const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim() || '';
// The name library can read a referenced or embedded textbox's live value.
// Check its sources first, without reading, cloning or modifying the field.
function usesPrivateField(root: Element, description = false): boolean {
  if (description && !root.hasAttribute('aria-describedby')) return false;
  const seen = new Set<Element>();
  const tree = root.getRootNode() as Document | ShadowRoot;
  function references(el: Element, attr: string): boolean {
    const ids = el.getAttribute(attr);
    if (!ids) return false;
    // Also check literal space-separated IDs, as resolved by dom-accessibility-api.
    const tokens = /[^\S ]/.test(ids) ? [...ids.split(' '), ...ids.split(/\s+/)] : ids.split(' ');
    return tokens.some(id => {
      const target = tree.getElementById(id);
      return !!target && (privateField(target) || visit(target));
    });
  }
  function privateField(el: Element) {
    return el instanceof HTMLInputElement && (el.type === 'password' || /(?:current|new)-password/i.test(el.autocomplete));
  }
  function visit(el: Element): boolean {
    // A native wrapping label skips its own control. An ARIA reference back
    // through that same wrapper can instead include the control's value.
    if (privateField(el) && (el !== root || description || (seen.has(el) && el.hasAttribute('aria-labelledby')))) return true;
    if (seen.has(el)) return false;
    seen.add(el);
    if (references(el, 'aria-labelledby') || references(el, 'aria-owns')) return true;
    if ('labels' in el && Array.from((el as HTMLInputElement).labels || []).some(visit)) return true;
    for (const child of el.children) if (visit(child)) return true;
    return false;
  }
  return description ? references(root, 'aria-describedby') : visit(root);
}
function accessibleName(el: Element): string | null {
  if (!el.hasAttribute('aria-labelledby') && clean(el.getAttribute('aria-label'))) return computeAccessibleName(el);
  return usesPrivateField(el) ? null : computeAccessibleName(el);
}
export const owner = (node: Node): Element => node instanceof Element ? node : node.parentElement!;
export function exposed(el: Element): boolean {
  for (let details = el.parentElement?.closest('details:not([open])'); details; details = details.parentElement?.closest('details:not([open])')) {
    if (!details.querySelector(':scope > summary')?.contains(el)) return false;
  }
  return !el.closest('[inert], [data-tabvious-overlay], script, style, noscript, template, head') &&
    // Firefox content scripts reject the library's unbound defaultView.getComputedStyle.
    !isInaccessible(el, { getComputedStyle: node => getComputedStyle(node) });
}
export function roleOf(el: Element): string { return getRole(el) || (el.matches('input:not([type=hidden]),select,textarea') ? 'control' : 'generic'); }
export function isSemantic(el: Element): boolean { return supported.has(roleOf(el)) || roleOf(el) === 'control'; }
export function accepts(node: Node, includeNested = false): boolean {
  const el = owner(node);
  if (!el || !exposed(el)) return false;
  if (node instanceof Element) {
    if (!isSemantic(node)) return false;
    if (roleOf(node) === 'img' && node.getAttribute('alt') === '' && !accessibleName(node)) return false;
    // Native controls and atomic roles already announce their descendant text.
    return includeNested || !atomicAncestor(node.parentElement);
  }
  return node.nodeType === Node.TEXT_NODE && !!clean(node.textContent) && !el.matches('details:not([open])') && !atomicAncestor(el);
}
function atomicAncestor(el: Element | null): boolean {
  while (el) {
    if (isSemantic(el)) return true;
    el = el.parentElement;
  }
  return false;
}
export function matchesFilter(node: Node, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (!(node instanceof Element)) return false;
  const role = roleOf(node);
  return filter === 'headings' ? role === 'heading' : filter === 'links' ? role === 'link' : filter === 'buttons' ? role === 'button' : controls.has(role) || role === 'control';
}
export function describe(node: Node, id: number): Item {
  const el = owner(node);
  const text = node.nodeType === Node.TEXT_NODE;
  const role = text ? 'text' : roleOf(el);
  const computedName = text ? clean(node.textContent) : accessibleName(el);
  const name = computedName ?? 'Name withheld for privacy';
  const privateDescription = !text && usesPrivateField(el, true);
  const rawDescription = text || privateDescription ? '' : computeAccessibleDescription(el);
  const repeatedTitle = rawDescription === el.getAttribute('title') && clean(rawDescription) === clean(name);
  const description = repeatedTitle ? '' : rawDescription;
  const states: string[] = [];
  const reasons = [text ? 'The preview reads this text in document order.' : `Tabvious identifies the role as ${role} from the HTML and ARIA attributes.`];
  if (!text) {
    if (computedName === null || privateDescription) reasons.push('Tabvious hid a name or description that could include a password.');
    for (const attr of ['aria-labelledby', 'aria-label', 'alt', 'title']) {
      if (el.hasAttribute(attr)) reasons.push(`${attr}="${el.getAttribute(attr)}" can supply the accessible name.`);
    }
    if ('labels' in el && (el as HTMLInputElement).labels?.length) reasons.push('An HTML label points to this control and can supply its name.');
    if (!name && !['img', 'generic', 'text'].includes(role)) reasons.push('Tabvious found no accessible name.');
    if (el.matches(':required') || el.getAttribute('aria-required') === 'true') states.push('required');
    if (el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true') states.push('disabled');
    for (const [attr, yes, no] of [['checked', 'checked', 'not checked'], ['expanded', 'expanded', 'collapsed'], ['pressed', 'pressed', 'not pressed'], ['selected', 'selected', 'not selected']] as const) {
      let value = el.getAttribute(`aria-${attr}`);
      if (attr === 'expanded' && el.matches('details > summary:first-of-type')) value = String(el.parentElement!.hasAttribute('open'));
      if (attr === 'checked' && el.matches('input[type=checkbox],input[type=radio]')) value = (el as HTMLInputElement).indeterminate ? 'mixed' : String((el as HTMLInputElement).checked);
      if (attr === 'selected' && el.matches('option')) value = String((el as HTMLOptionElement).selected);
      if (value === 'mixed') states.push(`${attr} mixed`);
      else if (value === 'true') states.push(yes);
      else if (value === 'false') states.push(no);
      if (value !== null) reasons.push(`${attr}: ${value}.`);
    }
    const invalid = el.getAttribute('aria-invalid');
    if (invalid && invalid !== 'false') states.push(invalid === 'true' ? 'invalid' : `invalid (${invalid})`);
    if (states.includes('required')) reasons.push('required or aria-required marks this control as required.');
    if (states.includes('disabled')) reasons.push('The disabled or aria-disabled attribute marks this element as disabled.');
    if (invalid && invalid !== 'false') reasons.push(`aria-invalid="${invalid}" explicitly marks invalid input.`);
  }
  const rawLevel = role === 'heading' ? Number(el.getAttribute('aria-level') || (/^H[1-6]$/.test(el.tagName) ? el.tagName[1] : 2)) : undefined;
  const level = rawLevel && Number.isInteger(rawLevel) && rawLevel > 0 ? rawLevel : undefined;
  if (level) reasons.push(`Heading level ${level} comes from the heading tag or aria-level.`);
  if (description) reasons.push('The description can come from aria-describedby, aria-description or title.');
  const roleLabel = role === 'textbox' ? 'text field' : role === 'img' ? 'image' : role;
  const parts = text ? [name] : [name, roleLabel, level ? `level ${level}` : '', ...states, description].filter(Boolean);
  let announcement = parts.join(', ');
  if (announcement) {
    if (!name) announcement = announcement[0].toLocaleUpperCase() + announcement.slice(1);
    if (!/[.!?…]$/.test(announcement)) announcement += '.';
  }
  if (!text && !name && (role === 'button' || role === 'link' || controls.has(role) || role === 'control')) announcement += ' Accessible name missing.';
  return { id, name, role, states, description, level, lang: el.closest('[lang]')?.getAttribute('lang') || document.documentElement.lang || '', announcement, reasons };
}
export function pageTypography(body: HTMLElement): Typography {
  const bodySize = parseFloat(getComputedStyle(body).fontSize) || 16;
  const headings = new Map<string, string>();
  for (const el of body.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    if (roleOf(el) !== 'heading' || !exposed(el) || !el.getClientRects().length) continue;
    const style = getComputedStyle(el);
    if (parseFloat(style.fontSize) > bodySize) headings.set(fontKey(style), el.localName);
  }
  return { bodySize, headings };
}
export function findingsFor(el: Element, id: number, type?: Typography): Finding[] {
  if (!exposed(el)) return [];
  const role = roleOf(el);
  const element = `<${el.tagName.toLowerCase()}${el.id ? ` id="${el.id}"` : ''}>`;
  const findings: Finding[] = [];
  const control = ['button', 'link'].includes(role) || controls.has(role) || role === 'control';
  if (control && accessibleName(el) === '') {
    const label = role === 'textbox' ? 'text field' : role === 'searchbox' ? 'search field' : role;
    const fix = role === 'link' ? 'Add link text that describes the destination.' :
      role === 'button' ? 'Give the button a label that describes its action.' :
      'Connect a visible label to the control or give it an accessible name another way.';
    findings.push({
      id, element, kind: 'problem', title: `Unnamed ${label}`, fix,
      evidence: 'The computed accessible name is empty.',
      impact: role === 'link' ? 'Someone browsing a list of links may not know where this one leads.' :
        role === 'button' ? 'Someone who hears only “button” may not know what it does.' :
        'People using a screen reader may not know what information to enter or select.',
      example: role === 'link' ? '<a href="/plans">View plans</a>' : role === 'button' ?
        '<button type="button">Save</button>' : '<label for="email">Email</label>\n<input id="email" type="email">'
    });
  }
  if (el.tagName === 'IMG' && !el.hasAttribute('alt')) findings.push({
    id, element, kind: 'review', title: 'Missing alt attribute',
    evidence: 'This image has no alt attribute.',
    impact: 'A screen reader may read the file name or skip information in the image.',
    fix: 'Describe the image’s purpose with alt text. Use alt="" if it is decorative.',
    example: '<img src="chart.png" alt="Sales rose 12% in May">'
  });
  const visual = visualFinding(el, role, type);
  if (visual) findings.push({ id, element, ...visual });
  const keyboard = keyboardFinding(el, role, control);
  if (keyboard) findings.push({ id, element, ...keyboard });
  const contrast = contrastFinding(el);
  if (contrast) findings.push({ id, element, ...contrast });
  return findings;
}
