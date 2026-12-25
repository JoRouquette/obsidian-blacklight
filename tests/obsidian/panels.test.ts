import { TFile, type App, type Plugin } from 'obsidian';
import { describe, expect, it, vi } from 'vitest';

import type { Capture } from '../../src/obsidian/capture';
import { Panels } from '../../src/obsidian/panels';

const dataview = vi.hoisted(() => ({ ready: true }));

vi.mock('../../src/obsidian/internals', async (original) => ({
  ...(await original<typeof import('../../src/obsidian/internals')>()),
  isDataviewReady: () => dataview.ready,
}));

function setup() {
  const file = new TFile();
  const events: Record<string, () => void> = {};
  const backlink = {
    app: {} as unknown,
    backlinkFile: 'computed' as unknown,
    seen: [] as unknown[],
    recomputeBacklink() {
      this.seen.push(this.app);
    },
    update() {
      this.recomputeBacklink();
    },
    onMetadataChanged: vi.fn(),
  };
  const outgoing = {
    app: {} as unknown,
    outgoingFile: 'computed' as unknown,
    recomputeLinks: vi.fn(),
    update: vi.fn(),
    onFileResolved: vi.fn(),
  };
  const views: Record<string, object[]> = { backlink: [{ backlink }], 'outgoing-link': [], markdown: [{}] };
  const app = {
    metadataCache: {
      getFileCache: () => null,
      getCache: () => null,
      resolvedLinks: {},
      unresolvedLinks: {},
      on: (name: string, callback: () => void) => {
        events[name] = callback;
        return {};
      },
    },
    vault: { getAbstractFileByPath: (path: string) => (path === 'a.md' ? file : null) },
    workspace: {
      onLayoutReady: (ready: () => void) => ready(),
      getLeavesOfType: (type: string) => (views[type] ?? []).map((view) => ({ view })),
      on: (name: string, callback: () => void) => {
        events[name] = callback;
        return {};
      },
    },
  };
  backlink.app = app;
  outgoing.app = app;
  const panels = new Panels(app as unknown as App, { registerEvent: () => undefined } as unknown as Plugin, {
    engine: { cache: new Map() },
  } as unknown as Capture);
  return { panels, app, file, backlink, outgoing, views, events };
}

describe('Panels', () => {
  it('computes the open panels again when it installs, with its own view of the app', () => {
    const { panels, app, backlink } = setup();

    panels.load();

    expect(backlink.backlinkFile).toBeNull();
    expect(backlink.seen).toHaveLength(1);
    expect(backlink.seen[0]).not.toBe(app);
    expect(backlink.app).toBe(app);
  });

  it('adopts a panel opened later', () => {
    const { panels, views, outgoing, events } = setup();
    panels.load();
    views['outgoing-link'] = [{ outgoingLink: outgoing }];

    events['layout-change']?.();

    expect(outgoing.outgoingFile).toBeNull();
    expect(outgoing.update).toHaveBeenCalled();
  });

  it('tells the panels which notes have new links', () => {
    const { panels, views, outgoing, backlink, file } = setup();
    views['outgoing-link'] = [{ outgoingLink: outgoing }];
    panels.load();

    panels.refresh(['a.md', 'gone.md']);

    expect(backlink.onMetadataChanged.mock.calls).toEqual([[file]]);
    expect(outgoing.onFileResolved.mock.calls).toEqual([[file]]);
  });

  it('stays out of the panels while disabled, and comes back', () => {
    const { panels, backlink } = setup();
    panels.setEnabled(false);
    panels.load();
    expect(panels.state).toBe('off');
    expect(backlink.seen).toHaveLength(0);

    panels.setEnabled(true);

    expect(panels.state).toBe('on');
    expect(backlink.seen).toHaveLength(1);
  });

  it('comes back once Dataview has been reloaded', () => {
    const { panels, events } = setup();
    panels.load();
    panels.setEnabled(false);
    dataview.ready = false;
    panels.setEnabled(true);
    expect(panels.state).toBe('waiting');

    dataview.ready = true;
    events['dataview:index-ready']?.();

    expect(panels.state).toBe('on');
  });

  it('says when the panels cannot be reached', () => {
    const { panels, views } = setup();
    views.backlink = [{ backlink: { app: {}, update: () => undefined, onMetadataChanged: () => undefined } }];
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    panels.load();

    expect(panels.state).toBe('unavailable');
    vi.restoreAllMocks();
  });

  it('gives the panels back as it found them', () => {
    const { panels, app, backlink } = setup();
    panels.load();
    backlink.backlinkFile = 'computed';

    panels.unload();

    expect(backlink.backlinkFile).toBeNull();
    expect(backlink.seen.at(-1)).toBe(app);
    expect(Object.keys(backlink)).toContain('recomputeBacklink');
  });
});
