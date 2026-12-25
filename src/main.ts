import { Plugin } from 'obsidian';

import { Capture } from './obsidian/capture';
import { Injection } from './obsidian/injection';
import { Panels } from './obsidian/panels';

export default class BlacklightPlugin extends Plugin {
  capture?: Capture;
  injection?: Injection;
  panels?: Panels;
  private unloaded = false;

  async onload(): Promise<void> {
    this.capture = new Capture(this.app, this);
    await this.capture.load();
    // Disabled while the cache was being read: nothing more to install.
    if (this.unloaded) return;
    this.injection = new Injection(this.app, this, this.capture);
    this.injection.load();
    this.panels = new Panels(this.app, this, this.capture);
    this.panels.load();
    this.injection.onApplied((paths) => this.panels?.refresh(paths));
  }

  onunload(): void {
    this.unloaded = true;
    // The inventories first: the panels are computed again from them.
    this.injection?.unload();
    this.panels?.unload();
    void this.capture?.unload();
  }
}
