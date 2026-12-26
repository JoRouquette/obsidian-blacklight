import type { App, TFile } from 'obsidian';

import type { DataviewApi } from './runner';

/*
 * The only module that reaches what Obsidian does not document.
 * Each access tests that the member exists.
 */

interface DataviewPlugin {
  api?: DataviewApi;
  index?: { initialized?: boolean; metadataCache?: object };
}

function dataviewPlugin(app: App): DataviewPlugin | undefined {
  const registry = (app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins;
  return registry?.plugins?.dataview as DataviewPlugin | undefined;
}

export function dataviewApi(app: App): DataviewApi | undefined {
  const api = dataviewPlugin(app)?.api;
  return typeof api?.execute === 'function' && typeof api.executeJs === 'function' ? api : undefined;
}

export function isDataviewReady(app: App): boolean {
  return dataviewApi(app) !== undefined && dataviewPlugin(app)?.index?.initialized !== false;
}

/** False when Dataview is not enabled, as opposed to still indexing. */
export function isDataviewLoaded(app: App): boolean {
  return dataviewPlugin(app) !== undefined;
}

/** The index Dataview answers from, once complete. Each load of Dataview makes a new one. */
export function dataviewSession(app: App): object | undefined {
  return isDataviewReady(app) ? (dataviewPlugin(app)?.index ?? dataviewApi(app)) : undefined;
}

const shields = new WeakSet<object>();

/**
 * Gives the index of Dataview a metadata cache whose `resolvedLinks` comes from `nativeLinks`:
 * `FROM [[x]]` and `outgoing([[x]])` read it, and would otherwise feed on the captured links.
 * Returns how to undo it, or nothing when there is nothing to do.
 */
export function shieldDataview(app: App, nativeLinks: () => unknown): (() => void) | undefined {
  const index = dataviewPlugin(app)?.index;
  const real = index?.metadataCache;
  if (!index || !real || shields.has(real) || !('resolvedLinks' in real)) return undefined;
  const shield = new Proxy(real, {
    get(target, property): unknown {
      if (property === 'resolvedLinks') return nativeLinks();
      const value: unknown = Reflect.get(target, property);
      return typeof value === 'function' ? (value.bind(target) as unknown) : value;
    },
  });
  shields.add(shield);
  index.metadataCache = shield;
  return () => {
    if (index.metadataCache === shield) index.metadataCache = real;
  };
}

/** A component that lists links: the Backlinks pane, the backlinks inside a note, the Outgoing links pane. */
export interface LinkPanel {
  component: object;
  /** The function that reads the metadata to fill the list. */
  method: 'recomputeBacklink' | 'recomputeLinks';
  /** Tells the component that the links of a note changed. */
  notify(file: TFile): void;
  recompute(): void;
}

interface Backlinks {
  backlinkFile: unknown;
  update(): void;
  onMetadataChanged(file: TFile): void;
}

interface OutgoingLinks {
  outgoingFile: unknown;
  update(): void;
  onFileResolved(file: TFile): void;
}

const has = (value: object, ...methods: string[]): boolean =>
  methods.every((name) => typeof (value as Record<string, unknown>)[name] === 'function');

function backlinksPanel(component: Backlinks | null | undefined): LinkPanel[] {
  if (!component || !has(component, 'recomputeBacklink', 'update', 'onMetadataChanged')) return [];
  return [
    {
      component,
      method: 'recomputeBacklink',
      notify: (file) => component.onMetadataChanged(file),
      recompute: () => {
        component.backlinkFile = null;
        component.update();
      },
    },
  ];
}

function outgoingPanel(component: OutgoingLinks | undefined): LinkPanel[] {
  if (!component || !has(component, 'recomputeLinks', 'update', 'onFileResolved')) return [];
  return [
    {
      component,
      method: 'recomputeLinks',
      notify: (file) => component.onFileResolved(file),
      recompute: () => {
        component.outgoingFile = null;
        component.update();
      },
    },
  ];
}

/** The components of the open views that list links. A view not yet loaded has none. */
export function linkPanels(app: App): LinkPanel[] {
  const views = (type: string) =>
    app.workspace
      .getLeavesOfType(type)
      .map((leaf) => leaf.view as unknown as { backlink?: Backlinks; backlinks?: Backlinks | null; outgoingLink?: OutgoingLinks });
  return [
    ...views('backlink').flatMap((view) => backlinksPanel(view.backlink)),
    ...views('markdown').flatMap((view) => backlinksPanel(view.backlinks)),
    ...views('outgoing-link').flatMap((view) => outgoingPanel(view.outgoingLink)),
  ];
}

/** True when an open view lists links through a component that no longer offers what we use. */
export function hasUnknownPanel(app: App): boolean {
  const leaves = (type: string) =>
    app.workspace
      .getLeavesOfType(type)
      .map((leaf) => leaf.view as unknown as { backlink?: Backlinks; outgoingLink?: OutgoingLinks });
  return (
    leaves('backlink').some((view) => view.backlink !== undefined && backlinksPanel(view.backlink).length === 0) ||
    leaves('outgoing-link').some((view) => view.outgoingLink !== undefined && outgoingPanel(view.outgoingLink).length === 0)
  );
}
