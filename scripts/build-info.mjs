import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const run = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let commit = 'uncommitted';
let commitTime = '';
let dirty = true;
try {
  commit = run(['rev-parse', 'HEAD']);
  commitTime = run(['show', '-s', '--format=%cI', 'HEAD']);
  dirty = run(['status', '--porcelain']) !== '';
} catch {
  dirty = true;
}
const buildId = randomUUID();
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const contentVersion = readFileSync('src/content/scenarios.ts', 'utf8').match(/CONTENT_VERSION = '([^']+)'/)?.[1];
const schemaVersion = Number(readFileSync('src/db/schema.ts', 'utf8').match(/SCHEMA_VERSION = (\d+)/)?.[1]);
if (!contentVersion || !Number.isInteger(schemaVersion)) throw new Error('Unable to read content or schema version');
const info = {
  appVersion: pkg.version, commit, commitTime, buildId,
  builtAt: new Date().toISOString(), contentVersion,
  schemaVersion, dirty,
};
mkdirSync('public', { recursive: true });
writeFileSync('public/build-info.json', JSON.stringify(info, null, 2));
console.log(JSON.stringify(info));
