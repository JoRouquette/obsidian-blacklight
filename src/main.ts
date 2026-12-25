import { Plugin } from 'obsidian';

import { Capture } from './obsidian/capture';
import { Injection } from './obsidian/injection';
import { Panels } from './obsidian/panels';

export default class BlacklightPlugin extends Plugin {
  capture?: Capture;
  injection?: Injection;
  panels?: Panels;

  async onload(): Promise<void> {
    this.capture = new Capture(this.app, this);
    await this.capture.load();
    this.injection = new Injection(this.app, this, this.capture);
    this.injection.load();
    this.panels = new Panels(this.app, this, this.capture);
    this.panels.load();
  }

  onunload(): void {
    this.panels?.unload();
    this.injection?.unload();
    void this.capture?.unload();
  }
}
