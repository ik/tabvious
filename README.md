# <img src="assets/tabvious.svg" width="32" height="32" alt=""> Tabvious

Tabvious is a browser extension for Chrome, Edge and Firefox that previews what a screen reader might announce as you move through a page. The side panel shows the highlighted element’s name, role and state. It also flags issues such as unnamed buttons and low-contrast text.

![Tabvious highlights a heart button next to Add to bag. The preview reports a missing accessible name.](docs/preview.png)

The extension runs locally. It uses the active tab when you grant access, keeps inspection results in memory and leaves speech off by default. See [permissions and privacy](#permissions-and-privacy) for details.

Use the preview to learn how markup affects an announcement or to check a page before testing. Tabvious doesn’t implement a full virtual cursor, reproduce NVDA, JAWS or VoiceOver exactly, or certify accessibility compliance. Test with real screen readers and people who use assistive technology.

## Browser support

| Browser | Status | Engine | Minimum version |
| --- | --- | --- | --- |
| Google Chrome | [Available in the Chrome Web Store](https://chromewebstore.google.com/detail/tabvious-%E2%80%93-screen-reader/kklgnjnabgednlomglecnncodoljobno) | Chromium | 116 |
| Microsoft Edge | [Available in Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/hgpkeofmobbijbokfdamneohemdbalom) | Chromium | 116 |
| Mozilla Firefox (desktop) | [Available in Firefox Add-ons](https://addons.mozilla.org/firefox/addon/tabvious-screen-reader-preview/) | Gecko | 140 |

One codebase produces two builds. Chrome and Edge share the Chromium build and use the side panel. Firefox has its own build and uses the native sidebar. Firefox for Android isn’t supported because it has no sidebar. See the [Firefox notes](docs/firefox.md) for differences.

## Build and install

You’ll need Node.js 20.19+ or 22.12+ and npm. Use Chrome or Edge 116+ or Firefox 140+.

```sh
git clone https://github.com/ik/tabvious.git
cd tabvious
npm ci
npm test
npm run build          # Chrome and Edge, in dist/
npm run build:firefox  # Firefox, in dist-firefox/
npm run build:all      # both
```

Each build cleans and writes only its own folder.

### Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select this project's `dist` folder.
3. Pin **Tabvious – Screen Reader Preview** using Chrome's Extensions menu.
4. Open a webpage and click the toolbar icon to grant temporary access to that tab.
5. When the panel says **Connected**, choose **Start exploring**.

If the panel says **Allow access to this page**, click the puzzle piece at the top right of Chrome to open **Extensions**, then select **Tabvious**. You can also click the pinned blue icon. The controls to the left of the address apply to the website.

For access on future visits, choose **Request site access** if available, then **Allow** beside Tabvious in the Extensions menu. Chrome remembers this permission for the site until you revoke it. If **Allow** doesn’t appear, choose **Cancel request** and use the toolbar icon for temporary access. The guide closes once Chrome grants access.

After each build, click Reload for Tabvious in `chrome://extensions`, close the old panel and click the toolbar icon again on the page. You don’t need a backend or an account.

### Edge

1. Open `edge://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the same `dist` folder.
3. Use the toolbar icon as in Chrome. The panel’s access guide uses Chrome’s wording in Edge.

### Firefox

1. Run `npm run build:firefox`.
2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on…**.
3. Select `dist-firefox/manifest.json`.
4. Open a webpage, click the puzzle piece and then **Tabvious**. The sidebar opens with temporary access to that tab.

This build is unsigned. Firefox removes a temporary add-on when it closes, and release versions of Firefox install only add-ons signed by Mozilla. For a signed version, install Tabvious from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/tabvious-screen-reader-preview/).

Firefox ends temporary access when the tab loads a new page. Click the toolbar button again, or choose **Always allow on this site** in the sidebar to keep access for that site.

The build checks that the manifest, package and lockfile all use `1.0.0` for the first release. The panel displays `v1.0`.

### Extension icons

The toolbar and panel use PNGs in `public/icons`. After editing [the SVG source](assets/tabvious.svg), run `npm run icons` with Playwright Chromium installed, then rebuild the extension. Normal builds use the existing PNGs.

## Demo

```sh
npm run demo
```

Open `http://127.0.0.1:5173/demo.html`, start an inspection and choose **Buttons**. Compare “Start a project” with the + button. The preview identifies both as buttons, but only the first has an accessible name.

Expect three missing names and two items to review. The button, link and text field under “Intentional issues” have no names. One image lacks an alt attribute. “Shipping options” uses a div styled like an h2. In **Findings**, select **Review** and open **Impact & fix** for the title.

The page also includes visible and hidden labels, controls in different states, a decorative image with empty alt text, dynamic content and an unsupported frame.

For `file://` pages, enable **Allow access to file URLs** in the extension details first. Serving the demo over HTTP avoids that additional setting.

## Explore a page

### Reading navigation

Start at the first supported element. **Previous** and **Next** follow the order of the light DOM. The highlight scrolls into view without moving focus. Filter by headings, links, buttons or form controls. When a filter has no matches, **Show all content** clears it and returns keyboard focus to the filter.

Tabvious reads the text inside a heading or button once. A filter can reveal a nested element, such as a link inside a heading. A closed native disclosure exposes only its first summary. Open it to include the contents in reading navigation and findings.

For announcements longer than four lines, choose **Show full text** or **Show less**. Speech and auto-play always use the full announcement.

### Auto-play and speed

When at least two items match, **Auto-play** starts at the current item and follows the filter. Choose **Pause** or press Escape in the panel. **Resume** restarts the current item. At the last item, **Replay** starts the selection again. Manual navigation, a filter or mode change, switching to Findings and ending the session all stop auto-play.

The speed slider runs from 0.5× to 2× in 0.1× steps. It starts at 1× and keeps your setting while the panel stays open. At 1×, silent playback allows roughly 180 words per minute and at least two seconds per item. The estimate changes as you move the slider.

With **Read aloud** on, the same setting controls the local voice. Auto-play waits for speech to finish and pauses briefly before moving on. If speech fails or there’s no matching voice, it uses the silent timing.

### Keyboard focus

Click the webpage and use Tab and Shift+Tab. The browser controls the tab order. Tabvious observes `focusin` events and keeps the last focused page element visible when you return to the panel. This mode hides the reading filters and Previous/Next buttons.

### Element details and speech

Read **Element details** for the computed name, role, explicit state, description and heading level. Expand **Why this announcement?** to see the relevant attributes. Tabvious uses English for roles and states and leaves the page text unchanged.

Speech is off by default. Turn on **Read aloud** to choose a voice and speed. To keep content on your device, Tabvious offers only voices that report `localService: true`. Automatic selection tries the element’s inherited language, then its base language. If neither matches, the panel explains why and keeps the text visible. Choosing a voice manually overrides language matching.

Moving between elements, changing modes, stopping, disconnecting or closing the panel cancels speech.

### Findings

**Issues** lists missing accessible names and low text contrast. **Review** covers missing image alt attributes, possible headings, clickable elements without a control role and potential keyboard barriers. One element can have several findings.

Choose **View analysis** while reading to open a matching finding. **Locate on page** scrolls to the element without moving focus. Open **Impact & fix** to see how the issue affects people, a suggested change and an HTML or CSS example. Returning to **Explore** restores the original highlight.

### End an inspection

**Stop** clears the highlight and session data, removes page observers and event handlers, and cancels speech. Switching tabs in the same window or navigating away also ends the session. Activate Tabvious on the current page to start a new inspection.

## Permissions and privacy

The manifest requests three permissions at installation.

| Permission | Purpose |
| --- | --- |
| `sidePanel` | Show the panel beside the page. |
| `activeTab` | Grant temporary access when you click the toolbar icon. |
| `scripting` | Run the bundled analyzer in the active tab’s top frame. |

Chrome grants no host access at installation. The background worker opens the panel when you click the toolbar icon. Opening it from Chrome’s side panel menu doesn’t grant `activeTab`, so the panel checks access before enabling exploration.

For ongoing access, `optional_host_permissions` declares HTTP/HTTPS patterns. Tabvious uses Chrome’s `permissions.addHostAccessRequest` API to request access only to the current site. Revoke it in Chrome’s extension site access settings.

The Firefox build requests `activeTab` and `scripting` and declares a sidebar in place of `sidePanel`. Firefox also grants no host access at installation. **Always allow on this site** calls `permissions.request` for the current site only, and Firefox asks you to confirm. Revoke it under **Permissions** in `about:addons`. The Firefox manifest declares that the extension collects no data.

The extension uses Chrome’s `tabs` methods to find the active tab and connect to it without requesting the `tabs` permission. It uses no debugger access, storage, analytics, accounts, AI services or external requests. The content script shares page snapshots only with the panel and never saves them. The extension’s CSP blocks network connections from its pages. The demo opens the W3C link only when you click it.

When a name or description can pull in a password field through a label, an ARIA reference, or embedded content, the analyzer withholds the affected result before computing it. This may also suppress safe text in the same name or description. Withheld names are excluded from missing-name findings. The extension cannot identify arbitrary secrets a site renders as ordinary page text.

## Source code

| File | What it does |
| --- | --- |
| [Chromium manifest](public/manifest.json) | Declares the Chrome and Edge permissions, service worker and side panel. |
| [Firefox manifest keys](manifests/firefox.json) | Replace the Chromium-only keys with the sidebar, background script and Firefox settings. |
| [Toolbar action](src/background.ts) and its [Firefox version](src/background.firefox.ts) | Open the side panel or sidebar. |
| Browser adapters for [Chromium](src/browser/chromium.tsx) and [Firefox](src/browser/firefox.tsx) | Hold restricted-page detection, access guides and browser wording. |
| [Panel](src/panel.tsx) and [styles](src/panel.css) | Handle access, navigation and findings. |
| [Content script](src/content.ts) | Follows page changes and keyboard focus, and draws the highlight. |
| [Analysis](src/analysis.ts) | Computes names, roles, descriptions and announcements. |
| [Visual checks](src/visual.ts), [contrast](src/contrast.ts) and [keyboard checks](src/keyboard.ts) | Identify issues and suggest elements for manual review. |
| [Playback](src/playback.ts) | Controls local speech and auto-play timing. |
| [Tests](tests), [Chromium checks](scripts/browser-test.mjs) and [Firefox checks](scripts/firefox-test.mjs) | Exercise the analyzer and the extension in each browser. |

Everything else is shared by both builds.

## How analysis works

Chrome does not expose its full accessibility tree through ordinary content-script APIs. Using the debugger protocol would require broad debugger permission, which this extension deliberately avoids. Bundled [`dom-accessibility-api`](https://github.com/eps1lon/dom-accessibility-api) computes accessible names, descriptions, native/ARIA roles, and accessibility tree exclusion. Tabvious formats the supported states and visits elements in document order.

A TreeWalker collects light DOM nodes once. A debounced MutationObserver adds changed subtrees. Each snapshot drops removed nodes and checks the remaining candidates again. This catches changes to referenced labels and ancestor visibility without walking the entire document each time. If the page replaces its body, the observer attaches to the new body.

Native input and change events refresh the current announcement at most once per animation frame. The broader checks run together after 250 ms without further input. DOM mutations can trigger an earlier refresh.

Resizing schedules a fresh scan. Scrolling only repositions the highlight. Its fixed overlay lives in an isolated shadow root, stays out of the page layout and never enters the reading order. It is inert, aria-hidden and transparent to pointer events.

### Visual and keyboard checks

- **Click targets** include text, nested cards and icon-only elements with a pointer cursor or a detectable click handler. Inherited cursor styles inside one control count once. A pointer is a clue, and the page may register handlers that a content script cannot see. Verify the action manually.
- To find possible **headings**, Tabvious compares prominent standalone text with the page’s heading styles and body size. A card title may be a link that also needs heading semantics. Existing headings, navigation, common captions, promotional labels and bylines are excluded when recognizable. Matched slide copies within a carousel share a finding. Reading order and heading counts still reflect the exposed DOM.
- **Text contrast** uses [WCAG AA](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) thresholds of 4.5:1 for normal text and 3:1 for text at least 24 CSS pixels or bold text at least 14 points. Computed sRGB colors are composited over solid ancestor backgrounds. The default light canvas is assumed white. The panel shows the measured ratio, threshold and an example CSS change. It skips uncertain backgrounds such as gradients, images and transparent floating layers, plus editable content, disabled controls and opacity effects. Overlapping siblings, pseudo-elements, logos, text over media and interactive states still need manual review.
- **Keyboard access** checks for controls outside the normal Tab order and positive tabindex values. Click reviews include the Tab check in the same finding. Common composite widgets can manage focus with arrow keys. The scan never sends keystrokes or clicks, moves focus or captures the screen. Verify Tab, Shift+Tab, Enter, Space and any widget-specific keys in Keyboard focus mode. A Tab stop alone cannot prove keyboard activation.

The analysis updates after DOM changes, input and resizing. **Recheck** refreshes results after changes to stylesheets or other changes that do not trigger a DOM event. Visual matches are suggestions for human review. A heading's level depends on the surrounding outline. Example HTML illustrates one option. A clean result does not certify accessibility.

## Known limitations

- Tabvious inspects the light DOM. It reports detected frames and open shadow roots but skips their contents, including frames from the same origin. It can’t detect closed shadow roots. Canvas, PDF, browser UI, the Chrome Web Store, and restricted pages cannot be analyzed reliably.
- Reading navigation follows DOM order, which can differ from the visual order and the order a screen reader uses. Meaningful text runs around inline controls may be separate stops. Tables, lists, landmarks, composite widgets, tree grids, SVG naming, generated content, and custom elements do not receive full context announcements.
- Live region queuing, browse/forms mode, shortcuts, focus delegation, cross-frame focus, validation timing, and screen-reader-specific pronunciation are not simulated. The panel reports explicit `aria-invalid` states. It does not announce caret movement or selection editing. Values from ordinary text fields can contribute to another element’s computed name or description when embedded or referenced. The password safeguards above apply to password inputs and fields marked for current or new password autofill.
- CSS-only animation, media-query changes, stylesheet loading, or programmatic property changes without DOM mutations/events may require **Recheck** in Findings. Clipped and offscreen text can remain in the accessibility tree even when contrast cannot be measured.
- Name computation is a standards-based library approximation with its own documented limitations. The explanation describes inputs and cannot reproduce the browser's complete internal computation trace.
- OS voices and language coverage vary. Audible speech needs manual verification on the target machine. English role/state phrases may be pronounced using the page language voice.

## Verification

`npm test` covers names, descriptions, labels, hidden/inert content, nested text suppression, roles, language, states, heading levels, missing names, image alt attributes, heading size thresholds, sRGB compositing and contrast thresholds. `npm run build` type-checks TypeScript and creates a self-contained MV3 production bundle.

`npm run test:browser` uses Playwright Chromium in a disposable profile and the unmodified production manifest, without adding test host permissions. Install the browser once with `npx playwright install chromium` if necessary. It verifies that a panel opened without activation shows a permission gate and does not inject an overlay, then uses Chrome's `Extensions.triggerAction` DevTools command to run the real toolbar action and grant temporary `activeTab` access. It then exercises announcements, filters, findings, highlighting without focus changes, actual Tab/Shift+Tab focus, mutations, removed elements, repeated start/stop, and panel-close cleanup. The tests serve the demo over local HTTP and save screenshots in `artifacts/`.

The browser suite verifies both permission guides, visual heading/button/link matches, cloned slides, nested and textless targets, linked titles, low contrast, keyboard access, independent highlights on a shared target, role repairs, manual rechecks and jumps from reading to analysis. It also checks password handling with simulated speech, reading and focus restoration after Locate, closed disclosures, input latency on 3,001 elements, reinserted nodes, replacement bodies, standalone SVG, separate windows, nested scrolling, Chrome internal pages and title announcements. The timing check measures synchronous input event handling only. Playback tests also cover adaptive timing, keyboard pause and resume, speed changes, filter boundaries, replay, speech completion and fallback, disconnection and responsive layouts.

`npm run test:firefox` loads `dist-firefox` as a temporary add-on in an installed Firefox with a disposable profile. Set `FIREFOX_BIN` to test another copy, such as Firefox ESR. It clicks the real toolbar button, drives the native sidebar and covers navigation, filters, findings, focus tracking, speech settings, tab and window changes, reloads, site access, protected pages and cleanup. `npm run lint:firefox` runs Mozilla’s `web-ext lint` on the build.

Check audible system speech and Chrome’s optional site access approval prompt manually. In Firefox, also check the confirmation prompt for **Always allow on this site**. The automated toolbar action opens the registered side panel. The tests also run the controls in an extension page to keep screenshot sizes consistent.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the shared and browser-specific code, and what to test before a pull request.

## License and branding

The source code and documentation are available under the [MIT License](LICENSE).

The Tabvious name, logos and extension icons are outside the scope of that license. If you publish your own version, use a different product name and replace the artwork in `assets/` and `public/icons/` unless you have permission to use the Tabvious branding.

Made by [İlker Kurtel](https://www.ilkerkurtel.com).
