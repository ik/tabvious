import assert from 'node:assert/strict';
import { checkPlayback } from './playback-test.mjs';

export async function checkRegressions({ page, panel, worker }) {
  const button = name => panel.getByRole('button', { name, exact: true });
  const filter = panel.getByLabel('Element type');
  const findings = () => panel.getByRole('tab', { name: /Findings/ }).click();
  const explore = () => panel.getByRole('tab', { name: 'Explore', exact: true }).click();
  const locate = async () => {
    await button('Locate on page').click();
    await panel.getByText('Located: Button. Accessible name missing.').waitFor({ timeout: 5000 });
  };
  const count = number => panel.waitForFunction(n => document.querySelector('.count')?.textContent === String(n), number, { timeout: 5000 });
  const announcement = text => panel.locator('.announcement').getByText(text, { exact: true }).waitFor({ timeout: 5000 });
  const fixture = html => page.evaluate(markup => { document.body.innerHTML = markup; }, html);
  const start = async () => {
    await button('Start exploring').click();
    await panel.getByText('Exploration active', { exact: true }).waitFor();
  };
  const stop = async () => {
    await button('Stop').click();
    await page.locator('[data-tabvious-overlay]').waitFor({ state: 'detached' });
  };

  // Capture speech at the browser boundary without invoking an OS voice.
  await panel.evaluate(() => {
    window.spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    speechSynthesis.speak = utterance => {
      window.spoken.push(utterance.text);
      window.lastSpeech = utterance;
    };
    speechSynthesis.getVoices = () => [{ voiceURI: 'local-test', name: 'Test', localService: true, lang: 'en-US' }];
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await fixture('<button aria-describedby="pw">Check</button><input id="pw" type="password" role="textbox" aria-label="Password">');
  await start();
  await filter.selectOption('all');
  await announcement('Check, button.');
  await panel.getByLabel('Read aloud').check();
  await panel.waitForFunction(() => window.spoken.includes('Check, button.'));
  await page.locator('#pw').fill('test-secret-734');
  await page.locator('button').evaluate(el => { el.textContent = 'Verify'; });
  await announcement('Verify, button.');
  await panel.waitForFunction(() => window.spoken.includes('Verify, button.'));
  await page.locator('#pw').evaluate(input => {
    const label = document.createElement('label');
    label.id = 'wrap';
    label.textContent = 'Passphrase';
    input.replaceWith(label);
    label.append(input);
    input.setAttribute('aria-labelledby', 'wrap');
  });
  await button('Next').click();
  await announcement('Passphrase.');
  await button('Next').click();
  await announcement('Name withheld for privacy, text field.');
  await panel.waitForFunction(() => window.spoken.includes('Name withheld for privacy, text field.'));
  assert.doesNotMatch(await panel.locator('body').innerText(), /test-secret-734/);
  assert.doesNotMatch(await panel.evaluate(() => window.spoken.join(' ')), /test-secret-734/);
  assert.equal(await page.locator('#pw').inputValue(), 'test-secret-734');
  await panel.getByLabel('Read aloud').uncheck();
  await stop();

  await fixture('<details><summary>FAQ</summary><a href="#answer">Answer</a><button></button></details><p>Footer</p>');
  await start();
  await announcement('FAQ, button, collapsed.');
  await count(0);
  assert.equal(await panel.locator('.navigation span').innerText(), '1 / 2');
  await page.locator('summary').click();
  await announcement('FAQ, button, expanded.');
  await count(1);
  assert.equal(await panel.locator('.navigation span').innerText(), '1 / 4');
  await page.locator('summary').click();
  await count(0);
  assert.equal(await panel.locator('.navigation span').innerText(), '1 / 2');
  await stop();

  await fixture('<style>input:checked + button{display:none}</style><input type="checkbox" aria-label="Accept"><button></button>');
  await start();
  await announcement('Accept, checkbox, not checked.');
  await page.locator('input').check();
  await announcement('Accept, checkbox, checked.');
  await count(0);
  await page.locator('input').uncheck();
  await announcement('Accept, checkbox, not checked.');
  await count(1);
  await stop();

  await page.evaluate(() => {
    document.body.innerHTML = '<input aria-label="Search">' + Array.from({ length: 600 }, (_, i) =>
      `<section><h2>Card ${i}</h2><p>Some helpful text about item ${i}.</p><a href="#go">Read more</a><button>Try it</button></section>`).join('');
  });
  await start();
  await announcement('Search, text field.');
  const timings = await page.evaluate(() => {
    const field = document.querySelector('input');
    const samples = [];
    for (let i = 0; i < 13; i++) {
      field.value += 's';
      const event = new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 's' });
      const start = performance.now();
      field.dispatchEvent(event);
      if (i > 1) samples.push(performance.now() - start);
    }
    return samples.sort((a, b) => a - b);
  });
  console.log('Synchronous input dispatch on 3,001 elements (ms):', { median: timings[5], max: timings[10] });
  assert.ok(timings[5] < 10, 'Typing should not scan the full document synchronously');
  await stop();

  await fixture('<h1>Still here</h1><button id="returning"></button>');
  await start();
  await findings();
  await count(1);
  const original = await page.locator('#returning').elementHandle();
  await original.evaluate(el => el.remove());
  await count(0);
  await original.evaluate(el => document.body.append(el));
  await count(1);
  await locate();
  await explore();
  await announcement('Still here, heading, level 1.');
  await stop();

  await fixture('<h1>Old page</h1>');
  await start();
  await page.evaluate(() => {
    const body = document.createElement('body');
    body.innerHTML = '<h1>Replacement</h1><button></button>';
    document.body.replaceWith(body);
  });
  await announcement('Replacement, heading, level 1.');
  await count(1);
  await page.locator('button').evaluate(el => el.setAttribute('aria-label', 'Save'));
  await count(0);
  assert.equal(await page.locator('[data-tabvious-overlay]').count(), 1);
  await stop();

  // The body can disappear after the access check, before the start command.
  const demo = page.url();
  await page.evaluate(() => document.body.remove());
  await button('Start exploring').click();
  const unsupported = panel.getByText('Open a webpage to begin', { exact: true });
  await unsupported.waitFor({ timeout: 5000 });
  await page.goto(demo);
  await panel.getByText('Connected', { exact: true }).waitFor();
  const svg = new URL('/document.svg', demo).href;
  await page.route(svg, route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  await page.goto(svg);
  await unsupported.waitFor({ timeout: 5000 });
  assert.equal(await button('Start exploring').count(), 0);
  await page.goto(demo);
  await panel.getByText('Connected', { exact: true }).waitFor();

  await fixture('<h1>First window</h1>');
  await start();
  const otherWindow = await worker.evaluate(async () => (await chrome.windows.create({ focused: false, url: 'about:blank' })).id);
  try {
    await page.locator('h1').evaluate(el => { el.textContent = 'Still active'; });
    await announcement('Still active, heading, level 1.');
    assert.equal(await page.locator('[data-tabvious-overlay]').count(), 1);
  } finally {
    await worker.evaluate(id => chrome.windows.remove(id), otherWindow);
  }
  const otherTab = await panel.evaluate(async () => (await chrome.tabs.create({ active: true, url: 'about:blank' })).id);
  await page.locator('[data-tabvious-overlay]').waitFor({ state: 'detached', timeout: 5000 });
  await worker.evaluate(id => chrome.tabs.remove(id), otherTab);
  await page.bringToFront();
  await panel.getByText('Connected', { exact: true }).waitFor();

  await fixture('<h1>Intro</h1><div id="clip" style="height:80px;width:170px;overflow:auto"><div style="height:180px"></div><button style="margin-left:260px"></button></div>');
  await start();
  await findings();
  assert.equal(await page.locator('#clip').evaluate(el => el.scrollTop), 0);
  await locate();
  assert.equal(await page.locator('#clip').evaluate(el => {
    const box = el.getBoundingClientRect();
    const target = el.querySelector('button').getBoundingClientRect();
    return el.scrollTop > 0 && el.scrollLeft > 0 && target.top >= box.top && target.bottom <= box.bottom &&
      target.left >= box.left && target.right <= box.right && document.activeElement === document.body;
  }), true);
  await explore();
  await stop();

  const internal = await panel.evaluate(async () => (await chrome.tabs.create({ active: true, url: 'chrome://version/' })).id);
  try {
    await unsupported.waitFor({ timeout: 5000 });
    assert.equal(await button('Request site access').count(), 0);
  } finally {
    await worker.evaluate(id => chrome.tabs.remove(id), internal);
    await page.bringToFront();
  }
  await panel.getByText('Connected', { exact: true }).waitFor();

  await fixture('<button title="Save"></button><button title="Keep a draft">Save</button>');
  await start();
  await announcement('Save, button.');
  await button('Next').click();
  await announcement('Save, button, Keep a draft.');
  await stop();
  console.log('All ten review regressions passed, including password protection with simulated local speech.');

  // Include visually identical native/ARIA controls, inline emphasis and hidden
  // content so these reviews cannot regress to a font-size-only test.
  await fixture(`
    <style>
      .title, h3 { display:block; font: 600 19px/1.4 system-ui; }
      .cta { display:inline-block; cursor:pointer; background:#174936; color:white; padding:8px 16px; }
      .jump { cursor:pointer; text-decoration:underline; }
    </style>
    <div class="title" id="plans">Plans &amp; pricing</div>
    <h3>Real heading</h3><div class="title" role="heading" aria-level="3">ARIA heading</div>
    <p>Some <strong style="font-size:32px">emphasis</strong> within a sentence.</p>
    <div class="title" aria-hidden="true">Hidden title</div>
    <div style="opacity:0"><div class="title">Invisible title</div></div>
    <h2><span style="font-size:32px">Inside a real heading</span></h2>
    <div class="cta" id="action"><span>Book a demo</span></div>
    <button class="cta">Real button</button><span role="button" tabindex="0" class="cta">ARIA button</span>
    <span class="jump" id="destination">Compare plans</span><a href="#plans" class="jump">Real link</a>
    <div style="font-size:36px;font-weight:700">123,456</div>
    <div class="title"><input type="password" aria-label="Secret" value="sensitive-test"></div>
    <div id="press">Press and media</div>
  `);
  await start();
  await filter.selectOption('all');
  await announcement('Plans & pricing.');
  await count(3);
  await panel.screenshot({ path: 'artifacts/panel-visual-match.png', fullPage: true });
  await panel.locator('.related-finding').press('Enter');
  const match = panel.locator('.findings li').first();
  await match.locator('details[open]').waitFor({ timeout: 3000 });
  assert.equal(await match.locator('summary').evaluate(el => el === document.activeElement), true);
  assert.match(await match.innerText(), /Matches the page’s h3 style/);
  assert.ok((await match.locator('details code').innerText()).endsWith('<h3>Plans &amp; pricing</h3>'));
  assert.deepEqual(await panel.locator('.findings h3').allTextContents(),
    ['Looks like a heading', 'Looks like a button', 'Looks like a link']);
  assert.doesNotMatch(await panel.locator('.findings').textContent(), /sensitive-test/);
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await page.evaluate(() => {
    const title = document.getElementById('plans');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '3');
    document.getElementById('action').setAttribute('role', 'button');
    document.getElementById('destination').setAttribute('role', 'link');
  });
  await count(2);
  assert.deepEqual(await panel.locator('.findings h3').allTextContents(), ['Outside Tab order', 'Outside Tab order']);
  await page.evaluate(() => {
    document.getElementById('action').tabIndex = 0;
    document.getElementById('destination').tabIndex = 0;
  });
  await count(0);
  await page.evaluate(() => document.querySelector('style').sheet.insertRule('#press {font-size:32px;font-weight:700}'));
  await button('Recheck').click();
  await count(1);
  await panel.getByText('Checked again. 1 finding.', { exact: true }).waitFor({ timeout: 3000 });
  assert.equal(await panel.locator('.findings .preview').innerText(), 'Press and media');
  await explore();
  await filter.selectOption('headings');
  await announcement('Plans & pricing, heading, level 3.');
  assert.equal(await panel.locator('.related-finding').count(), 0);
  await filter.selectOption('all');
  await stop();
  console.log('Visual review passed: heading typography, button and link cues, exclusions, inline analysis, repairs and CSS-only recheck.');
  await fixture(`
    <style>
      body { background: white; font: 16px/1.35 system-ui; color: #111; }
      .point { cursor:pointer }
      .dot { display:inline-block; width:15px; height:15px; background:blue; }
      .prominent { font-size:24px; font-weight:700; }
      .faint { color:#999; }
    </style>
    <button id="before">Before</button>
    <p style="width:120px">Choose a <span class="point" style="color:#ffb925" id="item">photographer requests</span> today.</p>
    <div class="point"><div aria-hidden="true">→</div><div>Nested label</div></div>
    <div><span class="point dot"></span><span class="point dot"></span></div>
    <a class="point"><span class="dot"></span></a>
    <span onclick="window.unwantedAction = true">Open details</span>
    <button id="after">After</button>
    <div class="point"><button>Real action</button></div>
    <div class="point" style="pointer-events:none">Inactive</div>
    <span class="point" aria-disabled="true">Unavailable</span>
    <div role="toolbar"><button tabindex="-1">Roving focus</button><button>Initial stop</button></div>
    <div role="button" tabindex="-1">Custom button</div>
    <button tabindex="3">Out of order</button>
    <button disabled tabindex="2" class="faint">Disabled</button>
    <div class="swiper-wrapper">
      <div class="swiper-slide swiper-slide-duplicate" data-swiper-slide-index="0"><a class="prominent" href="#guide">Guide</a></div>
      <div class="swiper-slide swiper-slide-active" data-swiper-slide-index="0"><a class="prominent" href="#guide">Guide</a></div>
      <div class="swiper-slide" data-swiper-slide-index="1"><a class="prominent" href="#other">Guide</a></div>
    </div>
    <div><div class="swiper-slide" data-swiper-slide-index="0"><a class="prominent" href="#guide">Guide</a></div></div>
    <span class="card-title" style="display:block;font-size:18px;font-weight:700"><a href="#video">Video &amp; tutorial</a></span>
    <h2><a href="#good" class="prominent">Real linked heading</a></h2>
    <p>See <a href="#inline" class="prominent">this inline link</a> for details.</p>
    <nav><a class="prominent" href="#skip">Navigation</a></nav>
    <a class="prominent logo-text" href="#home">Site name</a>
    <div style="position:fixed;top:0;color:white">Unknown layer</div>
    <div class="faint"><span style="color:#111">A</span> - <span style="color:#111">B</span></div>
    <strong class="prominent">REVIEWS</strong><h2>Customer stories</h2>
    <div class="testimonial"><p>Quote</p><strong class="prominent">Pat Example</strong><p>Director</p></div>
    <div class="faint">Low contrast</div>
    <div style="background:#111"><span style="color:rgba(255,255,255,.2)">Faint on dark</span></div>
    <div class="faint" style="background:linear-gradient(red,black)">Unknown background</div>
    <div style="opacity:0"><span class="faint">Invisible</span></div>
    <div contenteditable class="faint">Editing</div>
    <div style="font-size:24px;color:#888"><h3 style="font-size:inherit">Passes as large text</h3></div>
  `);
  await start();
  await findings();
  const rows = panel.locator('.findings li');
  const titles = await rows.locator('h3').allTextContents();
  assert.deepEqual(titles, [
    'Looks clickable', 'Low text contrast', ...Array(5).fill('Looks clickable'),
    'Outside Tab order', 'Positive tabindex', ...Array(4).fill('Looks like a heading'),
    'Low text contrast', 'Low text contrast'
  ]);
  assert.equal(await rows.filter({hasText: 'outside the Tab order'}).count(), 6);
  assert.equal(await rows.filter({hasText: 'Guide'}).count(), 3);
  assert.match(await rows.nth(1).innerText(), /1.71:1.*4.5:1/);
  assert.match(await rows.nth(1).locator('.example').textContent(), /Example CSS.*#000000/);
  assert.match(await rows.filter({hasText:'Video & tutorial'}).locator('details code').textContent(), /<h2><a href=".*">Video &amp; tutorial<\/a><\/h2>/);
  assert.equal(await panel.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]'), e => e.id);
    return ids.length === new Set(ids).size && document.documentElement.scrollWidth <= innerWidth;
  }), true);
  for (const i of [0,1]) {
    await rows.nth(i).getByRole('button').click();
    await rows.nth(i).getByRole('status').waitFor();
    assert.equal(await rows.locator('[aria-current="location"]').count(), 1);
  }
  const fragments = await page.locator('#item').evaluate(el => el.getClientRects().length);
  assert.ok(fragments > 1, 'Test target wraps across lines');
  const client = await page.context().newCDPSession(page);
  const { root } = await client.send('DOM.getDocument', { depth: -1, pierce: true });
  const overlay = root.children.find(n => n.nodeName === 'HTML').children.find(n => n.attributes?.includes('data-tabvious-overlay'));
  assert.equal(overlay.shadowRoots[0].children.filter(n => n.nodeName === 'DIV').length, fragments);
  await client.detach();
  assert.equal(await page.evaluate(() => window.unwantedAction), undefined);
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'after');
  await page.locator('#item').evaluate(el => { el.style.color = '#333'; el.setAttribute('role','button'); el.tabIndex = 0; });
  await count(titles.length - 2);
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'item');
  await explore();
  await stop();
  console.log('Expanded reviews passed: click targets, linked headings, carousel copies, contrast, Tab reachability and independent Locate actions.');
  await checkPlayback({ page, panel, button, filter, announcement, fixture, start, stop, findings, explore });
}
