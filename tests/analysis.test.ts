// @vitest-environment jsdom
import { beforeEach, describe as suite, expect, it } from 'vitest';
import { accepts, describe, exposed, findingsFor } from '../src/analysis';
function element(html: string) { document.body.innerHTML = html; return document.body.firstElementChild!; }
beforeEach(() => { document.documentElement.lang = 'en'; document.body.innerHTML = ''; });
suite('approximate announcements', () => {
  it('keeps referenced passwords out of names, descriptions and speech without touching the field', () => {
    element('<button aria-describedby="pw">Check</button><input type="password" role="textbox" id="pw"><button aria-labelledby="pw"></button>');
    const field = document.querySelector('input')!;
    field.value = 'dummy-private-value';
    const read = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.get!;
    Object.defineProperty(field, 'value', {get: () => { throw new Error('Read a password'); }});
    for (const button of document.querySelectorAll('button')) {
      expect(JSON.stringify(describe(button, 1))).not.toContain('dummy-private-value');
      expect(findingsFor(button, 1)).toEqual([]);
    }
    expect(describe(document.querySelector('button')!, 1).name).toBe('Check');
    expect(read.call(field)).toBe('dummy-private-value');
  });
  it('handles indirect and hidden password references, without losing the field label', () => {
    element('<h2 aria-owns="entry">Account</h2><div id="entry"><input type="password" role="textbox" value="synthetic-secret"></div><label>Passphrase<input type="password" role="textbox" value="synthetic-secret"></label><input hidden id="hidden" type="password" role="textbox" value="synthetic-secret"><button aria-describedby="hidden">Test</button>');
    for (const el of document.querySelectorAll('h2, button')) expect(JSON.stringify(describe(el, 1))).not.toContain('synthetic-secret');
    expect(describe(document.querySelector('label input')!, 1).name).toBe('Passphrase');
  });
  it('protects a password referenced through its own wrapping label', () => {
    const label = element('<label id="wrap">Passphrase<input type="password" role="textbox" aria-labelledby="wrap" value="synthetic-secret"></label>');
    expect(JSON.stringify(describe(label.querySelector('input')!, 1))).not.toContain('synthetic-secret');
  });
  it('protects password fields when the page toggles password visibility', () => {
    const button = element('<button aria-describedby="pw">Check</button><input id="pw" type="text" autocomplete="current-password" value="synthetic-secret">');
    expect(describe(button, 1).announcement).toBe('Check, button.');
  });
  it('uses associated labels, required state, and descriptions', () => {
    element('<label for="email">Email</label><input id="email" required aria-describedby="help"><p id="help">Work address</p>');
    const result = describe(document.querySelector('input')!, 1);
    expect(result.name).toBe('Email'); expect(result.role).toBe('textbox'); expect(result.states).toContain('required'); expect(result.description).toBe('Work address');
  });
  it('announces nameless buttons explicitly', () => expect(describe(element('<button><span aria-hidden="true">+</span></button>'), 1).announcement).toBe('Button. Accessible name missing.'));
  it('uses hidden referenced labels and visually hidden labels', () => {
    element('<span hidden id="label">Hidden reference</span><button aria-labelledby="label"></button>');
    expect(describe(document.querySelector('button')!, 1).name).toBe('Hidden reference');
    element('<label style="position:absolute;clip:rect(0,0,0,0)" for="q">Search</label><input id="q">');
    expect(describe(document.querySelector('input')!, 2).name).toBe('Search');
  });
  it('respects aria naming precedence and native image alternatives', () => {
    expect(describe(element('<button aria-label="Save">Ignore me</button>'), 1).name).toBe('Save');
    expect(describe(element('<img alt="A tree">'), 1).name).toBe('A tree');
  });
  it('announces a title used as the name only once', () => {
    const item = describe(element('<button title="  Save  "></button>'), 1);
    expect(item.name).toBe('Save');
    expect(item.description).toBe('');
    expect(item.announcement).toBe('Save, button.');
  });
  it('preserves distinct titles and explicit descriptions', () => {
    expect(describe(element('<button title="Save draft">Save</button>'), 1).description).toBe('Save draft');
    expect(describe(element('<button title="Save" aria-describedby="help"></button><p id="help">Keep a copy</p>'), 1).description).toBe('Keep a copy');
    expect(describe(element('<button aria-description="Confirm">Confirm</button>'), 1).description).toBe('Confirm');
  });
  it('handles heading levels and explicit ARIA states', () => {
    const heading = describe(element('<div role="heading" aria-level="3">Plans</div>'), 1); expect(heading.level).toBe(3);
    const control = describe(element('<button aria-expanded="false" aria-pressed="mixed" aria-invalid="grammar" aria-disabled="true">Menu</button>'), 1);
    expect(control.states).toEqual(expect.arrayContaining(['collapsed', 'pressed mixed', 'invalid (grammar)', 'disabled']));
    expect(describe(element('<input type="checkbox" checked aria-label="Agree">'), 1).states).toContain('checked');
    expect(describe(element('<div role="tab" aria-selected="true">Overview</div>'), 1).states).toContain('selected');
  });
  it('preserves original casing and avoids duplicate terminal punctuation', () => {
    expect(describe(element('<button>save</button>'), 1).announcement).toBe('save, button.');
    const text = element('<p>Hello.</p>').firstChild!;
    expect(describe(text, 1).announcement).toBe('Hello.');
  });
  it('retains inherited language and page content', () => {
    const el = element('<p lang="en-GB"><button>Favourite</button></p>').firstElementChild!;
    expect(describe(el, 1).lang).toBe('en-GB'); expect(describe(el, 1).name).toBe('Favourite');
  });
  it('excludes hidden and inert content but retains visually hidden content', () => {
    expect(exposed(element('<button hidden>Hidden</button>'))).toBe(false);
    expect(exposed(element('<div aria-hidden="true"><button>Hidden</button></div>').firstElementChild!)).toBe(false);
    expect(exposed(element('<div inert><button>Hidden</button></div>').firstElementChild!)).toBe(false);
    expect(exposed(element('<button style="position:absolute;clip:rect(0,0,0,0)">Visible to AT</button>'))).toBe(true);
  });
  it('only exposes the first direct summary and its children inside closed details', () => {
    const details = element('<details>Text<summary><span>FAQ</span></summary><summary>Extra</summary><details open><summary>Nested</summary><button></button></details></details>');
    const [summary, extra, nested] = details.querySelectorAll('summary');
    const button = details.querySelector('button')!;
    expect(exposed(summary.firstElementChild!)).toBe(true);
    expect(describe(summary, 1).states).toContain('collapsed');
    expect(accepts(details.firstChild!)).toBe(false);
    expect(accepts(extra)).toBe(false);
    expect(accepts(nested)).toBe(false);
    expect(findingsFor(button, 2)).toEqual([]);
    details.setAttribute('open', '');
    expect(describe(summary, 1).states).toContain('expanded');
    expect(accepts(details.firstChild!)).toBe(true);
    expect(accepts(nested)).toBe(true);
    expect(findingsFor(button, 2)).toHaveLength(1);
  });
  it('avoids nested text duplicates while keeping surrounding text', () => {
    const el = element('<p>Hello <a href="#">world <span>today</span></a> again.</p>');
    expect(accepts(el.firstChild!)).toBe(true);
    expect(accepts(el.querySelector('a')!)).toBe(true);
    expect(accepts(el.querySelector('span')!.firstChild!)).toBe(false);
    expect(accepts(el.lastChild!)).toBe(true);
    expect(accepts(element('<img alt="">'))).toBe(false);
  });
});
suite('finding rules', () => {
  it.each(['<button></button>', '<a href="#"></a>', '<input>', '<select></select>', '<textarea></textarea>', '<div role="switch" tabindex="0"></div>'])('flags missing names: %s', html => expect(findingsFor(element(html), 1)[0]?.kind).toBe('problem'));
  it.each(['<button aria-label="Close"></button>', '<a href="#">Home</a>', '<input aria-label="Name">', '<button hidden></button>', '<input type="hidden">', '<img alt="">'])('does not flag: %s', html => expect(findingsFor(element(html), 1)).toEqual([]));
  it('requires human review of missing alt, even with an ARIA name', () => {
    expect(findingsFor(element('<img aria-label="Chart">'), 1)[0]?.kind).toBe('review');
  });
});
