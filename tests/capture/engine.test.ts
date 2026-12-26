import { describe, expect, it, vi } from 'vitest';

import { CaptureEngine } from '../../src/capture/engine';
import { HiddenWindowError, type CapturePorts } from '../../src/capture/ports';
import type { NoteCache } from '../../src/core/cache';
import { PRIORITY } from '../../src/core/queue';

const fence = (code: string, language = 'dataview') => `\`\`\`${language}\n${code}\n\`\`\``;

function setup(files: Record<string, string>, concurrency = 2) {
  const state = { now: 1_000_000, visible: true, lastEdit: 0, mtime: new Map<string, number>(), excluded: '', session: {} as object | undefined };
  const timers: (() => void)[] = [];
  const runs: string[] = [];
  const changes: string[] = [];
  /** A block "LINK x" links to x; "FAIL" throws. */
  const render = (code: string) => {
    if (code.includes('FAIL')) throw new Error('boom');
    return { resolved: [...code.matchAll(/LINK (\S+)/g)].map((match) => match[1] ?? ''), unresolved: [] };
  };
  const run = vi.fn<CapturePorts['run']>(async (block, path) => {
    runs.push(path);
    if (!block.views) return render(block.code);
    const scripts: (string | undefined)[] = block.views.map((view) => (view.kind === 'literal' ? files[`${view.path}.js`] : ''));
    if (scripts.includes(undefined)) throw new Error('Dataview: custom view not found');
    return render(scripts.join(' '));
  });
  const ports: CapturePorts = {
    notes: () => Object.keys(files).filter((path) => path.endsWith('.md')).map((path) => ({ path, mtime: state.mtime.get(path) ?? 1 })),
    note: (path) => (files[path] === undefined ? undefined : { path, mtime: state.mtime.get(path) ?? 1 }),
    read: async (path) => files[path] ?? '',
    readView: async (view) => files[`${view}.js`],
    run,
    now: () => state.now,
    isVisible: () => state.visible,
    lastEdit: () => state.lastEdit,
    isExcluded: (path) => state.excluded !== '' && path.startsWith(state.excluded),
    later: (_ms, task) => {
      timers.push(task);
      return () => undefined;
    },
    log: () => undefined,
    session: () => state.session,
  };
  const cache = new Map<string, NoteCache>();
  const engine = new CaptureEngine(ports, cache, (path) => changes.push(path), concurrency);
  const links = (path: string) => Object.values(cache.get(path)?.blocks ?? {}).flatMap((block) => block.resolved);
  return { engine, run, ports, cache, files, state, timers, runs, changes, links };
}

describe('CaptureEngine', () => {
  it('captures the links of every block of every note', async () => {
    const { engine, links, cache } = setup({
      'a.md': `${fence('LINK x.md')}\n${fence('LINK y.md', 'dataviewjs')}`,
      'b.md': 'no block',
    });

    engine.sweep();
    await engine.idle();

    expect(links('a.md')).toEqual(['x.md', 'y.md']);
    expect(cache.has('b.md')).toBe(false);
  });

  it('gives the same result whatever the concurrency', async () => {
    const files = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`n${i}.md`, fence(`LINK t${i}.md`)]));
    const snapshot = async (concurrency: number) => {
      const { engine, links } = setup(files, concurrency);
      engine.sweep();
      await engine.idle();
      return Object.keys(files).map(links);
    };

    expect(await snapshot(6)).toEqual(await snapshot(1));
  });

  it('keeps the known links when a block renders nothing in time, once', async () => {
    const { engine, links, run } = setup({ 'a.md': fence('LINK x.md') });
    engine.sweep();
    await engine.idle();
    const empty = { resolved: [], unresolved: [], empty: true };

    run.mockResolvedValueOnce(empty);
    engine.sweep({ force: true });
    await engine.idle();
    expect(links('a.md')).toEqual(['x.md']);

    run.mockResolvedValue(empty);
    engine.sweep({ force: true });
    await engine.idle();
    expect(links('a.md')).toEqual([]);
  });

  it('runs three notes at once by default, so that no link is lost', async () => {
    const files = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`n${i}.md`, fence(`LINK t${i}.md`)]));
    const { ports, run } = setup(files);
    run.mockImplementation(() => new Promise(() => undefined));

    new CaptureEngine(ports, new Map(), () => undefined).sweep();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(run).toHaveBeenCalledTimes(3);
  });

  it('records where each block is', async () => {
    const { engine, cache } = setup({ 'a.md': `text\n${fence('LINK x.md')}` });

    engine.sweep();
    await engine.idle();

    expect(Object.values(cache.get('a.md')?.blocks ?? {})[0]?.span?.start.line).toBe(1);
  });

  it('does not run a fresh block again', async () => {
    const { engine, runs } = setup({ 'a.md': fence('LINK x.md') });

    engine.sweep();
    await engine.idle();
    engine.sweep();
    engine.request('a.md', PRIORITY.open);
    await engine.idle();

    expect(runs).toEqual(['a.md']);
  });

  it('runs the notes of a view again when the view changes', async () => {
    const { engine, files, links } = setup({ 'a.md': fence('await dv.view("v")', 'dataviewjs'), 'v.js': 'LINK x.md' });
    engine.sweep();
    await engine.idle();

    files['v.js'] = 'LINK y.md';
    engine.viewChanged('v.js');
    await engine.idle();

    expect(links('a.md')).toEqual(['y.md']);
  });

  it('flags a missing view and keeps the last links', async () => {
    const { engine, files, cache, links, state } = setup({ 'a.md': fence('await dv.view("v")', 'dataviewjs'), 'v.js': 'LINK x.md' });
    engine.sweep();
    await engine.idle();

    delete files['v.js'];
    state.now += 1;
    engine.viewChanged('v.js');
    await engine.idle();

    expect(Object.values(cache.get('a.md')?.blocks ?? {})[0]?.error).toContain('view not found');
    // The key changed with the view, so the former result is not reachable any more.
    expect(links('a.md')).toEqual(['x.md']);
  });

  it('keeps the links when a later run of the block fails', async () => {
    const { engine, run, links, cache } = setup({ 'a.md': fence('LINK x.md') });
    engine.sweep();
    await engine.idle();
    run.mockRejectedValueOnce(new Error('boom'));

    engine.sweep({ force: true });
    await engine.idle();

    expect(links('a.md')).toEqual(['x.md']);
    expect(Object.values(cache.get('a.md')?.blocks ?? {})[0]?.error).toContain('boom');
  });

  it('keeps nothing from a run made in a hidden window, and runs it later', async () => {
    const { engine, run, state, cache, links } = setup({ 'a.md': fence('LINK x.md') });
    run.mockImplementationOnce(async () => {
      state.visible = false;
      throw new HiddenWindowError();
    });

    engine.sweep();
    await vi.waitFor(() => expect(engine.pendingCount).toBe(1));
    expect(cache.has('a.md')).toBe(false);

    state.visible = true;
    engine.pump();
    await engine.idle();
    expect(links('a.md')).toEqual(['x.md']);
  });

  it('wakes itself up when typing held the background', async () => {
    const { engine, state, timers, links } = setup({ 'a.md': fence('LINK x.md') });
    state.lastEdit = state.now;

    engine.sweep();
    expect(links('a.md')).toEqual([]);
    state.now += 5000;
    timers.shift()?.();
    await engine.idle();

    expect(links('a.md')).toEqual(['x.md']);
  });

  it('forgets excluded, emptied and deleted notes', async () => {
    const { engine, files, state, cache } = setup({ 'a.md': fence('LINK x.md'), 'b.md': fence('LINK x.md'), 'private/c.md': fence('LINK x.md') });
    engine.sweep();
    await engine.idle();

    files['a.md'] = 'emptied';
    state.mtime.set('a.md', 2);
    engine.request('a.md', PRIORITY.modified);
    delete files['b.md'];
    engine.remove('b.md');
    state.excluded = 'private/';
    engine.sweep();
    await engine.idle();

    expect([...cache.keys()]).toEqual([]);
  });

  it('keeps nothing from a note excluded while it was running', async () => {
    const { engine, run, state, cache } = setup({ 'private/a.md': fence('LINK x.md') });
    run.mockImplementationOnce(async () => {
      state.excluded = 'private/';
      engine.sweep();
      return { resolved: ['x.md'], unresolved: [] };
    });

    engine.sweep();
    await engine.idle();

    expect([...cache.keys()]).toEqual([]);
  });

  it('follows a renamed note and a renamed target', async () => {
    const { engine, files, links } = setup({ 'a.md': fence('LINK t.md') });
    engine.sweep();
    await engine.idle();

    files['b.md'] = files['a.md'] ?? '';
    delete files['a.md'];
    engine.rename('a.md', 'b.md');
    await engine.idle();
    expect(links('a.md')).toEqual([]);
    expect(links('b.md')).toEqual(['t.md']);

    files['b.md'] = fence('LINK u.md');
    engine.rename('t.md', 'u.md');
    await engine.idle();
    expect(links('b.md')).toEqual(['u.md']);
  });

  it('takes no job while Dataview is not ready, and resumes by itself', async () => {
    const { engine, state, timers, runs, links } = setup({ 'a.md': fence('LINK x.md') });
    state.session = undefined;

    engine.sweep();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runs).toEqual([]);
    state.session = {};
    timers.shift()?.();
    await engine.idle();

    expect(links('a.md')).toEqual(['x.md']);
  });

  it('runs a note again when Dataview was reloaded while it ran', async () => {
    const { engine, run, state, links } = setup({ 'a.md': fence('LINK x.md') });
    run.mockImplementationOnce(async () => {
      state.session = {};
      return { resolved: ['partial.md'], unresolved: [] };
    });

    engine.sweep();
    await engine.idle();

    expect(run).toHaveBeenCalledTimes(2);
    expect(links('a.md')).toEqual(['x.md']);
  });

  it('keeps nothing from a run cut by Dataview being disabled', async () => {
    const { engine, run, state, cache } = setup({ 'a.md': fence('LINK x.md') });
    run.mockImplementationOnce(async () => {
      state.session = undefined;
      throw new Error('Dataview is not available');
    });

    engine.sweep();
    await vi.waitFor(() => expect(engine.pendingCount).toBe(1));

    expect(cache.has('a.md')).toBe(false);
  });

  it('follows every view a block calls', async () => {
    const code = 'await dv.view("v")\nawait dv.view("w")';
    const { engine, files, links } = setup({ 'a.md': fence(code, 'dataviewjs'), 'v.js': 'LINK x.md', 'w.js': 'LINK y.md' });
    engine.sweep();
    await engine.idle();

    files['w.js'] = 'LINK z.md';
    engine.viewChanged('w.js');
    await engine.idle();

    expect(links('a.md')).toEqual(['x.md', 'z.md']);
  });

  // Dataview resolves a view like a link: the file may sit deeper, with another case.
  it.each(['scripts/V.js', 'scripts/v/view.js'])('knows that %s may be the view a block calls', async (file) => {
    const { engine, files, links } = setup({ 'a.md': fence('await dv.view("v")', 'dataviewjs'), 'v.js': 'LINK x.md' });
    engine.sweep();
    await engine.idle();

    files['v.js'] = 'LINK y.md';
    engine.viewChanged(file);
    await engine.idle();

    expect(links('a.md')).toEqual(['y.md']);
  });

  it('keeps one entry for each of two identical blocks of a note', async () => {
    const { engine, cache, runs } = setup({ 'a.md': `${fence('LINK x.md')}\n\n${fence('LINK x.md')}` });

    engine.sweep();
    await engine.idle();
    engine.request('a.md', PRIORITY.open);
    await engine.idle();

    expect(Object.values(cache.get('a.md')?.blocks ?? {}).map((block) => block.span?.start.line)).toEqual([0, 4]);
    expect(runs).toHaveLength(2);
  });

  it('runs no further block of a note excluded while it was running', async () => {
    const { engine, run, state } = setup({ 'private/a.md': `${fence('LINK x.md')}\n${fence('LINK y.md')}` });
    run.mockImplementationOnce(async () => {
      state.excluded = 'private/';
      return { resolved: ['x.md'], unresolved: [] };
    });

    engine.sweep();
    await engine.idle();

    expect(run).toHaveBeenCalledTimes(1);
  });
});
