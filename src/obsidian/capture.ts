import { TFile, type App, type Plugin } from 'obsidian';

import { CaptureEngine, OPEN_DEMAND } from '../capture/engine';
import type { CapturePorts, NoteInfo } from '../capture/ports';
import { parseCache, serializeCache, type NoteCache } from '../core/cache';
import { DEFAULT_SETTINGS, isExcluded, type Settings } from '../core/settings';
import { PRIORITY } from '../core/queue';
import { openContainer, settle, timeout } from './dom';
import { dataviewApi, dataviewSession, isDataviewLoaded } from './internals';
import { runBlock, type RenderHost } from './runner';

/** Wait after the last change of a note before reading it again. */
const MODIFY_DELAY_MS = 2000;
const SAVE_DELAY_MS = 3000;
const SAVE_MAX_WAIT_MS = 15_000;

const info = (file: TFile): NoteInfo => ({ path: file.path, mtime: file.stat.mtime });

/** Connects the capture engine to the vault and the workspace. */
export class Capture {
  engine!: CaptureEngine;
  private lastEdit = 0;
  private hiddenEpoch = 0;
  private dirty = false;
  private saveTimer = 0;
  private waitingSince = 0;
  private modifyTimers = new Map<string, number>();
  private listeners: ((path: string) => void)[] = [];
  private stopped = false;
  /** Exclusions the notes were last swept with. */
  private sweptExclusions = '';
  /** The last complete index of Dataview seen. */
  private seenSession?: object;

  constructor(
    private readonly app: App,
    private readonly plugin: Plugin,
    private readonly settings: () => Readonly<Settings> = () => DEFAULT_SETTINGS,
  ) {}

  onChange(listener: (path: string) => void): void {
    this.listeners.push(listener);
  }

  async load(): Promise<void> {
    const cache = await this.readCache();
    this.sweptExclusions = JSON.stringify(this.settings().excluded);
    this.engine = new CaptureEngine(this.ports(), cache, (path) => this.changed(path), this.settings().concurrency);
    this.app.workspace.onLayoutReady(() => this.start());
  }

  /** Takes a change of the settings into account. */
  applySettings(): void {
    const { concurrency, excluded } = this.settings();
    this.engine.concurrency = concurrency;
    const exclusions = JSON.stringify(excluded);
    if (exclusions === this.sweptExclusions) {
      this.engine.pump();
      return;
    }
    this.sweptExclusions = exclusions;
    this.engine.sweep();
  }

  async unload(): Promise<void> {
    this.stopped = true;
    // Unset while the cache is still being read.
    (this.engine as CaptureEngine | undefined)?.stop();
    window.clearTimeout(this.saveTimer);
    this.modifyTimers.forEach((timer) => window.clearTimeout(timer));
    await this.save();
  }

  private start(): void {
    if (this.stopped) return;
    const { vault, workspace, metadataCache } = this.app;

    this.plugin.registerDomEvent(activeDocument, 'visibilitychange', () => {
      if (activeDocument.visibilityState === 'visible') this.engine.pump();
      else this.hiddenEpoch++;
    });
    this.plugin.registerEvent(workspace.on('editor-change', () => (this.lastEdit = Date.now())));
    this.plugin.registerEvent(
      workspace.on('file-open', (file) => {
        if (file?.extension === 'md') this.engine.request(file.path, PRIORITY.open, OPEN_DEMAND);
      }),
    );
    this.plugin.registerEvent(vault.on('create', (file) => this.fileChanged(file.path)));
    this.plugin.registerEvent(vault.on('modify', (file) => this.fileChanged(file.path)));
    this.plugin.registerEvent(vault.on('delete', (file) => this.fileDeleted(file.path)));
    this.plugin.registerEvent(vault.on('rename', (file, from) => this.fileRenamed(from, file.path)));

    // Dataview announces the end of each of its indexings on the metadata cache.
    const events = metadataCache as unknown as { on(name: string, callback: () => void): ReturnType<typeof metadataCache.on> };
    this.plugin.registerEvent(events.on('dataview:index-ready', () => this.indexReady()));
    // Without a complete index, the engine keeps the requests until there is one.
    // Without Dataview, what the cache holds may be old by the time it is enabled: that is a reload too.
    this.seenSession = isDataviewLoaded(this.app) ? dataviewSession(this.app) : {};
    this.engine.sweep();
  }

  private indexReady(): void {
    const session = dataviewSession(this.app);
    // Reloaded: what the former index answered may not hold any more.
    const reloaded = this.seenSession !== undefined && this.seenSession !== session;
    this.seenSession = session;
    this.engine.sweep(reloaded ? { force: true } : {});
  }

  private fileChanged(path: string): void {
    if (path.endsWith('.js')) {
      this.engine.viewChanged(path);
      return;
    }
    if (!path.endsWith('.md')) return;
    window.clearTimeout(this.modifyTimers.get(path));
    this.modifyTimers.set(
      path,
      window.setTimeout(() => {
        this.modifyTimers.delete(path);
        this.engine.request(path, PRIORITY.modified);
      }, MODIFY_DELAY_MS),
    );
  }

  private fileDeleted(path: string): void {
    this.engine.remove(path);
    if (path.endsWith('.js')) this.engine.viewChanged(path);
  }

  private fileRenamed(from: string, to: string): void {
    this.engine.rename(from, to);
    for (const path of [from, to]) {
      if (path.endsWith('.js')) this.engine.viewChanged(path);
    }
  }

  private changed(path: string): void {
    this.dirty = true;
    window.clearTimeout(this.saveTimer);
    this.waitingSince ||= Date.now();
    const left = this.waitingSince + SAVE_MAX_WAIT_MS - Date.now();
    this.saveTimer = window.setTimeout(() => void this.save(), Math.max(0, Math.min(SAVE_DELAY_MS, left)));
    if (this.settings().debug) this.describe(path);
    this.listeners.forEach((listener) => listener(path));
  }

  private describe(path: string): void {
    const blocks = Object.values(this.engine.cache.get(path)?.blocks ?? {});
    const count = (links: 'resolved' | 'unresolved'): number => blocks.reduce((total, block) => total + block[links].length, 0);
    console.debug(`Blacklight: ${path}: ${count('resolved')} links, ${count('unresolved')} unresolved`);
  }

  private get cachePath(): string {
    return `${this.plugin.manifest.dir}/cache.json`;
  }

  private async readCache(): Promise<Map<string, NoteCache>> {
    const { adapter } = this.app.vault;
    try {
      if (await adapter.exists(this.cachePath)) return parseCache(await adapter.read(this.cachePath));
    } catch (error) {
      console.error('Blacklight: cache unreadable', error);
    }
    return new Map();
  }

  private async save(): Promise<void> {
    this.waitingSince = 0;
    if (!this.dirty) return;
    this.dirty = false;
    try {
      await this.app.vault.adapter.write(this.cachePath, serializeCache(this.engine.cache));
    } catch (error) {
      this.dirty = true;
      console.error('Blacklight: cache not saved', error);
    }
  }

  private ports(): CapturePorts {
    const { app } = this;
    const file = (path: string): TFile | undefined => {
      const found = app.vault.getAbstractFileByPath(path);
      return found instanceof TFile ? found : undefined;
    };
    const host: RenderHost = {
      dataview: () => dataviewApi(app),
      open: openContainer,
      settle,
      timeout,
      isVisible: () => activeDocument.visibilityState === 'visible',
      hiddenEpoch: () => this.hiddenEpoch,
      resolve: (linkpath, source) => app.metadataCache.getFirstLinkpathDest(linkpath, source)?.path ?? null,
    };
    return {
      notes: () => app.vault.getMarkdownFiles().map(info),
      note: (path) => {
        const found = file(path);
        return found ? info(found) : undefined;
      },
      read: async (path) => {
        const found = file(path);
        return found ? app.vault.cachedRead(found) : '';
      },
      // As Dataview does it: x.js then x/view.js, each resolved like a link from the note.
      readView: async (view, notePath) => {
        for (const linkpath of [`${view}.js`, `${view}/view.js`]) {
          const script = app.metadataCache.getFirstLinkpathDest(linkpath, notePath);
          if (script) return app.vault.cachedRead(script);
        }
        return undefined;
      },
      run: (block, notePath) => runBlock(host, block, notePath),
      now: () => Date.now(),
      isVisible: () => activeDocument.visibilityState === 'visible',
      session: () => dataviewSession(app),
      lastEdit: () => this.lastEdit,
      isExcluded: (path) => isExcluded(path, this.settings().excluded),
      later: (ms, task) => {
        const timer = window.setTimeout(task, ms);
        return () => window.clearTimeout(timer);
      },
      log: (message, error) => console.debug(`Blacklight: ${message}`, error),
    };
  }
}
