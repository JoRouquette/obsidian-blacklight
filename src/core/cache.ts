import type { BlockKind } from './classify';
import type { Block, Span } from './types';

export interface CachedResult {
  key: string;
  /** Identifies the block whatever the code of its view. */
  block?: string;
  kind: BlockKind;
  resolved: string[];
  unresolved: string[];
  computedAt: number;
  error?: string;
  /** Where the block is in the note. */
  span?: Span;
}

export interface NoteCache {
  mtime: number;
  blocks: Record<string, CachedResult>;
  /** Literal paths of the views the blocks call. */
  views?: string[];
  /** A block calls a view whose path is only known when it runs. */
  dynamicViews?: boolean;
}

/** 2: every result records where its block is, which the panels need. */
const VERSION = 2;

/** FNV-1a, enough to tell two versions of a block apart. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(16);
}

export const blockId = (block: Pick<Block, 'language' | 'code'>): string => hash(JSON.stringify([block.language, block.code]));

export interface KeyRequest {
  block: Pick<Block, 'language' | 'code'>;
  kind: BlockKind;
  notePath: string;
  viewCode?: string;
}

/** Changes with the block and its view; belongs to one note unless the result depends on none. */
export function cacheKey({ block, kind, notePath, viewCode = '' }: KeyRequest): string {
  const owner = kind === 'plain' ? '' : notePath;
  return hash(JSON.stringify([block.language, block.code, viewCode, owner]));
}

interface RunOutcome {
  key: string;
  block?: string;
  kind: BlockKind;
  now: number;
}

export function withLinks({ key, block, kind, resolved, unresolved, now }: RunOutcome & { resolved: string[]; unresolved: string[] }): CachedResult {
  return { key, ...(block === undefined ? {} : { block }), kind, resolved, unresolved, computedAt: now };
}

/** A failed run keeps the links of the previous one. */
export function withError({ key, block, kind, previous, message, now }: RunOutcome & { previous?: CachedResult; message: string }): CachedResult {
  return {
    key,
    ...(block === undefined ? {} : { block }),
    kind,
    resolved: previous?.resolved ?? [],
    unresolved: previous?.unresolved ?? [],
    computedAt: now,
    error: message,
  };
}

export function serializeCache(notes: Map<string, NoteCache>): string {
  return JSON.stringify({ version: VERSION, notes: Object.fromEntries(notes) });
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

function isResult(value: unknown): value is CachedResult {
  return (
    isRecord(value) &&
    typeof value.key === 'string' &&
    ['external', 'time', 'self', 'plain'].includes(value.kind as string) &&
    isTexts(value.resolved) &&
    isTexts(value.unresolved) &&
    typeof value.computedAt === 'number'
  );
}

/** Reads a saved cache. Anything unusable is dropped: it will be computed again. */
export function parseCache(text: string): Map<string, NoteCache> {
  const notes = new Map<string, NoteCache>();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return notes;
  }
  if (!isRecord(data) || data.version !== VERSION || !isRecord(data.notes)) return notes;

  for (const [path, note] of Object.entries(data.notes)) {
    if (!isRecord(note) || typeof note.mtime !== 'number' || !isRecord(note.blocks)) continue;
    const blocks = Object.entries(note.blocks).filter((entry): entry is [string, CachedResult] => isResult(entry[1]));
    const entry: NoteCache = { mtime: note.mtime, blocks: Object.fromEntries(blocks) };
    if (isTexts(note.views)) entry.views = note.views;
    if (note.dynamicViews === true) entry.dynamicViews = true;
    notes.set(path, entry);
  }
  return notes;
}

export interface CacheSummary {
  notes: number;
  blocks: number;
  errors: { path: string; message: string }[];
}

export function cacheSummary(notes: Map<string, NoteCache>): CacheSummary {
  const summary: CacheSummary = { notes: notes.size, blocks: 0, errors: [] };
  for (const [path, note] of notes) {
    for (const block of Object.values(note.blocks)) {
      summary.blocks++;
      if (block.error !== undefined) summary.errors.push({ path, message: block.error });
    }
  }
  return summary;
}
