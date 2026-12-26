export interface Settings {
  /** Notes computed at the same time. */
  concurrency: number;
  /** Show the links in the Backlinks and Outgoing links panels. */
  panels: boolean;
  /** Log every captured note. */
  debug: boolean;
  /** Folders and notes whose blocks are never run. */
  excluded: string[];
}

/** Above 3, Dataview renders partial results and reports no error. */
export const MAX_CONCURRENCY = 3;

export const DEFAULT_SETTINGS: Readonly<Settings> = { concurrency: MAX_CONCURRENCY, panels: true, debug: false, excluded: [] };

/** Reads the saved settings; anything unusable falls back to its default. */
export function parseSettings(data: unknown): Settings {
  const saved = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  const { concurrency, panels, debug, excluded } = saved;
  return {
    concurrency:
      typeof concurrency === 'number' && Number.isFinite(concurrency)
        ? Math.min(MAX_CONCURRENCY, Math.max(1, Math.round(concurrency)))
        : DEFAULT_SETTINGS.concurrency,
    panels: typeof panels === 'boolean' ? panels : DEFAULT_SETTINGS.panels,
    debug: typeof debug === 'boolean' ? debug : DEFAULT_SETTINGS.debug,
    excluded: Array.isArray(excluded) ? excluded.filter((entry): entry is string => typeof entry === 'string') : [],
  };
}

/** One folder or note per line. */
export function parseExclusions(text: string): string[] {
  const entries = text.split('\n').map((line) => line.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''));
  return [...new Set(entries.filter((entry) => entry !== ''))];
}

export function isExcluded(path: string, excluded: readonly string[]): boolean {
  const note = path.toLowerCase();
  return excluded.some((entry) => {
    const rule = entry.toLowerCase();
    return note === rule || note === `${rule}.md` || note.startsWith(`${rule}/`);
  });
}
