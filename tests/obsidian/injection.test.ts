import type { App, Plugin } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Capture } from '../../src/obsidian/capture';
import { Injection } from '../../src/obsidian/injection';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Injection', () => {
  // During a sweep the changes follow each other faster than the delay.
  it('applies even when changes never stop', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const app = {
      metadataCache: { on: () => ({}), trigger: () => undefined, resolvedLinks: {}, unresolvedLinks: {} },
      vault: { getAbstractFileByPath: () => null },
      workspace: { onLayoutReady: () => undefined },
    };
    let changed: (path: string) => void = () => undefined;
    const capture = { onChange: (listener: (path: string) => void) => (changed = listener), engine: { cache: new Map() } };
    const injection = new Injection(app as unknown as App, { registerEvent: () => undefined } as unknown as Plugin, capture as unknown as Capture);
    const told = vi.fn();
    injection.onApplied(told);
    injection.load();

    for (let i = 0; i < 30; i++) {
      changed(`${i}.md`);
      await vi.advanceTimersByTimeAsync(100);
    }

    expect(told).toHaveBeenCalled();
  });

  // A cache read from disk is injected without any capture: the panels already open must hear of it.
  it('tells which notes it filled at start', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const app = {
      metadataCache: { on: () => ({}), trigger: () => undefined, resolvedLinks: {}, unresolvedLinks: {} },
      vault: { getAbstractFileByPath: () => null },
      workspace: { onLayoutReady: (ready: () => void) => ready() },
    };
    const capture = { onChange: () => undefined, engine: { cache: new Map([['a.md', { mtime: 1, blocks: {} }]]) } };
    const injection = new Injection(app as unknown as App, { registerEvent: () => undefined } as unknown as Plugin, capture as unknown as Capture);
    const told = vi.fn();
    injection.onApplied(told);

    injection.load();
    await vi.advanceTimersByTimeAsync(1000);

    expect(told).toHaveBeenCalledWith(['a.md']);
  });

  // A query run on the new index must not read the captured links back.
  it('shields Dataview as soon as it says its index is ready', () => {
    const handlers = new Map<string, () => void>();
    const real = { resolvedLinks: {} };
    const index = { metadataCache: real as object };
    const on = (name: string, handler: () => void) => void handlers.set(name, handler);
    const app = {
      plugins: { plugins: { dataview: { index } } },
      metadataCache: { on, trigger: () => undefined, resolvedLinks: {}, unresolvedLinks: {} },
      workspace: { onLayoutReady: () => undefined },
    };
    const capture = { onChange: () => undefined, engine: { cache: new Map() } };
    const injection = new Injection(app as unknown as App, { registerEvent: () => undefined } as unknown as Plugin, capture as unknown as Capture);

    injection.load();
    handlers.get('dataview:index-ready')?.();

    expect(index.metadataCache).not.toBe(real);
  });
});
