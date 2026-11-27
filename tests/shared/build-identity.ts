import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';

export interface BuildInfo {
  appVersion: string;
  commit: string;
  commitTime: string;
  buildId: string;
  builtAt: string;
  contentVersion: string;
  schemaVersion: number;
  dirty: boolean;
}

export async function assertBuildIdentity(request: APIRequestContext) {
  const expectedPath = resolve(process.env.SILVERGUARD_EXPECTED_BUILD_INFO ?? 'dist/build-info.json');
  const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as BuildInfo;
  const response = await request.get('/build-info.json');
  expect(response.status(), 'build-info.json must be publicly readable from the tested artifact').toBe(200);
  const actual = await response.json() as BuildInfo;

  for (const field of ['appVersion', 'commit', 'buildId', 'contentVersion', 'schemaVersion'] as const) {
    expect(actual[field], `build-info.json field ${field} must match the expected final build`).toBe(expected[field]);
  }
  expect(actual.dirty, 'the tested build must have dirty=false').toBe(false);

  const expectedSumsPath = resolve(process.env.SILVERGUARD_EXPECTED_STATIC_SUMS ?? 'dist/SHA256SUMS.txt');
  const expectedSums = readFileSync(expectedSumsPath, 'utf8').trim();
  const sumsResponse = await request.get('/SHA256SUMS.txt');
  expect(sumsResponse.status(), 'SHA256SUMS.txt must be readable from the tested artifact').toBe(200);
  const actualSums = (await sumsResponse.text()).trim();
  expect(actualSums, 'served static hash manifest must match the expected final manifest').toBe(expectedSums);

  const verified: string[] = [];
  for (const line of actualSums.split(/\r?\n/).filter(Boolean)) {
    const match = line.match(/^([a-f0-9]{64}) {2}(.+)$/);
    if (!match) throw new Error(`Invalid SHA256SUMS entry: ${line}`);
    const [, expectedHash, file] = match;
    const asset = await request.get(`/${file}`);
    expect(asset.status(), `static asset must be readable: ${file}`).toBe(200);
    const actualHash = createHash('sha256').update(await asset.body()).digest('hex');
    expect(actualHash, `static asset hash must match: ${file}`).toBe(expectedHash);
    verified.push(file);
  }

  console.log(`Expected build: ${JSON.stringify(expected)}`);
  console.log(`Actual build: ${JSON.stringify(actual)}`);
  console.log(`Verified static assets: ${verified.join(', ')}`);
  return { expected, actual, verified };
}
