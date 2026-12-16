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

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await build({ entryPoints: { panel: 'src/panel.tsx', content: 'src/content.ts', background: 'src/background.ts' }, outdir: 'dist', bundle: true, minify: true, format: 'iife', target: 'chrome116', legalComments: 'eof' });
await cp('public', 'dist', { recursive: true });
await copyFile('panel.html', 'dist/panel.html');
await copyFile('LICENSE', 'dist/LICENSE');
const notices = [];
for (const name of ['dom-accessibility-api', 'react', 'react-dom', 'scheduler']) {
  const dir = `node_modules/${name}`;
  const { version } = JSON.parse(await readFile(`${dir}/package.json`, 'utf8'));
  const file = name === 'dom-accessibility-api' ? 'LICENSE.md' : 'LICENSE';
  const license = await readFile(`${dir}/${file}`, 'utf8');
  notices.push(`${name} ${version}\n\n${license.trim()}`);
}
await writeFile('dist/THIRD_PARTY_NOTICES.txt', notices.join('\n\n') + '\n');
console.log('Production extension built in dist/');
