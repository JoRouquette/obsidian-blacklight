import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../scripts/sync-version.mjs', import.meta.url));

let root: string;

const write = (name: string, value: unknown) => writeFileSync(join(root, name), JSON.stringify(value, null, 2) + '\n');
const read = (name: string): unknown => JSON.parse(readFileSync(join(root, name), 'utf8'));
const run = (version?: string) =>
  execFileSync(process.execPath, [SCRIPT], { cwd: root, env: { ...process.env, RELEASE_VERSION: version }, stdio: 'pipe' });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sync-version-'));
  write('package.json', { name: 'p', version: '0.0.0' });
  write('manifest.json', { id: 'p', version: '0.0.0', minAppVersion: '1.16.2' });
  write('versions.json', { '0.0.0': '1.16.2' });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('sync-version', () => {
  it('writes the version in the package and the manifest, and adds it to versions.json', () => {
    run('1.0.0');

    expect(read('package.json')).toEqual({ name: 'p', version: '1.0.0' });
    expect(read('manifest.json')).toEqual({ id: 'p', version: '1.0.0', minAppVersion: '1.16.2' });
    expect(read('versions.json')).toEqual({ '0.0.0': '1.16.2', '1.0.0': '1.16.2' });
  });

  it('fails without a version and leaves the files', () => {
    expect(() => run()).toThrow(/RELEASE_VERSION/);
    expect(read('manifest.json')).toMatchObject({ version: '0.0.0' });
  });

  it('fails when the manifest has no minAppVersion, before writing anything', () => {
    write('manifest.json', { id: 'p', version: '0.0.0' });

    expect(() => run('1.0.0')).toThrow(/minAppVersion/);
    expect(read('package.json')).toMatchObject({ version: '0.0.0' });
  });
});
