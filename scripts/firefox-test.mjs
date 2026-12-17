// Real-Firefox checks for the dist-firefox build. Firefox runs with a disposable
// profile and is driven through Marionette, its built-in automation protocol:
// the toolbar button gets a real click and the native sidebar is the panel under test.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { connect, createServer as tcpServer } from 'node:net';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const mac = '/Applications/Firefox.app/Contents/MacOS/firefox';
const binary = process.env.FIREFOX_BIN ?? (existsSync(mac) ? mac : 'firefox');
const manifest = JSON.parse(await readFile('dist-firefox/manifest.json', 'utf8'));
const addonId = manifest.browser_specific_settings.gecko.id;
const widget = addonId.toLowerCase().replace(/[^a-z0-9_-]/g, '_') + '-browser-action';

const freePort = () => new Promise(done => {
  const probe = tcpServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => done(port)); });
});
const sleep = ms => new Promise(done => setTimeout(done, ms));

const html = await readFile('demo.html');
const server = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(html);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
const demo = `http://127.0.0.1:${port}/demo.html`;

const profile = await mkdtemp(join(tmpdir(), 'tabvious-firefox-'));
const marionettePort = await freePort();
// "localhost" stands in for a Mozilla-protected domain such as addons.mozilla.org.
await writeFile(join(profile, 'user.js'), [
  ['marionette.port', marionettePort],
  ['extensions.webextensions.restrictedDomains', 'addons.mozilla.org,localhost'],
  ['browser.aboutwelcome.enabled', false],
  ['browser.shell.checkDefaultBrowser', false],
  ['datareporting.policy.dataSubmissionEnabled', false],
  ['app.update.enabled', false],
  ['sidebar.revamp', false],
].map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`).join('\n'));

// System access lets the test click the real toolbar button. Older releases use the flag.
const firefox = spawn(binary, ['-profile', profile, '-marionette', '-remote-allow-system-access', '-no-remote',
  ...(process.env.HEADED ? [] : ['-headless'])], { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });

// Marionette frames each message as "<length>:<json>".
async function marionette() {
  let socket;
  for (let attempt = 0; !socket; attempt++) {
    socket = await new Promise(done => {
      const s = connect(marionettePort, '127.0.0.1', () => done(s));
      s.on('error', () => done(null));
    });
    if (!socket) { assert.ok(attempt < 120, 'Firefox did not open its Marionette port'); await sleep(250); }
  }
  let buffer = Buffer.alloc(0), next = 1;
  const pending = new Map();
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const colon = buffer.indexOf(':');
      if (colon < 0) return;
      const length = Number(buffer.subarray(0, colon));
      if (buffer.length < colon + 1 + length) return;
      const message = JSON.parse(buffer.subarray(colon + 1, colon + 1 + length));
      buffer = buffer.subarray(colon + 1 + length);
      if (!Array.isArray(message)) continue; // Server greeting.
      const [, id, error, result] = message;
      const { done, fail } = pending.get(id); pending.delete(id);
      if (error) fail(new Error(`${error.error}: ${error.message}`)); else done(result);
    }
  });
  return (name, params = {}) => new Promise((done, fail) => {
    const id = next++, body = JSON.stringify([0, id, name, params]);
    pending.set(id, { done, fail });
    socket.write(`${Buffer.byteLength(body)}:${body}`);
  });
}

let send;
const failures = [];
try {
  send = await marionette();
  const session = await send('WebDriver:NewSession', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  const version = session.capabilities.browserVersion;
  console.log(`Firefox ${version} (${binary})`);
  const run = async (script, args = []) => (await send('WebDriver:ExecuteScript', { script, args })).value;
  const context = value => send('Marionette:SetContext', { value });
  const chrome = async (script, args) => { await context('chrome'); try { return await run(script, args); } finally { await context('content'); } };
  const until = async (check, label, timeout = 8000) => {
    const end = Date.now() + timeout;
    for (;;) {
      const value = await check().catch(() => false);
      if (value) return value;
      if (Date.now() > end) throw new Error(`Timed out: ${label}`);
      await sleep(100);
    }
  };

  await send('Addon:Install', { path: resolve('dist-firefox'), temporary: true });
  const pageTab = (await send('WebDriver:GetWindowHandle')).value;
  await send('WebDriver:Navigate', { url: demo });
  const uuid = await chrome('return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname', [addonId]);
  assert.equal(await chrome('return window.SidebarController.isOpen'), false, 'The sidebar stays closed at installation');
  const overlays = () => run('return document.querySelectorAll("[data-tabvious-overlay]").length');
  assert.equal(await overlays(), 0);

  // A second extension page gives the test a handle on the real sidebar document.
  const helper = (await send('WebDriver:NewWindow', { type: 'tab', focus: false })).handle;
  const onPage = async action => { await send('WebDriver:SwitchToWindow', { handle: pageTab, focus: false }); return action(); };
  const sidebar = async (body, args = []) => {
    await send('WebDriver:SwitchToWindow', { handle: helper, focus: false });
    try {
      return await run(`const sb = browser.extension.getViews({ type: 'sidebar' })[0]; if (!sb) return null;
        const doc = sb.document, text = () => doc.body.innerText;
        const button = name => [...doc.querySelectorAll('button')].find(b => b.innerText.trim() === name);
        ${body}`, args);
    } finally { await send('WebDriver:SwitchToWindow', { handle: pageTab, focus: false }); }
  };
  await send('WebDriver:SwitchToWindow', { handle: helper, focus: false });
  await send('WebDriver:Navigate', { url: `moz-extension://${uuid}/panel.html` });
  await send('WebDriver:SwitchToWindow', { handle: pageTab, focus: false });
  assert.equal(await chrome('return gBrowser.selectedBrowser.currentURI.spec'), demo);

  await chrome('CustomizableUI.addWidgetToArea(arguments[0], CustomizableUI.AREA_NAVBAR)', [widget]);
  const toolbarClick = async () => {
    await context('chrome');
    try {
      const { value } = await send('WebDriver:FindElement', { using: 'css selector', value: `#${widget} .unified-extensions-item-action-button` });
      await send('WebDriver:ElementClick', { id: Object.values(value)[0] });
    } finally { await context('content'); }
  };
  const has = text => until(() => sidebar('return text().includes(arguments[0])', [text]), `sidebar shows “${text}”`);
  const hasNot = text => until(() => sidebar('return !text().includes(arguments[0])', [text]), `sidebar hides “${text}”`);
  const click = async name => assert.ok(await until(() => sidebar('const b = button(arguments[0]); if (!b || b.disabled) return false; b.click(); return true', [name]), `button “${name}”`));
  const choose = (selector, value) => sidebar(`const el = doc.querySelector(arguments[0]); el.value = arguments[1];
    el.dispatchEvent(new sb.Event('change', { bubbles: true })); return true`, [selector, value]);
  const announcement = text => until(() => sidebar('return doc.querySelector("#current-announcement")?.innerText === arguments[0]', [text]), `announcement “${text}”`);
  const start = async () => { await click('Start exploring'); await has('Exploration active'); };

  await toolbarClick();
  await until(() => chrome('return window.SidebarController.isOpen'), 'the toolbar click opens the sidebar');
  assert.match(await chrome('return window.SidebarController.currentID'), /sidebar-action$/);
  await has('Connected');
  await sidebar('sb.errors = []; sb.addEventListener("error", e => sb.errors.push(e.message)); return true');
  const info = await sidebar('return { manifest: browser.runtime.getManifest(), host: doc.querySelector(".host").innerText, title: doc.querySelector("h1").innerText.replace(/\\s+/g, " ").trim() }');
  assert.equal(info.host, '127.0.0.1');
  assert.equal(info.title, 'Tabvious v1.0');
  assert.equal(info.manifest.version, JSON.parse(await readFile('package.json', 'utf8')).version);
  assert.deepEqual(info.manifest.permissions, ['activeTab', 'scripting']);
  assert.ok(!('side_panel' in manifest) && !('minimum_chrome_version' in manifest), 'Chromium-only keys stay out of the Firefox manifest');
  assert.equal(await overlays(), 0, 'Opening the sidebar does not inspect the page');
  console.log('Passed: temporary install, closed at install, toolbar click opens the native sidebar and grants activeTab.');

  // Persistent site access: the button exists, a scripted click has no user gesture, so the
  // native prompt stays manual. Grant and revoke through the same permissions API instead.
  const pattern = 'http://127.0.0.1/*';
  await has('Always allow on this site');

  await start();
  assert.equal(await overlays(), 1);
  assert.equal(await run('return document.activeElement.tagName'), 'BODY');
  await choose('.filter select', 'headings');
  await announcement('Check a page with Tabvious, heading, level 1.');
  await click('Next');
  await announcement('Accessible examples, heading, level 2.');
  await click('Previous');
  await announcement('Check a page with Tabvious, heading, level 1.');
  await choose('.filter select', 'links');
  await announcement('Examples, link.');
  await choose('.filter select', 'controls');
  await announcement('Email, text field, required, Use your work email address.');
  await choose('.filter select', 'buttons');
  await announcement('Start a project, button.');
  const details = await sidebar('return doc.querySelector(".details dl").innerText.replace(/\\s+/g, " ")');
  assert.match(details, /Name Start a project Role button State No explicit state/);
  console.log('Passed: content script injection, reading navigation, Previous/Next, heading, link, button and form control filters, names, roles and states.');

  await sidebar('doc.querySelector("#findings-tab").click(); return true');
  const titles = await until(() => sidebar('const t = [...doc.querySelectorAll(".findings h3")].map(h => h.innerText.trim()); return t.length ? t : null'), 'findings');
  assert.deepEqual(titles, ['Unnamed button', 'Unnamed link', 'Unnamed text field', 'Missing alt attribute', 'Looks like a heading']);
  assert.deepEqual(await sidebar('return [...doc.querySelectorAll(".finding-filters button")].map(b => b.innerText.replace(/\\s+/g, " ").trim())'), ['All 5', 'Issues 3', 'Review 2']);
  await sidebar('doc.querySelector(".findings li button").click(); return true');
  await has('Located: Button. Accessible name missing.');
  assert.equal(await run('return document.activeElement.tagName'), 'BODY');
  const heading = await sidebar(`const li = [...doc.querySelectorAll(".findings li")].find(l => l.innerText.includes("Looks like a heading"));
    li.querySelector("details").open = true; return li.innerText`);
  assert.match(heading, /Impact/);
  assert.match(heading, /Suggested fix/);
  assert.match(heading, /<h2>Shipping options<\/h2>/);
  const contrast = await run(`const p = document.createElement('p'); p.id = 'low'; p.textContent = 'Low contrast text'; p.style.cssText = 'color:#aaa;background:#fff'; document.body.append(p); return true`);
  assert.ok(contrast);
  await until(() => sidebar('return [...doc.querySelectorAll(".findings h3")].some(h => /contrast/i.test(h.innerText))'), 'a contrast finding after a DOM update');
  assert.match(await sidebar('return [...doc.querySelectorAll(".findings li")].find(l => /contrast/i.test(l.innerText)).innerText'), /\d(\.\d+)?:1/);
  await run('document.querySelector("#low").remove(); return true');
  await until(() => sidebar('return doc.querySelectorAll(".findings li").length === 5'), 'the contrast finding clears');
  console.log('Passed: demo findings (3 missing names, 2 to review), Locate without moving focus, Impact & fix, contrast ratio, dynamic DOM updates.');

  await sidebar('doc.querySelector("#explore-tab").click(); return true');
  await sidebar('[...doc.querySelectorAll("input[name=mode]")][1].click(); return true');
  await run('document.querySelector("#email").focus(); return true');
  await announcement('Email, text field, required, Use your work email address.');
  const email = Object.values((await send('WebDriver:FindElement', { using: 'css selector', value: '#email' })).value)[0];
  await send('WebDriver:ElementSendKeys', { id: email, text: '' });
  await announcement('Search projects, searchbox.');
  await sidebar('[...doc.querySelectorAll("input[name=mode]")][0].click(); return true');
  console.log('Passed: keyboard focus tracking with a real Tab key press.');

  // Speech stays off by default and only local voices are offered.
  const speech = await sidebar(`const voices = sb.speechSynthesis.getVoices();
    return { aloud: doc.querySelector('.toggle input').checked, total: voices.length, remote: voices.filter(v => !v.localService).length,
      offered: doc.querySelectorAll('.speech select option').length - 1 }`);
  assert.equal(speech.aloud, false);
  assert.equal(speech.offered, speech.total - speech.remote);
  console.log(`Passed: speech off by default. Firefox reports ${speech.total} voices, ${speech.remote} remote, ${speech.offered} offered.`);
  await sidebar(`sb.spoken = [];
    sb.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    sb.speechSynthesis.speak = u => { sb.spoken.push(u.text); sb.lastSpeech = u; };
    sb.speechSynthesis.getVoices = () => [{ voiceURI: 'local-test', name: 'Test', localService: true, lang: 'en-US' }, { voiceURI: 'remote-test', name: 'Remote', localService: false, lang: 'en-US' }];
    sb.speechSynthesis.dispatchEvent(new sb.Event('voiceschanged')); return true`);
  await until(() => sidebar('return doc.querySelectorAll(".speech select option").length === 2'), 'only the local test voice is offered');
  await sidebar('doc.querySelector(".toggle input").click(); return true');
  await until(() => sidebar('return sb.spoken.includes("Start a project, button.")'), 'the announcement is spoken');
  await click('Auto-play');
  await has('Pause');
  const spokenFirst = await sidebar('return doc.querySelector("#current-announcement").innerText');
  await sidebar('sb.lastSpeech.onend(); return true');
  await until(() => sidebar('return doc.querySelector("#current-announcement").innerText !== arguments[0]', [spokenFirst]), 'auto-play advances after speech ends');
  await click('Pause');
  await has('Resume');
  await sidebar('doc.querySelector(".toggle input").click(); return true');
  console.log('Passed: local-only voice list, Read aloud, Auto-play advancing after speech, Pause.');

  // Narrow and wide sidebars must not scroll sideways.
  await mkdir('artifacts', { recursive: true });
  const shot = async name => { await context('chrome'); try { await writeFile(`artifacts/${name}.png`, Buffer.from((await send('WebDriver:TakeScreenshot', { full: false })).value, 'base64')); } finally { await context('content'); } };
  for (const width of [200, 320, 520]) {
    await chrome('document.getElementById("sidebar-box").style.width = arguments[0] + "px"', [width]);
    await sleep(300);
    const size = await sidebar('return { fits: doc.documentElement.scrollWidth <= sb.innerWidth, width: sb.innerWidth }');
    assert.ok(size.fits, `No horizontal overflow at ${size.width}px`);
    if (width !== 200) await shot(`firefox-sidebar-${width}`);
  }
  await chrome('document.getElementById("sidebar-box").style.width = "380px"');
  console.log('Passed: no horizontal overflow in narrow and wide sidebars.');

  // Another window must not end the session in this one.
  await chrome('window.OpenBrowserWindow(); return true');
  await sleep(1500);
  await choose('.filter select', 'headings');
  await run('document.querySelector("h1").textContent = "Renamed"; return true');
  await announcement('Renamed, heading, level 1.');
  assert.equal(await overlays(), 1);
  await chrome('for (const w of Services.wm.getEnumerator("navigator:browser")) if (w !== window) w.close(); return true');
  await click('Stop');
  await until(async () => await overlays() === 0, 'Stop removes the highlight');
  await start();
  assert.equal(await overlays(), 1, 'A second start injects one overlay');
  console.log('Passed: multiple windows, Stop cleanup, repeated start without duplicate overlays.');

  // Switching tabs ends the session. A new tab has no access until the toolbar button is clicked.
  await chrome('gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank"); return true');
  await has('Allow access to this page');
  const guide = await sidebar('return text()');
  assert.match(guide, /top right of Firefox/);
  assert.doesNotMatch(guide, /Chrome|Edge/);
  await chrome('gBrowser.selectedTab = gBrowser.tabs[0]; return true');
  await has('Connected');
  assert.equal(await overlays(), 0, 'Switching tabs removes the highlight');
  await chrome('gBrowser.selectedTab = gBrowser.tabs[gBrowser.tabs.length - 1]; return true');
  await has('Allow access to this page');
  await toolbarClick();
  await has('Open a webpage to begin');
  await chrome('gBrowser.removeTab(gBrowser.selectedTab); gBrowser.selectedTab = gBrowser.tabs[0]; return true');
  await has('Connected');
  console.log('Passed: tab switching ends the session, Firefox access guide, about: pages are reported as unsupported.');

  // A reload is a new document: Firefox ends activeTab and the panel asks again.
  await start();
  await send('WebDriver:Refresh');
  await has('Allow access to this page');
  assert.equal(await overlays(), 0);
  await toolbarClick();
  await has('Connected');

  // Persistent access through the permissions API, then revocation.
  await context('chrome');
  await run(`const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
    const { extension } = WebExtensionPolicy.getByID(arguments[0]);
    return ExtensionPermissions.add(arguments[0], { permissions: [], origins: [arguments[1]] }, extension).then(() => true)`, [addonId, pattern]);
  await context('content');
  await hasNot('Always allow on this site');
  await send('WebDriver:Refresh');
  await has('Connected');
  await start();
  await sidebar('browser.permissions.remove({ origins: [arguments[0]] }); return true', [pattern]);
  await has('Allow access to this page');
  await until(async () => await overlays() === 0, 'revocation removes the highlight');
  await toolbarClick();
  await has('Connected');
  await has('Always allow on this site');
  console.log('Passed: reload ends temporary access, persistent site access survives a reload, revocation ends the session and returns to the access guide.');

  // Protected domains accept the click but refuse injection.
  await send('WebDriver:Navigate', { url: `http://localhost:${port}/demo.html` });
  await has('Allow access to this page');
  await toolbarClick();
  await has('Open a webpage to begin');
  await send('WebDriver:Navigate', { url: demo });
  await has('Allow access to this page');
  console.log('Passed: a Mozilla-protected domain is reported as unsupported.');

  // The event page may be suspended at any time. The next click must wake it.
  await chrome('return WebExtensionPolicy.getByID(arguments[0]).extension.terminateBackground().then(() => true)', [addonId]);
  await toolbarClick();
  await has('Connected');
  await start();

  // Closing the sidebar ends the session. Reopening starts clean.
  const errors = await sidebar('return sb.errors');
  await chrome('window.SidebarController.hide(); return true');
  await until(async () => await overlays() === 0, 'closing the sidebar removes the highlight');
  await toolbarClick();
  await until(() => chrome('return window.SidebarController.isOpen'), 'the sidebar reopens');
  await has('Connected');
  assert.equal(await overlays(), 0);
  assert.deepEqual(errors, []);
  console.log('Passed: suspended background wakes on click, closing the sidebar cleans up, reopening reconnects, no panel errors.');
  console.log(`Firefox ${version} checks passed. Manual checks remaining: the native “Always allow” prompt, audible speech, dark theme and screen reader output.`);
} catch (error) {
  failures.push(error);
} finally {
  await send?.('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  firefox.kill();
  await new Promise(done => server.close(done));
  server.closeAllConnections?.();
  await sleep(500);
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
if (failures.length) { console.error(failures[0]); process.exit(1); }
