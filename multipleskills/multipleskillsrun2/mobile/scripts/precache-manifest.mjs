// Writes dist/precache.json: every file of the web build, so the service worker can cache
// all route chunks on install and every screen opens offline, not only the visited ones.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', 'dist');
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (!/\.(map)$/.test(name) && name !== 'sw.js' && name !== 'precache.json') files.push('/' + relative(root, p).split('\\').join('/'));
  }
})(root);
writeFileSync(join(root, 'precache.json'), JSON.stringify(files));
console.log(`precache.json: ${files.length} files`);
