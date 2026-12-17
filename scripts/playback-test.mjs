import assert from 'node:assert/strict';

export async function checkPlayback({ page, panel, button, filter, announcement, fixture, start, stop, findings, explore }) {
  const speed = panel.getByRole('slider', { name: 'Reading speed' });
  const read = panel.getByLabel('Read aloud');
  const noOverflow = async () => {
    const width = await panel.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    assert.equal(width[0], width[1], 'Panel must fit without horizontal scrolling');
  };
  await fixture('<h1>Welcome</h1><button>Join</button><h2>Our plans</h2><h2>Contact</h2>');
  await start();
  await filter.selectOption('headings');
  await announcement('Welcome, heading, level 1.');
  assert.match(await panel.locator('.pace-note').innerText(), /2\.0 s/);
  await speed.press('End');
  assert.equal(await speed.inputValue(), '2');
  assert.match(await panel.locator('.pace-note').innerText(), /1\.0 s/);
  await button('Auto-play').click();
  await button('Pause').waitFor();
  await noOverflow();
  await panel.screenshot({ path: 'artifacts/panel-playing.png', fullPage: true });
  await button('Pause').press('Escape');
  await button('Resume').waitFor();
  await panel.waitForTimeout(1500);
  await announcement('Welcome, heading, level 1.');
  // Frequent snapshots for an unrelated change must not postpone every move.
  await page.evaluate(() => {
    window.updates = setInterval(() => document.body.toggleAttribute('data-test-update'), 200);
  });
  try {
    await button('Resume').press('Enter');
    await announcement('Our plans, heading, level 2.');
  } finally {
    await page.evaluate(() => clearInterval(window.updates));
  }
  await announcement('Contact, heading, level 2.');
  await button('Replay').waitFor();
  assert.equal(await button('Next').isDisabled(), true);
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  // Hold playback on each item with the speech mock so manual actions
  // don't race the one-second auto-advance timer on slow runners.
  await read.check();
  await button('Replay').click();
  await announcement('Welcome, heading, level 1.');
  await button('Pause').click();
  await button('Resume').click();
  await button('Pause').waitFor();
  await button('Next').click();
  await announcement('Our plans, heading, level 2.');
  await button('Auto-play').waitFor();
  await button('Auto-play').click();
  await findings();
  await panel.getByRole('heading', { name: 'No findings in these checks' }).waitFor();
  await noOverflow();
  await panel.screenshot({ path: 'artifacts/panel-no-findings.png', fullPage: true });
  await explore();
  await button('Auto-play').waitFor();
  await button('Auto-play').click();
  await filter.selectOption('buttons');
  await announcement('Join, button.');
  assert.equal(await button('Auto-play').isDisabled(), true);
  await button('Auto-play').hover();
  const disabledColor = el => getComputedStyle(el).backgroundColor;
  assert.equal(await button('Auto-play').evaluate(disabledColor), await button('Next').evaluate(disabledColor));
  await filter.selectOption('links');
  await announcement('No supported elements match this filter.');
  await panel.screenshot({ path: 'artifacts/panel-empty.png', fullPage: true });
  assert.equal(await panel.locator('progress, .transport').count(), 0);
  await button('Show all content').press('Enter');
  await announcement('Welcome, heading, level 1.');
  assert.equal(await filter.inputValue(), 'all');
  assert.equal(await filter.evaluate(el => el === document.activeElement), true);
  await button('Auto-play').click();
  await panel.getByLabel('Keyboard focus', { exact: true }).check();
  assert.equal(await panel.locator('.transport').count(), 0);
  await panel.getByLabel('Reading navigation', { exact: true }).check();
  await button('Auto-play').waitFor();
  await read.uncheck();
  await stop();

  // The speech mock installed in checkRegressions emits end/error only on request.
  await fixture('<button>Listen</button><button>Continue</button><button>Finish</button>');
  await start();
  await read.check();
  await panel.waitForFunction(() => window.lastSpeech?.text === 'Listen, button.');
  await button('Auto-play').click();
  await panel.waitForTimeout(1400);
  await announcement('Listen, button.');
  assert.equal(await panel.evaluate(() => window.lastSpeech.rate), 2);
  await speed.press('ArrowLeft');
  await panel.waitForFunction(() => window.lastSpeech.rate === 1.9);
  await panel.evaluate(() => window.lastSpeech.onend());
  await announcement('Continue, button.');
  await button('Pause').click();
  await button('Resume').waitFor();
  await panel.waitForFunction(() => window.lastSpeech.onend === null);
  await button('Resume').click();
  await panel.waitForFunction(() => typeof window.lastSpeech.onend === 'function');
  await panel.evaluate(() => window.lastSpeech.onerror({ error: 'synthesis-failed' }));
  await panel.getByText('Playback failed. Try another local voice.').waitFor({ timeout: 5000 });
  await announcement('Finish, button.');
  await button('Replay').waitFor();
  await panel.evaluate(() => {
    speechSynthesis.getVoices = () => [];
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await button('Replay').click();
  await announcement('Listen, button.');
  await panel.getByText(/No local voices are available/).waitFor({ timeout: 5000 });
  await panel.screenshot({ path: 'artifacts/panel-voice-error.png', fullPage: true });
  await announcement('Continue, button.');
  await read.uncheck();
  await stop();

  const longText = 'The next section describes the features in detail. '.repeat(8).trim();
  await fixture(`<p>${longText}</p><button>Last</button>`);
  await start();
  await speed.press('End');
  await button('Auto-play').click();
  await panel.waitForTimeout(1500);
  await announcement(longText);
  await button('Pause').click();
  const paragraph = panel.locator('.spoken p');
  const height = (await paragraph.boundingBox()).height;
  await button('Show full text').press('Enter');
  assert.ok((await paragraph.boundingBox()).height > height);
  await button('Show less').click();
  assert.equal((await paragraph.boundingBox()).height, height);
  await button('Resume').click();
  await stop();
  await start();
  await button('Auto-play').waitFor();
  await filter.selectOption('links');
  await noOverflow();
  await filter.selectOption('all');
  await page.locator('p').evaluate(el => { el.textContent = 'Long'.repeat(100); });
  await announcement('Long'.repeat(100) + '.');
  await noOverflow();
  await panel.locator('.speech summary').click();
  await noOverflow();
  await panel.setViewportSize({ width: 480, height: 720 });
  await noOverflow();
  await panel.screenshot({ path: 'artifacts/panel-long.png', fullPage: true, animations: 'disabled' });
  const measured = await panel.evaluate(() => Object.fromEntries(
    ['body', 'h1', '.transport button', '.announcement p', '.mode label'].map(selector =>
      [selector, getComputedStyle(document.querySelector(selector)).fontSize])));
  console.log('Computed panel sizes:', measured);
  assert.equal(measured['.transport button'], '12px');
  await panel.setViewportSize({ width: 320, height: 900 });
  await stop();
  console.log('Auto-play passed: adaptive timing, speed, pause/resume, replay, manual navigation, filters, focus mode, speech completion and error, stop, narrow and wide layouts.');
}
