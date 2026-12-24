import type { BlockKind } from './classify';

const MINUTE = 60_000;

/** Lifetimes in milliseconds, taken from the proof of concept. */
export const TTL = {
  open: 10 * MINUTE,
  stale: 360 * MINUTE,
  time: 60 * MINUTE,
  error: 60 * MINUTE,
} as const;

export interface FreshnessRequest {
  result?: { kind: BlockKind; computedAt: number; error?: string };
  now: number;
  /** The note was modified since the result was computed. */
  noteChanged: boolean;
  force?: boolean;
  /** A stricter lifetime, for the note on screen. */
  maxAge?: number;
}

export function isStale({ result, now, noteChanged, force = false, maxAge = Infinity }: FreshnessRequest): boolean {
  if (!result || force) return true;
  const age = now - result.computedAt;
  if (result.error !== undefined) return age >= TTL.error;
  if (result.kind === 'self' && noteChanged) return true;
  const lifetime = result.kind === 'time' || result.kind === 'external' ? TTL.time : TTL.stale;
  return age >= Math.min(lifetime, maxAge);
}
