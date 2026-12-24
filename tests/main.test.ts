import { describe, expect, it, vi } from 'vitest';

import BlacklightPlugin from '../src/main';
import { Plugin } from './stubs/obsidian';

describe('BlacklightPlugin', () => {
  it('loads and unloads without writing anything', async () => {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('activeDocument', {});
    const write = vi.fn();
    const app = {
      vault: { adapter: { exists: async () => false, write } },
      workspace: { onLayoutReady: () => undefined },
      metadataCache: { on: () => ({}), trigger: () => undefined, resolvedLinks: {}, unresolvedLinks: {} },
    };
    const Loadable = BlacklightPlugin as unknown as new (app: unknown, manifest: unknown) => BlacklightPlugin;
    const plugin = new Loadable(app, { dir: 'plugins/blacklight' });

    expect(plugin).toBeInstanceOf(Plugin);
    await plugin.onload();
    plugin.onunload();

    expect(write).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
