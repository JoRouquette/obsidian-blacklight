import type { App } from 'obsidian';
import { describe, expect, it } from 'vitest';

import { shieldDataview } from '../../src/obsidian/internals';

function setup() {
  const real = {
    name: 'real',
    resolvedLinks: { 'A.md': { 'B.md': 1 } },
    whoAmI(): string {
      return this.name;
    },
  };
  const index = { metadataCache: real };
  const app = { plugins: { plugins: { dataview: { index } } } } as unknown as App;
  return { real, index, app };
}

describe('shieldDataview', () => {
  // Otherwise FROM [[x]] would read the captured links back and keep them alive.
  it('shows Dataview the native links only, until undone', () => {
    const { real, index, app } = setup();

    const undo = shieldDataview(app, () => ({}));

    expect(index.metadataCache.resolvedLinks).toEqual({});
    expect(index.metadataCache.whoAmI()).toBe('real');
    expect(real.resolvedLinks).toEqual({ 'A.md': { 'B.md': 1 } });
    undo?.();
    expect(index.metadataCache).toBe(real);
  });

  it('does it once for one index', () => {
    const { app } = setup();
    shieldDataview(app, () => ({}));

    expect(shieldDataview(app, () => ({}))).toBeUndefined();
  });

  it('does nothing without Dataview', () => {
    expect(shieldDataview({} as App, () => ({}))).toBeUndefined();
  });
});