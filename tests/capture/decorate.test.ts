import { describe, expect, it } from 'vitest';

import { withCapturedLinks, type DecorationContext } from '../../src/capture/decorate';
import type { NoteCache } from '../../src/core/cache';

const point = { line: 0, col: 0, offset: 0 };
const span = { start: point, end: point };

const note: NoteCache = {
  mtime: 5,
  blocks: { k: { key: 'k', kind: 'plain', resolved: ['b/Twin.md', 'hidden.md'], unresolved: ['never'], computedAt: 0, span } },
};
const context = (over: Partial<DecorationContext> = {}): DecorationContext => ({
  cache: new Map([['a.md', note]]),
  resolvedLinks: { 'a.md': { 'b/Twin.md': 1 } },
  unresolvedLinks: { 'a.md': { never: 1 } },
  resolve: (text) => ({ Twin: 'a/Twin.md', 'b/Twin': 'b/Twin.md' })[text] ?? null,
  mtime: () => 5,
  ...over,
});
const links = (metadata: { links?: { link: string }[] }, over: Partial<DecorationContext> = {}) =>
  withCapturedLinks('a.md', metadata, context(over)).links?.map((link) => link.link);

describe('withCapturedLinks', () => {
  it('adds what the inventories show, with a path for a homonym', () => {
    expect(links({})).toEqual(['b/Twin', 'never']);
  });

  it('keeps the native links and does not double them', () => {
    expect(links({ links: [{ link: 'b/Twin' }] })).toEqual(['b/Twin', 'never']);
  });

  it('leaves the metadata alone when there is nothing to add', () => {
    const metadata = {};

    expect(withCapturedLinks('other.md', metadata, context())).toBe(metadata);
    expect(withCapturedLinks('a.md', metadata, context({ resolvedLinks: {}, unresolvedLinks: {} }))).toBe(metadata);
  });

  it('leaves alone a note modified since its capture', () => {
    expect(links({}, { mtime: () => 6 })).toBeUndefined();
  });

  it('never modifies the metadata it receives', () => {
    const metadata = { links: [{ link: 'x' }] };

    withCapturedLinks('a.md', metadata, context());

    expect(metadata.links).toEqual([{ link: 'x' }]);
  });
});
