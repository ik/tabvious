# Firefox notes

The Firefox build shares its code with the Chromium build. This page covers what differs and how to prepare a version for addons.mozilla.org (AMO).

## What differs from Chrome and Edge

| Area | Chromium | Firefox |
| --- | --- | --- |
| Panel | `side_panel`, opened with `chrome.sidePanel.open` | `sidebar_action`, opened with `browser.sidebarAction.open` |
| Background | Service worker | Event page (`background.scripts`) |
| Ongoing site access | Host access request, approved in the Extensions menu | **Always allow on this site**, confirmed in a Firefox prompt |
| Temporary access | Lasts while the tab stays on the same site | Ends when the tab loads a new document |
| Protected pages | Chrome Web Store, Edge Add-ons, `chrome://` | `about:` pages, addons.mozilla.org and other Mozilla domains, the PDF viewer |

Firefox opens the sidebar only inside the toolbar click, so the background script calls `sidebarAction.open` before anything asynchronous. Opening the sidebar from Firefox’s own sidebar menu grants no access. The panel then shows how to click the toolbar button.

Firefox reports the same error for a page without access and for a protected page. The adapter tells them apart by the tab’s address, which Firefox reveals only after access is granted.

## Manifest

`scripts/build.mjs` copies `public/manifest.json`, removes `minimum_chrome_version` and `side_panel`, and applies `manifests/firefox.json`. Name, version, icons, content security policy and optional host permissions stay shared.

- **Add-on ID:** `ilkerkurtel@gmail.com`. This is a proposal. AMO ties the listing to the ID at the first signing and it can’t change afterwards, so confirm it before the first submission.
- **Minimum version:** Firefox 140, the first desktop version with built-in data consent.
- **Data collection:** `"required": ["none"]`. Page content stays in the tab and the sidebar. The extension makes no network requests, and its content security policy sets `connect-src 'none'`.

## Speech

Firefox desktop uses the operating system’s voices. Tabvious still lists only voices that report `localService: true`, so a remote voice can’t be selected if Firefox ever adds one.

## Lint warnings

`npm run lint:firefox` reports no errors and three warnings.

- `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`: Firefox for Android reads `data_collection_permissions` from version 142. Tabvious targets desktop only, so leave Android unselected when submitting.
- `UNSAFE_VAR_ASSIGNMENT` (twice, in `panel.js`): both come from React DOM. One assigns a constant string. The other implements `dangerouslySetInnerHTML`, which Tabvious never uses.

## Packages

`npm run package` builds both targets and writes three archives to `artifacts/`.

| Archive | Contents | Use |
| --- | --- | --- |
| `tabvious-chromium-<version>.zip` | `dist/` | Chrome Web Store and Edge Add-ons upload |
| `tabvious-firefox-<version>.zip` | `dist-firefox/` | AMO upload. Unsigned, for review or temporary installation |
| `tabvious-firefox-source-<version>.zip` | The repository’s source files | AMO source code upload |

An unsigned ZIP is not an installable Firefox add-on. Only Mozilla’s signing produces an `.xpi` that release versions of Firefox install. Don’t rename the ZIP. GitHub’s automatic source archives are separate from the source ZIP above, although they hold the same files for a tagged commit.

A release uses one version for every browser. Attach the Chromium ZIP and the Firefox ZIP. Add a signed `.xpi` only if it came from Mozilla.

## Build instructions for Mozilla reviewers

The package is bundled and minified with esbuild, so AMO needs the source archive.

1. Use Node.js 22.12 or later and npm 10 or later on any operating system. The build also runs on Node.js 24 with npm 11.
2. Extract `tabvious-firefox-source-<version>.zip`.
3. Run `npm ci`, which installs the exact versions in `package-lock.json`.
4. Run `npm run build:firefox`.
5. Compare `dist-firefox/` with the contents of the uploaded package.

The build needs no network access after `npm ci` and no other tools.

## Before submitting

- Confirm the add-on ID.
- Run `npm test`, `npm run test:firefox` and `npm run lint:firefox`.
- In Firefox, check the **Always allow on this site** prompt and audible speech by hand.
- Test the current Firefox ESR with `FIREFOX_BIN`.
- Upload the Firefox ZIP, then the source ZIP when AMO asks for source code.
