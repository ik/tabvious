// Writes the distribution archives to artifacts/. Run through "npm run package",
// which builds both targets first. Needs git and the zip and unzip commands.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
mkdirSync('artifacts', { recursive: true });
function zip(name, cwd, files) {
  const file = resolve(`artifacts/${name}-${version}.zip`);
  rmSync(file, { force: true });
  execFileSync('zip', ['-q', '-X', file, '-@'], { cwd, input: files.join('\n') });
  execFileSync('unzip', ['-tq', file]);
  console.log(file);
}
const built = dir => execFileSync('find', ['.', '-type', 'f'], { cwd: dir, encoding: 'utf8' }).trim().split('\n').sort();

// Each browser package holds only its own build output.
zip('tabvious-chromium', 'dist', built('dist'));
zip('tabvious-firefox', 'dist-firefox', built('dist-firefox'));
// Mozilla reviewers rebuild the Firefox package from this archive: every file git
// tracks or would track, so ignored notes, builds and node_modules stay out.
const source = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .trim().split('\n').filter(existsSync);
zip('tabvious-firefox-source', '.', source);
