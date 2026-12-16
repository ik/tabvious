import { accepts, describe, exposed, findingsFor, matchesFilter, owner, pageTypography } from './analysis';
import { slideOccurrence } from './visual';
import type { Command, Filter, Mode, Snapshot } from './types';

const scope = globalThis as typeof globalThis & { __tabviousDispose?: () => void };
scope.__tabviousDispose?.();
let cleanup: (() => void) | undefined;
const onConnect = (port: chrome.runtime.Port) => {
  if (port.name !== 'tabvious') return;
  cleanup?.();
  if (!(document.body instanceof HTMLBodyElement)) {
    port.postMessage({ type: 'unsupported' });
    return;
  }
  let body: HTMLElement | null = null;
  let mode: Mode = 'reading';
  let filter: Filter = 'all';
  let current: Node | null = null;
  let located: Element | null = null;
  let locatedId = 0;
  let nextId = 1;
  let active = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inputTimer: ReturnType<typeof setTimeout> | undefined;
  let inputFrame = 0;
  let snapshot: Snapshot | undefined;
  const nodes = new Set<Node>();
  const ids = new WeakMap<Node, number>();
  const findingIds = new WeakMap<Element, Map<string, number>>();
  const related = new Map<Element, number>();
  const findingTargets = new Map<number, Element>();
  let findings: Snapshot['findings'] = [];
  let needsScan = true;
  let scanNumber = 0;
  const id = (node: Node) => {
    let value = ids.get(node);
    if (!value) { value = nextId++; ids.set(node, value); }
    return value;
  };
  const overlay = document.createElement('div');
  overlay.dataset.tabviousOverlay = '';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.setAttribute('inert', '');
  overlay.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important;';
  const shadow = overlay.attachShadow({ mode: 'closed' });
  shadow.innerHTML = '<style>:host{pointer-events:none!important}div{position:fixed;box-sizing:border-box;border:2px solid #1559d6;background:rgba(21,89,214,.08);outline:2px solid white;pointer-events:none}</style>';
  const boxes: HTMLDivElement[] = [];
  function paint(scroll = false) {
    const target = located ?? current;
    let rects: DOMRect[] = [];
    if (target?.isConnected) {
      // Use individual line fragments so wrapped links don't cover unrelated text.
      if (scroll) owner(target).scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const source = target instanceof Element ? target : document.createRange();
      if (source instanceof Range) source.selectNodeContents(target);
      rects = [...source.getClientRects()].filter(r => r.width > 0 && r.height > 0 &&
        r.bottom >= 0 && r.top <= innerHeight && r.right >= 0 && r.left <= innerWidth);
    }
    while (boxes.length > rects.length) boxes.pop()!.remove();
    rects.forEach((rect, index) => {
      const box = boxes[index] ??= shadow.appendChild(document.createElement('div'));
      Object.assign(box.style, { top: `${rect.top - 3}px`, left: `${rect.left - 3}px`,
        width: `${Math.max(rect.width + 6, 8)}px`, height: `${Math.max(rect.height + 6, 8)}px` });
    });
  }
  const ordered = () => [...nodes].filter(n => n.isConnected && accepts(n, filter !== 'all') && matchesFilter(n, filter)).sort((a, b) => a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  function scan() {
    const type = body ? pageTypography(body) : undefined;
    findings = [];
    findingTargets.clear();
    related.clear();
    const slides = new Map<Element, Map<string, { index: number; priority: number }>>();
    for (const node of nodes) {
      if (!(node instanceof Element)) continue;
      for (const finding of findingsFor(node, id(node), type)) {
        // One element can have independent contrast, role and keyboard findings.
        const byRule = findingIds.get(node) ?? new Map<string, number>();
        finding.id = byRule.get(finding.title) ?? (byRule.size ? nextId++ : finding.id);
        byRule.set(finding.title, finding.id);
        findingIds.set(node, byRule);
        const slide = slideOccurrence(node, finding);
        let index = findings.length;
        if (slide) {
          const group = slides.get(slide.group) ?? new Map<string, { index: number; priority: number }>();
          slides.set(slide.group, group);
          const previous = group.get(slide.key);
          index = previous?.index ?? index;
          if (previous && previous.priority >= slide.priority) {
            if (!related.has(node)) related.set(node, index);
            continue;
          }
          if (previous) findingTargets.delete(findings[index].id);
          group.set(slide.key, { index, priority: slide.priority });
        }
        if (!related.has(node)) related.set(node, index);
        findings[index] = finding;
        findingTargets.set(finding.id, node);
      }
    }
    needsScan = false;
    scanNumber++;
  }
  function currentFinding() {
    for (let el: Element | null = current && owner(current); el; el = el.parentElement) {
      const index = related.get(el);
      if (index !== undefined) return findings[index].id;
    }
  }
  function locatedItem() {
    if (!located?.isConnected) return null;
    const item = describe(located, locatedId);
    const text = findings.find(f => f.id === item.id)?.preview;
    if (text) item.announcement = text;
    return item;
  }
  function send(scroll = false, direction = 0) {
    if (!active) return;
    clearTimeout(timer); timer = undefined;
    clearTimeout(inputTimer);
    cancelAnimationFrame(inputFrame); inputFrame = 0;
    for (const n of nodes) if (!n.isConnected) nodes.delete(n);
    const list = ordered();
    if (direction) {
      const index = current ? list.indexOf(current) : -1;
      current = list[Math.max(0, Math.min(list.length - 1, index + direction))] || null;
    }
    if (current && (!current.isConnected || !exposed(owner(current)))) current = null;
    if (mode === 'reading' && (!current || !list.includes(current))) current = list[0] || null;
    if (needsScan) scan();
    const warnings = ['The preview follows HTML order, which can differ from the visual order set by CSS. It skips shadow DOM and canvas content and doesn’t simulate complex widgets or live regions.'];
    if ([...nodes].some(n => n instanceof Element && n.matches('iframe,frame') && exposed(n))) warnings.push('Tabvious skips all frames, even those from this site. Open a frame in its own tab to inspect it.');
    if ([...nodes].some(n => n instanceof Element && n.shadowRoot)) warnings.push('This page has open shadow roots. Tabvious skips their contents and can’t detect closed shadow roots.');
    if (located && !findingTargets.has(locatedId)) located = null;
    snapshot = {
      type: 'snapshot', current: current ? describe(current, id(current)) : null,
      located: locatedItem(), currentFindingId: currentFinding(),
      total: list.length, index: current ? list.indexOf(current) : -1, findings, scan: scanNumber, warnings, mode
    };
    try { port.postMessage(snapshot); } catch { stop(); }
    paint(scroll);
  }
  function collect(root: Node) {
    if (root === overlay || overlay.contains(root)) return;
    nodes.add(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => n instanceof Element && n.matches('script,style,noscript,template,[data-tabvious-overlay]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (walker.nextNode()) nodes.add(walker.currentNode);
  }
  function observeBody() {
    observer.disconnect();
    nodes.clear(); findingTargets.clear(); current = null; located = null;
    needsScan = true;
    body = document.body;
    if (!overlay.isConnected) document.documentElement.append(overlay);
    // Keep watching the parent even if replacement spans two separate DOM updates.
    observer.observe(document.documentElement, { childList: true });
    if (!body) return;
    collect(body);
    observer.observe(body, { subtree: true, childList: true, attributes: true, characterData: true });
    if (mode === 'focus' && document.activeElement !== body) current = document.activeElement;
  }
  function scheduleScan() {
    needsScan = true;
    if (!timer) timer = setTimeout(() => { timer = undefined; send(); }, 120);
  }
  const observer = new MutationObserver(records => {
    if (document.body !== body) observeBody();
    else for (const record of records) {
      if (record.target === document.documentElement) continue;
      for (const n of record.addedNodes) collect(n);
    }
    scheduleScan();
  });
  function focus(event: FocusEvent) { if (mode === 'focus') { located = null; current = event.target instanceof Element && event.target !== document.body ? event.target : null; send(); } }
  function input() {
    needsScan = true;
    // Update the visible announcement at most once per frame. Recheck labels,
    // CSS state and findings together after the last input/change in a burst.
    if (!inputFrame) inputFrame = requestAnimationFrame(() => {
      inputFrame = 0;
      if (!snapshot || !active || timer) return;
      const item = current?.isConnected ? describe(current, id(current)) : null;
      const preview = locatedItem();
      if (item?.announcement === snapshot.current?.announcement && preview?.announcement === snapshot.located?.announcement) return;
      snapshot.current = item;
      snapshot.located = preview;
      try { port.postMessage(snapshot); } catch { stop(); }
    });
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => send(), 250);
  }
  function reposition() { paint(); }
  function stop() {
    active = false;
    observer.disconnect(); clearTimeout(timer); timer = undefined; overlay.remove();
    clearTimeout(inputTimer); cancelAnimationFrame(inputFrame); inputFrame = 0; snapshot = undefined;
    document.removeEventListener('focusin', focus, true);
    document.removeEventListener('input', input, true);
    document.removeEventListener('change', input, true);
    window.removeEventListener('scroll', reposition, true);
    window.removeEventListener('resize', scheduleScan);
    window.removeEventListener('pagehide', departed);
    nodes.clear(); findingTargets.clear(); related.clear(); findings = []; current = null; located = null; body = null;
  }
  function departed() { stop(); port.disconnect(); }
  function receive(message: Command) {
    if (message.type === 'stop') { stop(); return; }
    if (message.type === 'start') {
      stop(); active = true; mode = message.mode; filter = message.filter;
      if (!(document.body instanceof HTMLBodyElement)) {
        stop(); port.postMessage({ type: 'unsupported' }); return;
      }
      observeBody();
      document.addEventListener('focusin', focus, true);
      document.addEventListener('input', input, true);
      document.addEventListener('change', input, true);
      window.addEventListener('scroll', reposition, true);
      window.addEventListener('resize', scheduleScan);
      window.addEventListener('pagehide', departed);
    } else if (!active) return;
    else if (message.type === 'recheck') { needsScan = true; return send(); }
    else if (message.type === 'mode') { mode = message.mode; current = mode === 'focus' && document.activeElement !== document.body ? document.activeElement : null; }
    else if (message.type === 'filter') { filter = message.filter; current = null; }
    else if (message.type === 'move' && mode === 'reading') {
      located = null;
      return send(true, message.direction);
    } else if (message.type === 'locate') {
      const target = findingTargets.get(message.id);
      if (!target?.isConnected) return;
      located = target;
      locatedId = message.id;
      return send(true);
    } else if (message.type === 'resume') {
      if (!located) return;
      located = null;
      return send(true);
    }
    located = null;
    send(message.type === 'start' || message.type === 'filter');
  }
  port.onMessage.addListener(receive);
  const dispose = () => { stop(); port.onMessage.removeListener(receive); };
  cleanup = dispose;
  port.onDisconnect.addListener(dispose);
};
chrome.runtime.onConnect.addListener(onConnect);
scope.__tabviousDispose = () => { cleanup?.(); chrome.runtime.onConnect.removeListener(onConnect); };
