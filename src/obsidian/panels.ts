import { TFile, type App, type Plugin } from 'obsidian';

import { withCapturedLinks, type DecorationContext, type LinkMetadata } from '../capture/decorate';
import type { Capture } from './capture';
import { hasUnknownPanel, isDataviewReady, linkPanels, type LinkPanel } from './internals';
import { decoratedApp, useAppDuring } from './patch';

/** Shows the captured links in the Backlinks and Outgoing links panels, and only there. */
export class Panels {
  private view?: App;
  private adopted = new Map<object, { panel: LinkPanel; undo: () => void }>();
  private enabled = true;
  private unreachable = false;

  constructor(
    private readonly app: App,
    private readonly plugin: Plugin,
    private readonly capture: Capture,
  ) {}

  load(): void {
    this.app.workspace.onLayoutReady(() => {
      // A panel opened later has to be adopted too.
      this.plugin.registerEvent(this.app.workspace.on('layout-change', () => this.adopt()));
      this.plugin.registerEvent(this.app.workspace.on('file-open', () => this.adopt()));
      // Dataview says it again after a reload. Waiting for it keeps its first indexing free of captured links.
      const events = this.app.metadataCache as unknown as {
        on(name: string, callback: () => void): ReturnType<App['metadataCache']['on']>;
      };
      this.plugin.registerEvent(events.on('dataview:index-ready', () => this.install()));
      if (isDataviewReady(this.app)) this.install();
    });
  }

  unload(): void {
    this.enabled = false;
    this.remove();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.remove();
    // Otherwise the end of the indexing of Dataview installs them.
    else if (isDataviewReady(this.app)) this.install();
  }

  /** `unavailable`: Obsidian no longer offers what the panels need; the graph still works. */
  get state(): 'on' | 'off' | 'waiting' | 'unavailable' {
    if (!this.enabled) return 'off';
    if (this.unreachable) return 'unavailable';
    return this.view ? 'on' : 'waiting';
  }

  /** Lets the open panels know that these notes have new links. */
  refresh(paths: string[]): void {
    for (const path of paths) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) continue;
      for (const { panel } of this.adopted.values()) panel.notify(file);
    }
  }

  private install(): void {
    if (!this.enabled || this.view) return;
    const context: DecorationContext = {
      cache: this.capture.engine.cache,
      resolvedLinks: this.app.metadataCache.resolvedLinks,
      unresolvedLinks: this.app.metadataCache.unresolvedLinks,
      resolve: (linkpath, source) => this.app.metadataCache.getFirstLinkpathDest(linkpath, source)?.path ?? null,
      mtime: (path) => {
        const file = this.app.vault.getAbstractFileByPath(path);
        return file instanceof TFile ? file.stat.mtime : undefined;
      },
    };
    this.view = decoratedApp(this.app, (path, metadata) => withCapturedLinks(path, metadata as LinkMetadata, context));
    if (!this.view) {
      this.unreachable = true;
      console.warn('Blacklight: panels unavailable, the metadata functions of Obsidian are missing');
    }
    this.adopt();
  }

  private adopt(): void {
    if (!this.view) return;
    this.unreachable = hasUnknownPanel(this.app);
    const open = linkPanels(this.app);
    for (const [component, { undo }] of this.adopted) {
      if (open.some((panel) => panel.component === component)) continue;
      undo();
      this.adopted.delete(component);
    }
    for (const panel of open) {
      if (this.adopted.has(panel.component)) continue;
      const undo = useAppDuring(panel.component, panel.method, this.view);
      if (!undo) continue;
      this.adopted.set(panel.component, { panel, undo });
      panel.recompute();
    }
  }

  private remove(): void {
    this.view = undefined;
    for (const { panel, undo } of this.adopted.values()) {
      undo();
      panel.recompute();
    }
    this.adopted.clear();
  }
}
