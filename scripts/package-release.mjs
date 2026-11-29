import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const VERSION = '1.1.4';
const ROOT = resolve(import.meta.dirname, '..');
const RELEASE = join(ROOT, 'release', `v${VERSION}`);
const EVIDENCE_INPUT = join(RELEASE, 'evidence-input');
const VERIFICATION = join(RELEASE, 'verification');
const ZIP_NAMES = {
  source: `SilverGuard-source-v${VERSION}.zip`,
  static: `SilverGuard-static-v${VERSION}.zip`,
  evidence: `SilverGuard-evidence-v${VERSION}.zip`,
};
const SOURCE_ENTRIES = [
  '.gitignore', 'README.md', 'PACKAGE-INFO.txt', 'TESTING-GUIDE.txt', 'eslint.config.js',
  'index.html', 'package.json', 'package-lock.json', 'playwright.config.ts', 'playwright.extracted.config.ts', 'tsconfig.json',
  'vite.config.ts', 'docs', 'public', 'scripts', 'src', 'tests',
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'release', 'test-results', 'playwright-report', '.silverguard-packaging-backup']);

mkdirSync(RELEASE, { recursive: true });
mkdirSync(EVIDENCE_INPUT, { recursive: true });
mkdirSync(VERIFICATION, { recursive: true });

function walk(root, current = root, output = []) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const absolute = join(current, entry.name);
    if (entry.isDirectory()) walk(root, absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }
  return output.sort((a, b) => relative(root, a).localeCompare(relative(root, b)));
}

function archivePath(root, file) {
  return relative(root, file).replaceAll('\\', '/');
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTimestamp(date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: day };
}

function createZip(output, entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { time, date } = dosTimestamp();
  for (const entry of entries) {
    const name = Buffer.from(entry.archivePath, 'utf8');
    const data = readFileSync(entry.file);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(output, Buffer.concat([...localParts, centralDirectory, end]));
}

function verifyZip(zipFile) {
  const bytes = readFileSync(zipFile);
  let end = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index -= 1) {
    if (bytes.readUInt32LE(index) === 0x06054b50) { end = index; break; }
  }
  if (end < 0) throw new Error(`${zipFile}: ZIP end record missing`);
  const count = bytes.readUInt16LE(end + 10);
  const centralSize = bytes.readUInt32LE(end + 12);
  const centralOffset = bytes.readUInt32LE(end + 16);
  if (centralOffset + centralSize !== end) throw new Error(`${zipFile}: invalid central directory bounds`);
  const names = [];
  let cursor = centralOffset;
  for (let index = 0; index < count; index += 1) {
    if (bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error(`${zipFile}: invalid central entry`);
    const flags = bytes.readUInt16LE(cursor + 8);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const localOffset = bytes.readUInt32LE(cursor + 42);
    const name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    if (!(flags & 0x0800)) throw new Error(`${zipFile}: entry is not UTF-8 flagged: ${name}`);
    if (!name || name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw new Error(`${zipFile}: unsafe path: ${name}`);
    if (name.split('/').some((part) => part === '..' || part === '.' || part === '')) throw new Error(`${zipFile}: traversal or empty path: ${name}`);
    if (names.includes(name)) throw new Error(`${zipFile}: duplicate entry: ${name}`);
    if (bytes.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`${zipFile}: invalid local header: ${name}`);
    names.push(name);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  if (cursor !== end) throw new Error(`${zipFile}: central directory size mismatch`);
  return { entryCount: count, entries: names, utf8: true, portablePaths: true };
}

function extractFresh(zipFile, label) {
  const destination = join(VERIFICATION, `${label}-${Date.now()}`);
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });
  const command = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipFile.replaceAll("'", "''")}', '${destination.replaceAll("'", "''")}')`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Extraction failed: ${result.stderr || result.stdout || result.error}`);
  return destination;
}

function verifyExtraction(kind, zipFile, entries) {
  const metadata = verifyZip(zipFile);
  const extracted = extractFresh(zipFile, kind);
  const extractedFiles = walk(extracted);
  const expected = new Map(entries.map((entry) => [entry.archivePath, sha256(entry.file)]));
  const actual = new Map(extractedFiles.map((file) => [archivePath(extracted, file), sha256(file)]));
  if (expected.size !== actual.size) throw new Error(`${kind}: extracted file count differs`);
  for (const [name, hash] of expected) {
    if (actual.get(name) !== hash) throw new Error(`${kind}: extracted hash differs: ${name}`);
  }
  const referencedAssets = [];
  if (kind === 'static') {
    const html = readFileSync(join(extracted, 'index.html'), 'utf8');
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const reference = match[1];
      if (/^(?:https?:|data:|#)/.test(reference)) continue;
      const clean = reference.replace(/^(?:\.\/|\/)+/, '').split(/[?#]/)[0];
      if (!clean) continue;
      if (!actual.has(clean)) throw new Error(`static: referenced asset missing after extraction: ${reference}`);
      referencedAssets.push(clean);
    }
    if (!referencedAssets.some((name) => name.endsWith('.js')) || !referencedAssets.some((name) => name.endsWith('.css'))) {
      throw new Error('static: index.html does not reference both JS and CSS');
    }
  }
  return {
    package: basename(zipFile),
    sha256: sha256(zipFile),
    bytes: statSync(zipFile).size,
    ...metadata,
    extractedDirectory: extracted,
    extractedFileCount: actual.size,
    extractedHashesMatch: true,
    referencedAssets: [...new Set(referencedAssets)],
    verifiedAt: new Date().toISOString(),
  };
}

function packageKind(kind) {
  if (kind === 'evidence') {
    rmSync(join(EVIDENCE_INPUT, 'evidence-package-verification.json'), { force: true });
    const prior = ['source', 'static'].map((item) => JSON.parse(readFileSync(join(VERIFICATION, `${item}-verification.json`), 'utf8')));
    const provisional = prior.map((result) => `${result.sha256}  ${result.package}`).join('\n');
    writeFileSync(join(EVIDENCE_INPUT, 'PACKAGE-SHA256SUMS.txt'), `${provisional}\n# Evidence ZIP hash is recorded in the external final PACKAGE-SHA256SUMS.txt to avoid self-reference.\n`);
  }
  const root = kind === 'static' ? join(ROOT, 'dist') : kind === 'source' ? ROOT : EVIDENCE_INPUT;
  const files = kind === 'source'
    ? SOURCE_ENTRIES.flatMap((entry) => {
        const absolute = join(ROOT, entry);
        return statSync(absolute).isDirectory() ? walk(absolute) : [absolute];
      })
    : walk(root);
  const entries = files.map((file) => ({ file, archivePath: kind === 'source' ? archivePath(ROOT, file) : archivePath(root, file) }));
  if (kind === 'static' && !entries.some((entry) => entry.archivePath === 'index.html')) throw new Error('dist/index.html missing');
  const zipFile = join(RELEASE, ZIP_NAMES[kind]);
  createZip(zipFile, entries);
  const result = verifyExtraction(kind, zipFile, entries);
  writeFileSync(join(VERIFICATION, `${kind}-verification.json`), `${JSON.stringify(result, null, 2)}\n`);
  writeFileSync(join(EVIDENCE_INPUT, `${kind}-package-verification.json`), `${JSON.stringify(result, null, 2)}\n`);
  if (kind === 'source') {
    const manifest = entries.map((entry) => `${sha256(entry.file)}  ${entry.archivePath}`).sort((a, b) => a.localeCompare(b)).join('\n');
    writeFileSync(join(RELEASE, 'SOURCE-SHA256SUMS.txt'), `${manifest}\n`);
    writeFileSync(join(EVIDENCE_INPUT, 'SOURCE-SHA256SUMS.txt'), `${manifest}\n`);
  }
  if (kind === 'static') copyFileSync(join(ROOT, 'dist', 'SHA256SUMS.txt'), join(EVIDENCE_INPUT, 'STATIC-SHA256SUMS.txt'));
  console.log(`${kind}: ${entries.length} entries, UTF-8 portable paths, extracted hashes match`);
  return result;
}

const requested = process.argv[2] ?? 'all';
if (requested === 'finalize') {
  const results = ['source', 'static', 'evidence'].map((kind) => JSON.parse(readFileSync(join(VERIFICATION, `${kind}-verification.json`), 'utf8')));
  const manifest = results.map((result) => `${result.sha256}  ${result.package}`).join('\n');
  writeFileSync(join(RELEASE, 'PACKAGE-SHA256SUMS.txt'), `${manifest}\n`);
  writeFileSync(join(EVIDENCE_INPUT, 'PACKAGE-SHA256SUMS.txt'), `${manifest}\n`);
  console.log('Final package checksum manifest written');
  process.exit(0);
}
const kinds = requested === 'all' ? ['source', 'static', 'evidence'] : [requested];
if (kinds.some((kind) => !ZIP_NAMES[kind])) throw new Error(`Unknown package kind: ${requested}`);
const results = kinds.map(packageKind);
if (requested === 'all') {
  const manifest = results.map((result) => `${result.sha256}  ${result.package}`).join('\n');
  writeFileSync(join(RELEASE, 'PACKAGE-SHA256SUMS.txt'), `${manifest}\n`);
  writeFileSync(join(EVIDENCE_INPUT, 'PACKAGE-SHA256SUMS.txt'), `${manifest}\n`);
}
