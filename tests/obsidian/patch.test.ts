import { describe, expect, it, vi } from 'vitest';

import { patchMetadataLookups } from '../../src/obsidian/patch';

class Cache {
  getFileCache(file: { path: string }): object | null {
    return { of: file.path };
  }

  getCache(path: string): object | null {
    return path === 'none' ? null : { of: path };
  }
}

const decorate = (path: string, metadata: object) => ({ ...metadata, added: path });

describe('patchMetadataLookups', () => {
  it('decorates both lookups and restores the originals', () => {
    const cache = new Cache();
    const undo = patchMetadataLookups(cache, decorate);

    expect(cache.getFileCache({ path: 'a' })).toEqual({ of: 'a', added: 'a' });
    expect(cache.getCache('b')).toEqual({ of: 'b', added: 'b' });
    expect(cache.getCache('none')).toBeNull();

    undo?.();
    expect(Object.keys(cache)).toEqual([]);
    expect(cache.getCache('b')).toEqual({ of: 'b' });
  });

  it('returns the original result when the decoration fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cache = new Cache();
    patchMetadataLookups(cache, () => {
      throw new Error('boom');
    });

    expect(cache.getCache('b')).toEqual({ of: 'b' });
    vi.restoreAllMocks();
  });

  it('leaves a later wrapper in place and goes silent', () => {
    const cache = new Cache();
    const undo = patchMetadataLookups(cache, decorate);
    const ours = cache.getCache.bind(cache);
    cache.getCache = (path) => ({ ...ours(path), other: true });

    undo?.();

    expect(cache.getCache('b')).toEqual({ of: 'b', other: true });
  });

  it('does nothing when the functions are missing', () => {
    expect(patchMetadataLookups({}, decorate)).toBeUndefined();
  });
});
