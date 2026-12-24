import { describe, expect, it } from 'vitest';

import { Injector, wantedLinks, type InventoryContext, type LinkInventories } from '../../src/capture/injector';
import type { NoteCache } from '../../src/core/cache';

const note = (resolved: string[], unresolved: string[] = []): NoteCache => ({
  mtime: 1,
  blocks: { k: { key: 'k', kind: 'plain', resolved, unresolved, computedAt: 0 } },
});
const context = (files: string[]): InventoryContext => ({
  exists: (path) => files.includes(path),
  resolve: (text) => files.find((file) => file === `${text}.md`) ?? null,
});

describe('wantedLinks', () => {
  it('leaves out what does not exist and resolves what has appeared', () => {
    const cache = new Map([
      ['a.md', note(['b.md', 'gone.md'], ['new', 'never'])],
      ['deleted.md', note(['b.md'])],
    ]);

    expect(wantedLinks(cache, context(['a.md', 'b.md', 'new.md']))).toEqual({
      resolved: { 'a.md': { 'b.md': 1, 'new.md': 1 } },
      unresolved: { 'a.md': { never: 1 } },
    });
  });
});

describe('Injector', () => {
  const cache = new Map([['a.md', note(['b.md'], ['never'])]]);
  const world = context(['a.md', 'b.md', 'c.md']);
  const inventories = (): LinkInventories => ({ resolvedLinks: { 'a.md': { 'c.md': 1 } }, unresolvedLinks: {} });

  it('restores the original inventories when removed', () => {
    const target = inventories();
    const injector = new Injector();

    injector.apply(target, cache, world);
    expect(target).toEqual({ resolvedLinks: { 'a.md': { 'c.md': 1, 'b.md': 1 } }, unresolvedLinks: { 'a.md': { never: 1 } } });
    injector.remove(target);

    expect(target).toEqual(inventories());
  });

  it('reports a change only when a reader would see one', () => {
    const target = inventories();
    const injector = new Injector();

    expect(injector.apply(target, cache, world)).toBe(true);
    expect(injector.apply(target, cache, world)).toBe(false);
    target.resolvedLinks['a.md'] = { 'c.md': 1 };
    expect(injector.apply(target, cache, world)).toBe(true);
  });
});
