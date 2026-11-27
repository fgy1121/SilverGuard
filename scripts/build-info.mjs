import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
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
const info = {
  appVersion: '1.0.0', commit, commitTime, buildId,
  builtAt: new Date().toISOString(), contentVersion: '2026-11-27.1',
  schemaVersion: 1, dirty,
};
mkdirSync('public', { recursive: true });
writeFileSync('public/build-info.json', JSON.stringify(info, null, 2));
console.log(JSON.stringify(info));
