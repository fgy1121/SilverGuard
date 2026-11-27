import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
}
walk('dist');
if (!files.some((file) => relative('dist', file).replaceAll('\\', '/') === 'index.html')) {
  throw new Error('dist/index.html missing');
}
const forbidden = files.filter((file) => /\.(map|env|pem|key)$/.test(file));
if (forbidden.length) throw new Error(`Forbidden build files: ${forbidden.join(', ')}`);
const hashes = files.sort().map((file) => `${createHash('sha256').update(readFileSync(file)).digest('hex')}  ${relative('dist', file).replaceAll('\\', '/')}`);
writeFileSync('dist/SHA256SUMS.txt', `${hashes.join('\n')}\n`);
console.log(`Verified ${files.length} static files; SHA256SUMS.txt generated (excluding itself).`);
