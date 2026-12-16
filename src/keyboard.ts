import type { Finding } from './types';

const composite = '[role="tablist"],[role="toolbar"],[role="menu"],[role="menubar"],[role="listbox"],' +
  '[role="radiogroup"],[role="tree"],[role="grid"],[role="treegrid"],[aria-activedescendant]';

// Chromium can return tabIndex 0 on an anchor without href that Tab skips.
export function outsideTabOrder(el: HTMLElement) {
  return el.tabIndex < 0 || el.matches('a:not([href]):not([tabindex])');
}

export function keyboardFinding(el: Element, role: string, control: boolean): Omit<Finding, 'element' | 'id'> | undefined {
  if (!(el instanceof HTMLElement) || el.isContentEditable || el.closest(':disabled,[aria-disabled="true"]')) return;
  const positive = el.tabIndex > 0;
  if (!positive && (!control || !outsideTabOrder(el))) return;
  // Composite widgets often intentionally keep just one child in the Tab order.
  if (!positive && el.parentElement?.closest(composite)) return;
  if (!el.getClientRects().length || !el.checkVisibility({ checkOpacity: true })) return;
  const field = 'textarea,input,select,[contenteditable]';
  const preview = (el.getAttribute('aria-label') || (el.matches(field) || el.querySelector(field) ? '' : el.innerText) || '')
    .trim().replace(/\s+/g, ' ').slice(0, 110);
  const example = role === 'link' ? '<a href="/destination">View details</a>' :
    role === 'button' ? '<button type="button">Continue</button>' :
    role === 'slider' ? '<input type="range" aria-label="Volume">' :
    ['switch', 'radio', 'checkbox'].includes(role) ? `<input type="${role === 'radio' ? 'radio' : 'checkbox'}" aria-label="Subscribe">` :
    ['combobox', 'listbox'].includes(role) ? '<select aria-label="Plan"><option>Basic</option></select>' :
    role === 'spinbutton' ? '<input type="number" aria-label="Quantity">' : '<input type="text" aria-label="Name">';
  if (positive) return {
    kind: 'review', title: 'Positive tabindex', preview,
    evidence: `tabindex="${el.tabIndex}" places this element ahead of controls in the normal Tab order.`,
    impact: 'Keyboard focus may jump between unrelated parts of the page.',
    fix: 'Keep the DOM in a logical order. Remove positive tabindex values and use native controls.',
    example: control ? example : '<div tabindex="0">…</div>'
  };
  const reason = el.hasAttribute('tabindex') ? `tabindex="${el.tabIndex}"` : 'no native Tab stop';
  return {
    kind: 'review', title: 'Outside Tab order', preview,
    evidence: `This ${role} has ${reason}. Check whether another key can move focus here.`,
    impact: 'People using only a keyboard may be unable to reach or operate this control.',
    fix: 'Use a native control. Remove negative tabindex unless the widget manages focus. Test Tab and Shift+Tab, then try activating the control.',
    example
  };
}
