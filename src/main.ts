import { Plugin } from 'obsidian';

import { Capture } from './obsidian/capture';

export default class BlacklightPlugin extends Plugin {
  capture?: Capture;

  async onload(): Promise<void> {
    this.capture = new Capture(this.app, this);
    await this.capture.load();
  }

  onunload(): void {
    void this.capture?.unload();
  }
}
