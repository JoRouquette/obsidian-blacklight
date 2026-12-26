import type { App, Plugin } from 'obsidian';

import { Injector, type InventoryContext } from '../capture/injector';
import type { Capture } from './capture';
import { shieldDataview } from './internals';

const APPLY_DELAY_MS = 300;
/** Changes that never stop must not postpone the application for ever. */
const APPLY_MAX_WAIT_MS = 2000;

/** Puts the captured links in the inventories of Obsidian, and takes them out. */
export class Injection {
  private injector = new Injector();
  private timer = 0;
  private waitingSince = 0;
  private unshield: (() => void)[] = [];
  private listeners: ((paths: string[]) => void)[] = [];
  /** Notes whose links changed since the last application. */
  private touched = new Set<string>();
  private stopped = false;

  constructor(
    private readonly app: App,
    private readonly plugin: Plugin,
    private readonly capture: Capture,
  ) {}

  /** Called once the inventories are up to date, with the notes whose links may have changed. */
  onApplied(listener: (paths: string[]) => void): void {
    this.listeners.push(listener);
  }

  load(): void {
    this.capture.onChange((path) => this.touch(path));
    // A new index of Dataview must be shielded before anything is run on it.
    const events = this.app.metadataCache as unknown as {
      on(name: string, callback: () => void): ReturnType<App['metadataCache']['on']>;
    };
    this.plugin.registerEvent(events.on('dataview:index-ready', () => this.shield()));
    // Obsidian rebuilds the links of a note when it changes, which drops the additions.
    this.plugin.registerEvent(this.app.metadataCache.on('resolve', (file) => this.touch(file.path)));
    this.plugin.registerEvent(this.app.metadataCache.on('resolved', () => this.schedule()));
    this.app.workspace.onLayoutReady(() => {
      for (const path of this.capture.engine.cache.keys()) this.touched.add(path);
      this.schedule();
    });
  }

  unload(): void {
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.injector.remove(this.app.metadataCache);
    this.unshield.splice(0).forEach((undo) => undo());
    this.announce();
  }

  schedule(): void {
    if (this.stopped) return;
    window.clearTimeout(this.timer);
    this.waitingSince ||= Date.now();
    const left = this.waitingSince + APPLY_MAX_WAIT_MS - Date.now();
    this.timer = window.setTimeout(() => this.apply(), Math.max(0, Math.min(APPLY_DELAY_MS, left)));
  }

  /** Called before the first addition, and again when Dataview was reloaded. */
  private shield(): void {
    const undo = shieldDataview(this.app, () => this.injector.nativeLinks(this.app.metadataCache));
    if (undo) this.unshield.push(undo);
  }

  private touch(path: string): void {
    this.touched.add(path);
    this.schedule();
  }

  private apply(): void {
    this.waitingSince = 0;
    this.shield();
    const context: InventoryContext = {
      exists: (path) => this.app.vault.getAbstractFileByPath(path) !== null,
      resolve: (linkpath, source) => this.app.metadataCache.getFirstLinkpathDest(linkpath, source)?.path ?? null,
    };
    if (this.injector.apply(this.app.metadataCache, this.capture.engine.cache, context)) this.announce();
    // Even with the same inventories, a panel may have read a note before its new capture.
    const paths = [...this.touched];
    this.touched.clear();
    if (paths.length > 0) this.listeners.forEach((listener) => listener(paths));
  }

  /** Views such as the graph redraw when the metadata cache says it is resolved. */
  private announce(): void {
    this.app.metadataCache.trigger('resolved');
  }
}
