import { build } from 'esbuild';
import { mkdir, cp, copyFile, readFile, rm, writeFile } from 'node:fs/promises';

// Keep the first release pinned until the owner authorizes publication.
const firstRelease = '1.0.0';
for (const file of ['public/manifest.json', 'package.json', 'package-lock.json']) {
  const data = JSON.parse(await readFile(file, 'utf8'));
  if (data.version !== firstRelease || (file === 'package-lock.json' && data.packages[''].version !== firstRelease)) {
    throw new Error(`${file} must stay at ${firstRelease} until publication is authorized.`);
  }
}

// Chrome and Edge load dist/. Firefox gets its own folder so neither build touches the other.
const firefox = process.argv[2] === 'firefox';
const dist = firefox ? 'dist-firefox' : 'dist';
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await build({
  entryPoints: { panel: 'src/panel.tsx', content: 'src/content.ts', background: firefox ? 'src/background.firefox.ts' : 'src/background.ts' },
  alias: { '#browser': firefox ? './src/browser/firefox.tsx' : './src/browser/chromium.tsx' },
  outdir: dist, bundle: true, minify: true, format: 'iife', target: firefox ? 'firefox140' : 'chrome116', legalComments: 'eof'
});
await cp('public', dist, { recursive: true });
if (firefox) {
  // Firefox keeps the shared name, version, icons and CSP and replaces the Chromium-only keys.
  const { minimum_chrome_version, side_panel, ...shared } = JSON.parse(await readFile('public/manifest.json', 'utf8'));
  const manifest = { ...shared, ...JSON.parse(await readFile('manifests/firefox.json', 'utf8')) };
  await writeFile(`${dist}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
}
await copyFile('panel.html', `${dist}/panel.html`);
await copyFile('LICENSE', `${dist}/LICENSE`);
const notices = [];
for (const name of ['dom-accessibility-api', 'react', 'react-dom', 'scheduler']) {
  const dir = `node_modules/${name}`;
  const { version } = JSON.parse(await readFile(`${dir}/package.json`, 'utf8'));
  const file = name === 'dom-accessibility-api' ? 'LICENSE.md' : 'LICENSE';
  const license = await readFile(`${dir}/${file}`, 'utf8');
  notices.push(`${name} ${version}\n\n${license.trim()}`);
}
await writeFile(`${dist}/THIRD_PARTY_NOTICES.txt`, notices.join('\n\n') + '\n');
console.log(`Production ${firefox ? 'Firefox' : 'Chromium'} extension built in ${dist}/`);
