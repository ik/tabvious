// Chrome and Edge: restricted pages, wording and the site-access guide.
import { Icon } from '../icon';

export function restrictedPage(url?: string) {
  if (!url) return false; // Chrome can withhold this until the extension has access.
  const { protocol, hostname, pathname } = new URL(url);
  return !['https:', 'http:', 'file:'].includes(protocol) || hostname === 'chromewebstore.google.com' ||
    (hostname === 'chrome.google.com' && /^\/webstore(?:\/|$)/.test(pathname)) ||
    (hostname === 'microsoftedge.microsoft.com' && /^\/addons(?:\/|$)/.test(pathname));
}
export function restrictedPageError(error: unknown, _url?: string) {
  return /(?:chrome(?:-extension|-untrusted|-search)?|devtools|edge):\/\/|about:blank|extensions gallery cannot be scripted|Chrome Web Store/i.test(String(error));
}

export const loadHint = 'Load the dist folder as an unpacked Chrome extension to explore a page.';
export const connectError = 'Tabvious couldn’t connect. Check site access in Chrome and try again.';

export const requestError = 'Chrome could not request site access. Use the steps below for this tab. For local files, enable “Allow access to file URLs” in extension details.';
export const requestHostAccess = (tabId: number) => chrome.permissions.addHostAccessRequest({ tabId });
export const removeHostAccessRequest = (tabId: number) => chrome.permissions.removeHostAccessRequest({ tabId }).catch(() => {});

export function onAccessChange(listener: () => void, _revoked?: () => void) {
  chrome.permissions.onAdded.addListener(listener);
  return () => chrome.permissions.onAdded.removeListener(listener);
}

export function AccessGuide({ requested, request, cancel }: { requested: boolean; request: () => void; cancel: () => void }) {
  return <div className="access-guide">
    <h2>{requested ? 'Approve access in Chrome' : 'Allow access to this page'}</h2>
    <p>{requested ? 'Chrome will remember your choice for this site. You can revoke access in Chrome.' :
      'Give Tabvious temporary access to this tab. The panel updates automatically.'}</p>
    <div className="chrome-guide" aria-hidden="true">
      <div className="toolbar-sketch">
        <span><Icon name="star" /></span>
        <b><Icon name="puzzle" /></b>
        <Icon name="profile" /><Icon name="more" />
      </div>
      <div className="menu-sketch">Extensions
        <div><img src="icons/tabvious-32.png" alt="" width="16" height="16" />Tabvious
          {requested ? <strong>Allow</strong> : <Icon name="pointer" />}
        </div>
      </div>
    </div>
    <ol>
      <li>At the <strong>top right</strong> of Chrome, click the puzzle piece to open <strong>Extensions</strong>.</li>
      <li>{requested ? <>Click <strong>Allow</strong> next to <strong>Tabvious</strong>.</> :
        <>Click <strong>Tabvious</strong>. If it’s pinned, you can click its blue icon directly.</>}</li>
    </ol>
    {typeof chrome.permissions.addHostAccessRequest === 'function' && <div className="actions">
      <p>{requested ? <><strong>No Allow button?</strong> Cancel the request, then select Tabvious for this tab only.</> :
        <>For future visits, you can grant access to this site only.</>}</p>
      <button onClick={requested ? cancel : request}>{requested ? 'Cancel request' : 'Request site access'}</button>
    </div>}
  </div>;
}

// Chrome requests site access from the guide above.
export function SiteAccess() { return null; }
