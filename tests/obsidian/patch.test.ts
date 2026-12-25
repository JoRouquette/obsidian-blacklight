import { describe, expect, it, vi } from 'vitest';

import { decoratedApp, useAppDuring } from '../../src/obsidian/patch';

/** Shaped like the metadata cache of Obsidian: its own methods read through `this.getFileCache`. */
class Cache {
  getFileCache(file: { path: string }): object | null {
    return { of: file.path };
  }

  getCache(path: string): object | null {
    return path === 'none' ? null : { of: path };
  }

  iterate(path: string): object | null {
    return this.getFileCache({ path });
  }
}

const decorate = (path: string, metadata: object) => ({ ...metadata, added: path });

describe('decoratedApp', () => {
  it('decorates the lookups made through it, inherited methods included', () => {
    const facade = decoratedApp({ metadataCache: new Cache(), name: 'app' }, decorate);

    expect(facade?.metadataCache.getCache('b')).toEqual({ of: 'b', added: 'b' });
    expect(facade?.metadataCache.iterate('a')).toEqual({ of: 'a', added: 'a' });
    expect(facade?.metadataCache.getCache('none')).toBeNull();
    expect(facade?.name).toBe('app');
  });

  // Note composer, resolveLinks and Dataview all read the real cache.
  it('leaves the real cache as it was', () => {
    const cache = new Cache();
    decoratedApp({ metadataCache: cache }, decorate);

    expect(Object.keys(cache)).toEqual([]);
    expect(cache.getFileCache({ path: 'a' })).toEqual({ of: 'a' });
    expect(cache.iterate('a')).toEqual({ of: 'a' });
  });

  it('returns the original result when the decoration fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const facade = decoratedApp({ metadataCache: new Cache() }, () => {
      throw new Error('boom');
    });

    expect(facade?.metadataCache.getCache('b')).toEqual({ of: 'b' });
    vi.restoreAllMocks();
  });

  it('gives nothing when the functions are missing', () => {
    expect(decoratedApp({ metadataCache: {} }, decorate)).toBeUndefined();
  });
});

class View {
  app = 'real';
  seen: string[] = [];

  compute(): void {
    this.seen.push(this.app);
  }
}

describe('useAppDuring', () => {
  it('lends the app for the duration of the method only', () => {
    const view = new View();
    const undo = useAppDuring(view, 'compute', 'facade');

    view.compute();
    expect(view.seen).toEqual(['facade']);
    expect(view.app).toBe('real');

    undo?.();
    view.compute();
    expect(view.seen).toEqual(['facade', 'real']);
    expect(Object.keys(view)).not.toContain('compute');
  });

  it('leaves a later wrapper in place and goes silent', () => {
    const view = new View();
    const undo = useAppDuring(view, 'compute', 'facade');
    const ours = view.compute.bind(view);
    view.compute = () => ours();

    undo?.();
    view.compute();

    expect(view.seen).toEqual(['real']);
  });

  it('gives nothing when the method is missing', () => {
    expect(useAppDuring(new View(), 'absent', 'facade')).toBeUndefined();
  });
});
