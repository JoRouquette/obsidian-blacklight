import { describe, expect, it, vi } from 'vitest';

import BlacklightPlugin from '../src/main';
import { Plugin } from './stubs/obsidian';

describe('BlacklightPlugin', () => {
  it('installs nothing when unloaded before the cache is read', async () => {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('activeDocument', {});
    let answer: (found: boolean) => void = () => undefined;
    const app = {
      vault: { adapter: { exists: () => new Promise<boolean>((resolve) => (answer = resolve)), write: vi.fn() } },
      workspace: { onLayoutReady: () => undefined },
      metadataCache: { on: () => ({}), trigger: () => undefined, resolvedLinks: {}, unresolvedLinks: {} },
    };
    const Loadable = BlacklightPlugin as unknown as new (app: unknown, manifest: unknown) => BlacklightPlugin;
    const plugin = new Loadable(app, { dir: 'plugins/blacklight' });

    const loading = plugin.onload();
    // The settings are read: the cache is being read.
    await new Promise((resolve) => setTimeout(resolve, 0));
    plugin.onunload();
    answer(false);
    await loading;

    expect(plugin.injection).toBeUndefined();
    expect(plugin.panels).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('applies a change of settings, then keeps it', async () => {
    const Loadable = BlacklightPlugin as unknown as new (app: unknown, manifest: unknown) => BlacklightPlugin;
    const plugin = new Loadable({}, {});
    const setEnabled = vi.fn();
    const applySettings = vi.fn();
    plugin.panels = { setEnabled } as unknown as BlacklightPlugin['panels'];
    plugin.capture = { applySettings } as unknown as BlacklightPlugin['capture'];
    const saveData = vi.spyOn(plugin, 'saveData');

    await plugin.updateSettings({ panels: false, concurrency: 9, excluded: ['Daily'] });

    expect(plugin.settings).toMatchObject({ panels: false, concurrency: 3, excluded: ['Daily'] });
    expect(setEnabled).toHaveBeenCalledWith(false);
    expect(applySettings).toHaveBeenCalled();
    expect(saveData).toHaveBeenCalledWith(plugin.settings);
  });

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
