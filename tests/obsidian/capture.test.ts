import type { App, Plugin } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SETTINGS, type Settings } from '../../src/core/settings';
import { Capture } from '../../src/obsidian/capture';
import { TFile } from '../stubs/obsidian';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup(settings: Settings = { ...DEFAULT_SETTINGS }, installed = true) {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('activeDocument', { visibilityState: 'visible' });
  const note = Object.assign(new TFile(), { path: 'a.md', extension: 'md', stat: { mtime: 1 } });
  const write = vi.fn(async () => undefined);
  const cachedRead = vi.fn(async () => '');
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const on = (name: string, handler: (...args: unknown[]) => void) => void handlers.set(name, handler);
  const getFirstLinkpathDest = vi.fn<(linkpath: string, source: string) => unknown>(() => null);
  const dataview = { api: { execute: vi.fn(), executeJs: vi.fn() }, index: { initialized: false } };
  const app = {
    plugins: { plugins: (installed ? { dataview } : {}) as { dataview?: typeof dataview } },
    vault: { adapter: { exists: async () => false, write }, getMarkdownFiles: () => [], getAbstractFileByPath: () => note, cachedRead, on },
    workspace: { onLayoutReady: (ready: () => void) => ready(), on },
    metadataCache: { on, getFirstLinkpathDest },
  };
  const plugin = { manifest: { dir: 'p' }, registerEvent: () => undefined, registerDomEvent: () => undefined };
  const capture = new Capture(app as unknown as App, plugin as unknown as Plugin, () => settings);
  await capture.load();
  const enableDataview = () => {
    dataview.index.initialized = true;
    app.plugins.plugins.dataview = dataview;
  };
  return { capture, note, write, cachedRead, handlers, dataview, getFirstLinkpathDest, enableDataview };
}

describe('Capture', () => {
  // A block run on a partial index would replace the known links with a partial list.
  it('reads no note before Dataview has indexed the vault', async () => {
    const { note, cachedRead, handlers, dataview } = await setup();

    handlers.get('file-open')?.(note);
    await vi.advanceTimersByTimeAsync(10);
    expect(cachedRead).not.toHaveBeenCalled();

    dataview.index.initialized = true;
    handlers.get('dataview:index-ready')?.();
    await vi.advanceTimersByTimeAsync(10);
    expect(cachedRead).toHaveBeenCalled();
  });

  it('reads no excluded note, and follows a change of the settings', async () => {
    const settings = { ...DEFAULT_SETTINGS, excluded: ['a.md'] };
    const { capture, note, cachedRead, handlers, dataview } = await setup(settings);
    dataview.index.initialized = true;
    handlers.get('dataview:index-ready')?.();

    handlers.get('file-open')?.(note);
    await vi.advanceTimersByTimeAsync(10);
    expect(cachedRead).not.toHaveBeenCalled();

    settings.excluded = [];
    settings.concurrency = 1;
    capture.applySettings();
    handlers.get('file-open')?.(note);
    await vi.advanceTimersByTimeAsync(10);
    expect(capture.engine.concurrency).toBe(1);
    expect(cachedRead).toHaveBeenCalled();
  });

  it('saves the cache even when changes never stop', async () => {
    const { capture, write } = await setup();
    const changed = (capture as unknown as { changed(path: string): void }).changed.bind(capture);

    for (let i = 0; i < 30; i++) {
      changed('a.md');
      await vi.advanceTimersByTimeAsync(1000);
    }

    expect(write).toHaveBeenCalled();
  });

  it('captures every note again after a reload of Dataview, not at each announcement', async () => {
    const { capture, handlers, dataview } = await setup();
    const sweep = vi.spyOn(capture.engine, 'sweep');
    dataview.index.initialized = true;
    handlers.get('dataview:index-ready')?.();
    handlers.get('dataview:index-ready')?.();
    expect(sweep.mock.calls).toEqual([[{}], [{}]]);

    dataview.index = { initialized: true };
    handlers.get('dataview:index-ready')?.();

    expect(sweep).toHaveBeenLastCalledWith({ force: true });
  });

  it('tells the engine about a script deleted or renamed', async () => {
    const { capture, handlers } = await setup();
    const viewChanged = vi.spyOn(capture.engine, 'viewChanged');

    handlers.get('delete')?.({ path: 'v.js' });
    handlers.get('rename')?.({ path: 'b.js' }, 'a.js');

    expect(viewChanged.mock.calls).toEqual([['v.js'], ['a.js'], ['b.js']]);
  });

  it('finds the script of a view the way Dataview does', async () => {
    const { capture, getFirstLinkpathDest, cachedRead } = await setup();
    const script = Object.assign(new TFile(), { path: 'deep/v/view.js' });
    getFirstLinkpathDest.mockImplementation((linkpath) => (linkpath === 'v/view.js' ? script : null));
    cachedRead.mockResolvedValue('code');
    const { readView } = (capture as unknown as { ports(): { readView: (view: string, note: string) => Promise<string | undefined> } }).ports();

    await expect(readView('v', 'notes/a.md')).resolves.toBe('code');
    expect(getFirstLinkpathDest.mock.calls).toEqual([
      ['v.js', 'notes/a.md'],
      ['v/view.js', 'notes/a.md'],
    ]);
  });

  it('computes every note again when Dataview is enabled after the start', async () => {
    const absent = await setup(undefined, false);
    const sweep = vi.spyOn(absent.capture.engine, 'sweep');
    absent.enableDataview();

    absent.handlers.get('dataview:index-ready')?.();

    expect(sweep).toHaveBeenLastCalledWith({ force: true });
  });
});
