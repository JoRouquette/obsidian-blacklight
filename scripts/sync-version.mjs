// Writes the released version in package.json, manifest.json and versions.json.
import { readFileSync, writeFileSync } from 'node:fs';

const next = process.env.RELEASE_VERSION;
if (!next) throw new Error('RELEASE_VERSION is missing');

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

// Everything is read and checked before the first write.
const pkg = read('package.json');
const manifest = read('manifest.json');
const versions = read('versions.json');
if (!manifest.minAppVersion) throw new Error('minAppVersion is missing in manifest.json');

write('package.json', { ...pkg, version: next });
write('manifest.json', { ...manifest, version: next });
// The Obsidian version each release needs.
write('versions.json', { ...versions, [next]: manifest.minAppVersion });
