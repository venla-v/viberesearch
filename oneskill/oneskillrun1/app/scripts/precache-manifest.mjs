// Writes dist/precache-manifest.json: every file of the web build, so the service worker
// can cache the whole app (including lazily loaded route chunks) on first visit.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..', 'dist');
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push('/' + relative(root, p).split(sep).join('/'));
  }
})(root);
const urls = files.filter((f) => !f.endsWith('.map') && f !== '/sw.js' && f !== '/precache-manifest.json');
const version = Date.now().toString(36);
writeFileSync(join(root, 'precache-manifest.json'), JSON.stringify({ version, urls }));
console.log(`precache-manifest.json: ${urls.length} files`);
