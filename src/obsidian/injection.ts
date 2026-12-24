import type { App, Plugin } from 'obsidian';

import { Injector, type InventoryContext } from '../capture/injector';
import type { Capture } from './capture';

const APPLY_DELAY_MS = 300;

/** Puts the captured links in the inventories of Obsidian, and takes them out. */
export class Injection {
  private injector = new Injector();
  private timer = 0;
  private listeners: (() => void)[] = [];
  private stopped = false;

  constructor(
    private readonly app: App,
    private readonly plugin: Plugin,
    private readonly capture: Capture,
  ) {}

  /** Called whenever the inventories show something new. */
  onApplied(listener: () => void): void {
    this.listeners.push(listener);
  }

  load(): void {
    this.capture.onChange(() => this.schedule());
    // Obsidian rebuilds the links of a note when it changes, which drops the additions.
    this.plugin.registerEvent(this.app.metadataCache.on('resolve', () => this.schedule()));
    this.plugin.registerEvent(this.app.metadataCache.on('resolved', () => this.schedule()));
    this.app.workspace.onLayoutReady(() => this.schedule());
  }

  unload(): void {
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.injector.remove(this.app.metadataCache);
    this.announce();
  }

  schedule(): void {
    if (this.stopped) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.apply(), APPLY_DELAY_MS);
  }

  private apply(): void {
    const context: InventoryContext = {
      exists: (path) => this.app.vault.getAbstractFileByPath(path) !== null,
      resolve: (linkpath, source) => this.app.metadataCache.getFirstLinkpathDest(linkpath, source)?.path ?? null,
    };
    if (this.injector.apply(this.app.metadataCache, this.capture.engine.cache, context)) this.announce();
  }

  /** Views such as the graph redraw when the metadata cache says it is resolved. */
  private announce(): void {
    this.app.metadataCache.trigger('resolved');
    this.listeners.forEach((listener) => listener());
  }
}
