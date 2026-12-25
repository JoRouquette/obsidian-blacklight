import type { App, Plugin } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Capture } from '../../src/obsidian/capture';
import { Injection } from '../../src/obsidian/injection';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Injection', () => {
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
});
