import { TFile, type App, type Plugin } from 'obsidian';

import { withCapturedLinks, type DecorationContext, type LinkMetadata } from '../capture/decorate';
import type { Capture } from './capture';
import { isDataviewReady } from './internals';
import { patchMetadataLookups } from './patch';

/** Shows the captured links in the Backlinks and Outgoing links panels. */
export class Panels {
  private undo?: () => void;
  private enabled = true;

  constructor(
    private readonly app: App,
    private readonly plugin: Plugin,
    private readonly capture: Capture,
  ) {}

  load(): void {
    this.app.workspace.onLayoutReady(() => {
      if (isDataviewReady(this.app)) this.install();
      else {
        // Waiting keeps the first indexing of Dataview free of captured links.
        const events = this.app.metadataCache as unknown as {
          on(name: string, callback: () => void): ReturnType<App['metadataCache']['on']>;
        };
        this.plugin.registerEvent(events.on('dataview:index-ready', () => this.install()));
      }
    });
  }

  unload(): void {
    this.enabled = false;
    this.remove();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) this.install();
    else this.remove();
  }

  /** False when Obsidian no longer offers what the panels need: the graph still works. */
  get isInstalled(): boolean {
    return this.undo !== undefined;
  }

  private install(): void {
    if (!this.enabled || this.undo) return;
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
    this.undo = patchMetadataLookups(this.app.metadataCache, (path, metadata) =>
      withCapturedLinks(path, metadata as LinkMetadata, context),
    );
    if (!this.undo) console.warn('Blacklight: panels unavailable, the metadata functions of Obsidian are missing');
  }

  private remove(): void {
    this.undo?.();
    this.undo = undefined;
  }
}
