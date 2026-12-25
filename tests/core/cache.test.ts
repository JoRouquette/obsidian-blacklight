import { describe, expect, it } from 'vitest';

import { cacheKey, cacheSummary, parseCache, serializeCache, withError, withLinks, type NoteCache } from '../../src/core/cache';

const block = { language: 'dataviewjs' as const, code: 'await dv.view("v")' };
const key = (over: Partial<Parameters<typeof cacheKey>[0]> = {}) =>
  cacheKey({ block, kind: 'plain', notePath: 'A.md', viewCode: 'x', ...over });

describe('cacheKey', () => {
  it('changes with the block and with its view', () => {
    expect(key({ block: { ...block, code: 'other' } })).not.toBe(key());
    expect(key({ block: { ...block, language: 'dataview' } })).not.toBe(key());
    expect(key({ viewCode: 'y' })).not.toBe(key());
  });

  it('is shared between notes only when the result does not depend on the note', () => {
    expect(key({ notePath: 'B.md' })).toBe(key());
    for (const kind of ['self', 'time', 'external'] as const) {
      expect(key({ kind, notePath: 'B.md' })).not.toBe(key({ kind }));
    }
  });
});

describe('cached results', () => {
  const ok = withLinks({ key: 'k', kind: 'plain', resolved: ['B.md'], unresolved: ['C'], now: 10 });

  it('keeps the previous links when a run fails', () => {
    expect(withError({ key: 'k', kind: 'plain', previous: ok, message: 'boom', now: 20 })).toEqual({
      ...ok,
      computedAt: 20,
      error: 'boom',
    });
    expect(withError({ key: 'k', kind: 'plain', message: 'boom', now: 20 }).resolved).toEqual([]);
  });

  it('survives a round trip', () => {
    const notes = new Map<string, NoteCache>([['A.md', { mtime: 1, blocks: { k: ok } }]]);

    expect(parseCache(serializeCache(notes))).toEqual(notes);
  });

  it.each(['', 'not json', '{}', '{"version":0,"notes":{}}', '{"version":2,"notes":null}'])(
    'starts empty on an unusable file: %j',
    (text) => {
      expect(parseCache(text).size).toBe(0);
    },
  );

  it('drops the malformed entries only', () => {
    const text = JSON.stringify({
      version: 2,
      notes: { 'A.md': { mtime: 1, blocks: { k: ok, bad: { resolved: 'no' } } }, 'B.md': { blocks: {} } },
    });

    expect([...parseCache(text)]).toEqual([['A.md', { mtime: 1, blocks: { k: ok } }]]);
  });
});

describe('a cache without block positions', () => {
  it('is computed again', () => {
    const old = JSON.stringify({ version: 1, notes: { 'a.md': { mtime: 1, blocks: {} } } });

    expect(parseCache(old).size).toBe(0);
  });
});

describe('cacheSummary', () => {
  it('counts notes and blocks, and lists the blocks in error', () => {
    const ok = withLinks({ key: 'a', kind: 'plain', resolved: [], unresolved: [], now: 1 });
    const failed = withError({ key: 'b', kind: 'plain', message: 'boom', now: 1 });
    const notes = new Map<string, NoteCache>([
      ['x.md', { mtime: 1, blocks: { a: ok, b: failed } }],
      ['y.md', { mtime: 1, blocks: { a: ok } }],
    ]);

    expect(cacheSummary(notes)).toEqual({ notes: 2, blocks: 3, errors: [{ path: 'x.md', message: 'boom' }] });
  });
});