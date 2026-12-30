// After `expo export`: list every built file so the service worker can cache all route chunks up front.
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'dist';
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const files = walk(root).map((f) => '/' + relative(root, f).split('\\').join('/')).filter((f) => f !== '/sw.js' && f !== '/precache.json');
writeFileSync(join(root, 'precache.json'), JSON.stringify(files));
console.log(`precache.json: ${files.length} files`);
