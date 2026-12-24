import { Plugin } from 'obsidian';

import { Capture } from './obsidian/capture';
import { Injection } from './obsidian/injection';

export default class BlacklightPlugin extends Plugin {
  capture?: Capture;
  injection?: Injection;

  async onload(): Promise<void> {
    this.capture = new Capture(this.app, this);
    await this.capture.load();
    this.injection = new Injection(this.app, this, this.capture);
    this.injection.load();
  }

  onunload(): void {
    this.injection?.unload();
    void this.capture?.unload();
  }
}
