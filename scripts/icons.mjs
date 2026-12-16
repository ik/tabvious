import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const svg = await readFile('assets/tabvious.svg');
const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'));
const icons = { ...manifest.icons, ...manifest.action.default_icon };
await mkdir('public/icons', { recursive: true });
const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({ deviceScaleFactor: 4 });
  await page.setContent(`<style>body{margin:0}img{display:block}</style><img src="data:image/svg+xml;base64,${svg.toString('base64')}">`);
  const image = page.locator('img');
  for (const [size, file] of Object.entries(icons)) {
    await image.evaluate((img, width) => {
      // Reserve transparent space inside the 128px store icon.
      img.style.padding = width === 128 ? '14px' : '0';
      img.width = width === 128 ? 100 : width;
    }, Number(size));
    const png = await image.screenshot({ omitBackground: true, scale: 'css' });
    await writeFile(`public/${file}`, png);
  }
} finally {
  await browser.close();
}
