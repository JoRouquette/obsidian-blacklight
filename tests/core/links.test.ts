import { describe, expect, it } from 'vitest';

import { buildSyntheticLinks, type LinkResolver } from '../../src/core/links';

const position = {
  start: { line: 0, col: 0, offset: 0 },
  end: { line: 2, col: 3, offset: 20 },
};

/** Two notes share the name "Twin"; the short name resolves to the one in "a". */
const resolve: LinkResolver = (linkpath) => {
  const known: Record<string, string> = {
    Twin: 'a/Twin.md',
    'a/Twin': 'a/Twin.md',
    'b/Twin': 'b/Twin.md',
    Solo: 'Solo.md',
    'photo.png': 'files/photo.png',
  };
  return known[linkpath] ?? null;
};

const build = (resolved: string[], unresolved: string[] = [], native: string[] = []) =>
  buildSyntheticLinks({
    sourcePath: 'Source.md',
    blocks: [{ resolved, unresolved, position }],
    nativeLinks: native,
    resolve,
  }).map((link) => link.link);

describe('buildSyntheticLinks', () => {
  it('uses the short name when it designates the target', () => {
    expect(build(['Solo.md'])).toEqual(['Solo']);
  });

  it('carries the path when the short name designates another note', () => {
    expect(build(['b/Twin.md'])).toEqual(['b/Twin']);
  });

  it('keeps the extension of an attachment', () => {
    expect(build(['files/photo.png'])).toEqual(['photo.png']);
  });

  it('keeps an unresolved target as written', () => {
    expect(build([], ['Missing'])).toEqual(['Missing']);
  });

  it('adds nothing for a target already written in the note', () => {
    expect(build(['Solo.md'], ['Missing'], ['Solo|alias', 'Missing#part'])).toEqual([]);
  });

  it('compares native links by target, not by text', () => {
    expect(build(['b/Twin.md'], [], ['Twin'])).toEqual(['b/Twin']);
    expect(build(['a/Twin.md'], [], ['a/Twin'])).toEqual([]);
  });

  it('gives each link the position of its block', () => {
    const [link] = buildSyntheticLinks({
      sourcePath: 'Source.md',
      blocks: [{ resolved: ['b/Twin.md'], unresolved: [], position }],
      nativeLinks: [],
      resolve,
    });

    expect(link).toEqual({ link: 'b/Twin', original: '[[b/Twin]]', displayText: 'Twin', position });
  });
});
