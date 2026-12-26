import type { Command, Setting } from 'obsidian';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PRIORITY } from '../../src/core/queue';
import { DEFAULT_SETTINGS } from '../../src/core/settings';
import type BlacklightPlugin from '../../src/main';
import { BlacklightSettingTab, registerCommands } from '../../src/ui/settings-tab';
import { Notice } from '../stubs/obsidian';

type Row = { name?: string; items?: Row[]; render?: (setting: Setting) => void | (() => void) };

function setup() {
  const commands: Command[] = [];
  const cache = new Map();
  const request = vi.fn();
  const sweep = vi.fn();
  const active: { file: { path: string; extension: string } | null } = { file: { path: 'a.md', extension: 'md' } };
  const plugin = {
    app: { workspace: { getActiveFile: () => active.file } },
    settings: { ...DEFAULT_SETTINGS },
    updateSettings: vi.fn(async () => undefined),
    capture: { engine: { cache, request, sweep } } as unknown,
    panels: { state: 'waiting' },
    addCommand: (command: Command) => commands.push(command),
  };
  const tab = new BlacklightSettingTab(plugin as unknown as BlacklightPlugin);
  registerCommands(plugin as unknown as BlacklightPlugin);
  return { plugin, tab, commands, cache, request, sweep, active };
}

function row(tab: BlacklightSettingTab, name: string): Row {
  const all = (tab.getSettingDefinitions() as unknown as Row[]).flatMap((item) => item.items ?? [item]);
  const found = all.find((item) => item.name === name);
  if (!found) throw new Error(name);
  return found;
}

function fakeSetting() {
  const area = {
    value: '',
    setValue(value: string) {
      this.value = value;
    },
    getValue() {
      return this.value;
    },
    blur: () => undefined as void,
    inputEl: {
      ownerDocument: { activeElement: null as unknown },
      addEventListener: (_: string, listener: () => void) => {
        area.blur = listener;
      },
    },
  };
  const setting = {
    desc: '',
    lines: [] as string[],
    setDesc(text: string) {
      this.desc = text;
      this.lines = [];
    },
    descEl: {
      createDiv: ({ text }: { text: string }) => {
        setting.lines.push(text);
      },
    },
    addTextArea: (build: (value: typeof area) => void) => build(area),
  };
  return { setting, area };
}

function render(tab: BlacklightSettingTab, name: string) {
  const fake = fakeSetting();
  const cleanup = row(tab, name).render?.(fake.setting as unknown as Setting);
  return { ...fake, cleanup };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('BlacklightSettingTab', () => {
  it('shows the number of notes computed at once as a choice', async () => {
    const { tab, plugin } = setup();

    await tab.setControlValue('concurrency', '2');

    expect(plugin.updateSettings).toHaveBeenCalledWith({ concurrency: 2 });
    expect(tab.getControlValue('concurrency')).toBe(String(DEFAULT_SETTINGS.concurrency));
  });

  it('saves the exclusions when the field is left', () => {
    const { tab, plugin } = setup();
    const { area } = render(tab, 'Excluded folders and notes');
    area.value = 'Daily/';

    area.blur();

    expect(plugin.updateSettings).toHaveBeenCalledWith({ excluded: ['Daily'] });
  });

  it('waits while only the window loses focus', () => {
    const { tab, plugin } = setup();
    const { area } = render(tab, 'Excluded folders and notes');
    area.value = 'Projects/';
    area.inputEl.ownerDocument.activeElement = area.inputEl;

    area.blur();

    expect(plugin.updateSettings).not.toHaveBeenCalled();
  });

  it('saves the exclusions still being typed when it closes', () => {
    const { tab, plugin } = setup();
    const { area } = render(tab, 'Excluded folders and notes');
    area.value = 'Daily';

    tab.hide();
    tab.hide();

    expect(plugin.updateSettings.mock.calls).toEqual([[{ excluded: ['Daily'] }]]);
  });

  it('keeps the status up to date while it is shown', () => {
    const { tab, plugin, cache } = setup();
    const captured = render(tab, 'Captured');
    const panels = render(tab, 'Panels');
    const errors = render(tab, 'Blocks in error');
    expect(captured.setting.desc).toBe('0 notes, 0 blocks.');
    expect(errors.setting.desc).toBe('None.');

    plugin.panels.state = 'on';
    cache.set('a.md', { blocks: { one: { links: [], error: 'boom' } } });
    vi.advanceTimersByTime(1000);

    expect(captured.setting.desc).toBe('1 notes, 1 blocks.');
    expect(panels.setting.desc).toContain('shown in the Backlinks');
    expect(errors.setting.lines).toEqual(['a.md: boom']);
  });

  it('stops reading the status once the row is removed', () => {
    const { tab, plugin } = setup();
    const panels = render(tab, 'Panels');
    const before = panels.setting.desc;

    (panels.cleanup as () => void)();
    plugin.panels.state = 'on';
    vi.advanceTimersByTime(5000);

    expect(panels.setting.desc).toBe(before);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('commands', () => {
  const run = (commands: Command[], id: string, checking: boolean) =>
    commands.find((command) => command.id === id)?.checkCallback?.(checking);

  it('recomputes the current note, only when it is a note', () => {
    const { commands, request, active, plugin } = setup();

    expect(run(commands, 'recompute-active-note', true)).toBe(true);
    expect(request).not.toHaveBeenCalled();
    run(commands, 'recompute-active-note', false);
    expect(request).toHaveBeenCalledWith('a.md', PRIORITY.open, { force: true });

    active.file = { path: 'a.png', extension: 'png' };
    expect(run(commands, 'recompute-active-note', true)).toBe(false);
    active.file = { path: 'a.md', extension: 'md' };
    plugin.capture = undefined;
    expect(run(commands, 'recompute-active-note', true)).toBe(false);
  });

  it('says that the current note is excluded instead of recomputing it', () => {
    const { commands, request, plugin } = setup();
    plugin.settings.excluded = ['A.md'];

    run(commands, 'recompute-active-note', false);

    expect(request).not.toHaveBeenCalled();
    expect(Notice.shown.at(-1)).toContain('excluded');
  });

  it('recomputes every note', () => {
    const { commands, sweep } = setup();

    commands.find((command) => command.id === 'recompute-all-notes')?.callback?.();

    expect(sweep).toHaveBeenCalledWith({ force: true });
  });
});