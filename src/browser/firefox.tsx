// Firefox: restricted pages, wording, the site-access guide and persistent site access.
import { useEffect, useState } from 'react';
import { Icon } from '../icon';
import './firefox.css';

export function restrictedPage(url?: string) {
  if (!url) return false; // Firefox withholds this until the extension has access.
  return !['https:', 'http:', 'file:'].includes(new URL(url).protocol);
}
// Firefox reports one error for missing access and for protected pages such as
// addons.mozilla.org or its PDF viewer. A known URL means access was granted.
export function restrictedPageError(error: unknown, url?: string) {
  return !!url && /Missing host permission/i.test(String(error));
}

export const loadHint = 'Load Tabvious as a temporary add-on in about:debugging to explore a page.';
export const connectError = 'Tabvious couldn’t connect. Click its toolbar button on this page and try again.';

// Firefox has no host access requests. SiteAccess below asks through permissions.request instead.
export const requestError = '';
export const requestHostAccess = (_tabId: number) => Promise.reject(new Error('Not supported in Firefox'));
export const removeHostAccessRequest = (_tabId: number) => Promise.resolve();

export function onAccessChange(listener: () => void, revoked = listener) {
  // A removal for another site must not end the session on this one.
  const removed = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const allowed = tab?.id != null && await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => true })
      .then(() => true, () => false);
    if (allowed) listener(); else revoked();
  };
  chrome.permissions.onAdded.addListener(listener);
  chrome.permissions.onRemoved.addListener(removed);
  return () => {
    chrome.permissions.onAdded.removeListener(listener);
    chrome.permissions.onRemoved.removeListener(removed);
  };
}

export function AccessGuide(_: { requested: boolean; request: () => void; cancel: () => void }) {
  return <div className="access-guide">
    <h2>Allow access to this page</h2>
    <p>Give Tabvious temporary access to this tab. The panel updates automatically.</p>
    <div className="chrome-guide" aria-hidden="true">
      <div className="toolbar-sketch">
        <span><Icon name="star" /></span>
        <b><Icon name="puzzle" /></b>
        <Icon name="more" />
      </div>
      <div className="menu-sketch">Extensions
        <div><img src="icons/tabvious-32.png" alt="" width="16" height="16" />Tabvious<Icon name="pointer" /></div>
      </div>
    </div>
    <ol>
      <li>At the <strong>top right</strong> of Firefox, click the puzzle piece to open <strong>Extensions</strong>.</li>
      <li>Click <strong>Tabvious</strong>. If it’s pinned to the toolbar, you can click its blue icon directly.</li>
    </ol>
    <p>Firefox doesn’t let extensions inspect some pages, such as addons.mozilla.org and its built-in pages.</p>
  </div>;
}

// Offers ongoing access to the current site. Firefox shows its own confirmation prompt.
export function SiteAccess() {
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    let current = true;
    const check = async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const { protocol, hostname } = new URL(tab?.url ?? 'about:blank');
      if (!/^https?:$/.test(protocol)) return;
      const pattern = `${protocol}//${hostname}/*`; // Match patterns have no port.
      const granted = await chrome.permissions.contains({ origins: [pattern] });
      if (current) setOrigin(granted ? '' : pattern);
    };
    const update = () => { void check().catch(() => {}); };
    update();
    const unwatch = onAccessChange(update);
    return () => { current = false; unwatch(); };
  }, []);
  if (!origin) return null;
  return <div className="actions">
    <p>For future visits, you can grant access to this site only.</p>
    <button onClick={() => {
      // Must run inside the click so Firefox accepts the request. A denial keeps temporary access.
      void chrome.permissions.request({ origins: [origin] }).catch(() => {});
    }}>Always allow on this site</button>
  </div>;
}
