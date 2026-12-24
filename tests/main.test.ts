import { describe, expect, it } from 'vitest';

import BlacklightPlugin from '../src/main';
import { Plugin } from './stubs/obsidian';

describe('BlacklightPlugin', () => {
  it('loads and unloads without error', () => {
    const plugin = new (BlacklightPlugin as unknown as new () => BlacklightPlugin)();

    expect(plugin).toBeInstanceOf(Plugin);
    expect(() => {
      plugin.onload();
      plugin.onunload();
    }).not.toThrow();
  });
});
