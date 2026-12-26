import { describe, expect, it, vi } from 'vitest';

import { HiddenWindowError } from '../../src/capture/ports';
import type { Block } from '../../src/core/types';
import { runBlock, type RenderHost } from '../../src/obsidian/runner';

const point = { line: 0, col: 0, offset: 0 };
const block: Block = { language: 'dataview', code: 'LIST', start: point, end: point };

function setup({ anchors = [] as string[], error = '', childNodes = [{}] as unknown[] } = {}) {
  const close = vi.fn();
  const container = {
    textContent: error,
    childNodes,
    querySelector: () => null,
    querySelectorAll: () => anchors.map((href) => ({ getAttribute: (name: string) => (name === 'data-href' ? href : null) })),
  } as unknown as HTMLElement;
  const state = { visible: true, epoch: 0 };
  const api = { execute: vi.fn(), executeJs: vi.fn() };
  const host: RenderHost = {
    dataview: () => api,
    open: () => ({ container, component: {}, close }),
    settle: async () => undefined,
    isVisible: () => state.visible,
    hiddenEpoch: () => state.epoch,
    resolve: (linkpath) => (linkpath === 'Known' ? 'dir/Known.md' : null),
    timeout: () => ({ done: new Promise<never>(() => undefined), cancel: () => undefined }),
  };
  return { host, api, state, close };
}

describe('runBlock', () => {
  it('returns each target once, resolved or not', async () => {
    const { host, close } = setup({ anchors: ['Known', 'Known#part', 'Missing|alias', ''] });

    await expect(runBlock(host, block, 'a.md')).resolves.toEqual({ resolved: ['dir/Known.md'], unresolved: ['Missing'] });
    expect(close).toHaveBeenCalled();
  });

  it('says when nothing was rendered in time', async () => {
    const { host } = setup({ childNodes: [] });

    await expect(runBlock(host, block, 'a.md')).resolves.toEqual({ resolved: [], unresolved: [], empty: true });
  });

  // Dataview writes "Dataview: No results to show for list query." when a query matches nothing.
  it('takes an empty result for a result, not for an error', async () => {
    const { host } = setup({ error: 'Dataview: No results to show for list query.' });
    const container = host.open().container;
    container.querySelector = ((selector: string) => (selector === '.dataview-error-box' ? {} : null));

    await expect(runBlock(host, block, 'a.md')).resolves.toEqual({ resolved: [], unresolved: [] });
  });

  it('uses the function that matches the language', async () => {
    const { host, api } = setup();

    await runBlock(host, { ...block, language: 'dataviewjs' }, 'a.md');

    expect(api.executeJs).toHaveBeenCalledWith('LIST', expect.anything(), expect.anything(), 'a.md');
    expect(api.execute).not.toHaveBeenCalled();
  });

  it('turns an error written by Dataview into a failure', async () => {
    const { host, close } = setup({ error: 'Evaluation Error: nope' });

    await expect(runBlock(host, block, 'a.md')).rejects.toThrow('nope');
    expect(close).toHaveBeenCalled();
  });

  it('refuses to run in a hidden window', async () => {
    const { host, state, api } = setup();
    state.visible = false;

    await expect(runBlock(host, block, 'a.md')).rejects.toThrow(HiddenWindowError);
    expect(api.execute).not.toHaveBeenCalled();
  });

  it('rejects a result rendered while the window went hidden', async () => {
    const { host, state } = setup({ anchors: ['Known'] });
    host.settle = async () => void state.epoch++;

    await expect(runBlock(host, block, 'a.md')).rejects.toThrow(HiddenWindowError);
  });

  // A calendar without a date to show writes this as an error.
  it('takes an empty calendar for a result, not for an error', async () => {
    const { host } = setup();
    const container = host.open().container;
    const node = { textContent: 'Dataview: Query returned 0 results.' };
    container.querySelector = ((selector: string) => (selector === '.dataview-error' ? node : null));

    await expect(runBlock(host, block, 'a.md')).resolves.toEqual({ resolved: [], unresolved: [] });
  });

  it('reports an error written after an empty calendar', async () => {
    const { host } = setup();
    const container = host.open().container;
    const nodes = [{ textContent: 'Dataview: Query returned 0 results.' }, { textContent: 'Evaluation Error: nope' }];
    container.querySelector = ((selector: string) => (selector === '.dataview-error' ? nodes[0] : null));
    container.querySelectorAll = ((selector: string) => (selector === '.dataview-error' ? nodes : [])) as unknown as typeof container.querySelectorAll;

    await expect(runBlock(host, block, 'a.md')).rejects.toThrow('nope');
  });
});
