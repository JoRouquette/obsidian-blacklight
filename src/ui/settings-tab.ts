import { Notice, PluginSettingTab, type Setting, type SettingDefinitionItem } from 'obsidian';

import { cacheSummary, type NoteCache } from '../core/cache';
import { PRIORITY } from '../core/queue';
import { isExcluded, MAX_CONCURRENCY, parseExclusions, type Settings } from '../core/settings';
import type BlacklightPlugin from '../main';

/** How many blocks in error the tab lists. */
const SHOWN_ERRORS = 10;

/** How often the status rows are read again while they are shown. */
const STATUS_REFRESH_MS = 1000;

const PANEL_STATES = {
  on: 'Links are shown in the Backlinks and Outgoing links panels.',
  off: 'The panels are left as Obsidian draws them.',
  waiting: 'Waiting for Dataview to finish indexing.',
  unavailable: 'This version of Obsidian does not offer what the panels need. The graph still works.',
};

export function registerCommands(plugin: BlacklightPlugin): void {
  plugin.addCommand({
    id: 'recompute-active-note',
    name: 'Recompute the current note',
    checkCallback: (checking) => {
      const file = plugin.app.workspace.getActiveFile();
      if (file?.extension !== 'md' || !plugin.capture) return false;
      if (checking) return true;
      if (isExcluded(file.path, plugin.settings.excluded)) new Notice('Blacklight: this note is excluded in the settings.');
      else plugin.capture.engine.request(file.path, PRIORITY.open, { force: true });
      return true;
    },
  });
  plugin.addCommand({
    id: 'recompute-all-notes',
    name: 'Recompute every note',
    callback: () => plugin.capture?.engine.sweep({ force: true }),
  });
}

/** Keeps the text of a row, one line each, up to date for as long as the row is shown. */
function live(setting: Setting, read: () => string[]): () => void {
  let shown: string | undefined;
  const draw = () => {
    const lines = read();
    // Writing the same text again would drop what is selected.
    if (lines.join('\n') === shown) return;
    shown = lines.join('\n');
    const [summary = '', ...details] = lines;
    setting.setDesc(summary);
    for (const detail of details) setting.descEl.createDiv({ text: detail });
  };
  draw();
  const timer = window.setInterval(draw, STATUS_REFRESH_MS);
  return () => window.clearInterval(timer);
}

export class BlacklightSettingTab extends PluginSettingTab {
  /** Saves the exclusions being typed. */
  private saveExclusions?: () => void;

  constructor(private readonly blacklight: BlacklightPlugin) {
    super(blacklight.app, blacklight);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const levels = Array.from({ length: MAX_CONCURRENCY }, (_, index) => String(index + 1));
    return [
      {
        name: 'Notes computed at once',
        desc: 'Higher is faster. Above 3, Dataview loses links.',
        control: { type: 'dropdown', key: 'concurrency', options: Object.fromEntries(levels.map((level) => [level, level])) },
      },
      {
        name: 'Link panels',
        desc: 'Show the links in the backlinks and outgoing links panels.',
        control: { type: 'toggle', key: 'panels' },
      },
      {
        name: 'Detailed log',
        desc: 'Writes every captured note to the developer console, at the verbose level.',
        control: { type: 'toggle', key: 'debug' },
      },
      {
        name: 'Excluded folders and notes',
        desc: 'One path per line. Their blocks are never run.',
        render: (setting) => this.renderExclusions(setting),
      },
      {
        type: 'group',
        heading: 'Status',
        items: [
          { name: 'Captured', searchable: false, render: (setting) => live(setting, () => [this.captured()]) },
          {
            name: 'Panels',
            searchable: false,
            render: (setting) => live(setting, () => [PANEL_STATES[this.blacklight.panels?.state ?? 'off']]),
          },
          { name: 'Blocks in error', searchable: false, render: (setting) => live(setting, () => this.errorLines()) },
        ],
      },
    ];
  }

  getControlValue(key: string): unknown {
    const value = this.blacklight.settings[key as keyof Settings];
    return key === 'concurrency' ? String(value) : value;
  }

  setControlValue(key: string, value: unknown): Promise<void> {
    return this.blacklight.updateSettings({ [key]: key === 'concurrency' ? Number(value) : value });
  }

  hide(): void {
    // Closing the window does not always leave the field first.
    this.saveExclusions?.();
    this.saveExclusions = undefined;
    super.hide();
  }

  private renderExclusions(setting: Setting): void {
    setting.addTextArea((area) => {
      area.setValue(this.blacklight.settings.excluded.join('\n'));
      // On leaving the field: a path being typed would exclude a parent folder.
      this.saveExclusions = () => void this.blacklight.updateSettings({ excluded: parseExclusions(area.getValue()) });
      area.inputEl.addEventListener('blur', () => {
        // When only the window loses focus, the field stays active and the path may be half typed.
        if (area.inputEl.ownerDocument.activeElement !== area.inputEl) this.saveExclusions?.();
      });
    });
  }

  private summary(): ReturnType<typeof cacheSummary> {
    return cacheSummary(this.blacklight.capture?.engine.cache ?? new Map<string, NoteCache>());
  }

  private captured(): string {
    const { notes, blocks } = this.summary();
    return `${notes} notes, ${blocks} blocks.`;
  }

  private errorLines(): string[] {
    const { errors } = this.summary();
    const listed = errors.slice(0, SHOWN_ERRORS).map(({ path, message }) => `${path}: ${message}`);
    return [errors.length === 0 ? 'None.' : `${errors.length} in error.`, ...listed];
  }
}
