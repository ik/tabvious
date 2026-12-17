# Contributing to Tabvious

Thanks for helping. Tabvious has one codebase and two builds: Chromium (Chrome and Edge) and Firefox.

## Set up

You need Node.js 20.19+ or 22.12+ and npm.

```sh
npm ci
npm test
npm run build:all
```

`npm run build` writes the Chrome and Edge extension to `dist/`. `npm run build:firefox` writes the Firefox extension to `dist-firefox/`. The [README](README.md#build-and-install) explains how to load each one.

## Shared and browser-specific code

Most of `src/` is shared: the analyzer, content script, panel, playback and styles. Change it once and both builds get it.

Browser-specific code lives in a few files.

| File | Chromium | Firefox |
| --- | --- | --- |
| Manifest | `public/manifest.json` | the same file with the keys in `manifests/firefox.json` |
| Toolbar action | `src/background.ts` | `src/background.firefox.ts` |
| Panel adapter | `src/browser/chromium.tsx` | `src/browser/firefox.tsx` and `firefox.css` |

The panel imports its adapter as `#browser`. `scripts/build.mjs` points that name at one of the two files, so each bundle contains only its own browser’s code. Both adapters must export the same names. TypeScript checks the panel against the Chromium adapter.

Put a browser difference in the adapter. Don’t test for a browser inside the panel or the analyzer.

## Test your change

Run the checks for every browser your change can reach. A change to shared code reaches both.

```sh
npm test               # analyzer unit tests
npm run build:all
npm run test:browser   # Chromium build in Playwright Chromium
npm run test:firefox   # Firefox build in your installed Firefox
npm run lint:firefox   # Mozilla web-ext lint
```

- `test:browser` needs `npx playwright install chromium` once. Set `BROWSER_CHANNEL=msedge` to run it in an installed Edge.
- `test:firefox` uses the Firefox on your machine. Set `FIREFOX_BIN` to choose another copy, such as Firefox ESR. Set `HEADED=1` to watch it.
- `lint:firefox` downloads `web-ext` through `npx`. Expect no errors. [The Firefox notes](docs/firefox.md#lint-warnings) explain the remaining warnings.

The demo page must still report three missing names and two items to review. A passing build or a test in the other browser doesn’t show that your change works in this one.

## Report a bug

Open an issue with the browser and its version, the operating system, a page or a small HTML sample that shows the problem, what you expected and what happened. Say whether it happens in the other browser too.

## Open a pull request

- Keep the change focused and say which browsers it affects.
- List the commands you ran and the browsers you tested by hand.
- Don’t change the version. The build rejects anything other than the pinned release.
- Don’t add permissions, network requests or dependencies without discussing them first.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
