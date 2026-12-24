import type { App } from 'obsidian';

import type { DataviewApi } from './runner';

/*
 * The only module that reaches what Obsidian does not document.
 * Each access tests that the member exists.
 */

interface DataviewPlugin {
  api?: DataviewApi;
  index?: { initialized?: boolean };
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
