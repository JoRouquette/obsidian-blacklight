import { Plugin } from 'obsidian';

import { DEFAULT_SETTINGS, parseSettings, type Settings } from './core/settings';
import { Capture } from './obsidian/capture';
import { Injection } from './obsidian/injection';
import { Panels } from './obsidian/panels';
import { BlacklightSettingTab, registerCommands } from './ui/settings-tab';

export default class BlacklightPlugin extends Plugin {
  capture?: Capture;
  injection?: Injection;
  panels?: Panels;
  settings: Settings = { ...DEFAULT_SETTINGS };
  private unloaded = false;

  async onload(): Promise<void> {
    this.settings = parseSettings(await this.loadData());
    if (this.unloaded) return;
    this.capture = new Capture(this.app, this, () => this.settings);
    await this.capture.load();
    // Disabled while the cache was being read: nothing more to install.
    if (this.unloaded) return;
    this.injection = new Injection(this.app, this, this.capture);
    this.injection.load();
    this.panels = new Panels(this.app, this, this.capture);
    if (!this.settings.panels) this.panels.setEnabled(false);
    this.panels.load();
    this.injection.onApplied((paths) => this.panels?.refresh(paths));
    registerCommands(this);
    this.addSettingTab(new BlacklightSettingTab(this));
  }

  async updateSettings(change: Partial<Settings>): Promise<void> {
    this.settings = parseSettings({ ...this.settings, ...change });
    this.panels?.setEnabled(this.settings.panels);
    this.capture?.applySettings();
    await this.saveData(this.settings);
  }

  onunload(): void {
    this.unloaded = true;
    // The inventories first: the panels are computed again from them.
    this.injection?.unload();
    this.panels?.unload();
    void this.capture?.unload();
  }
}
