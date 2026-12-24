import { describe, expect, it } from 'vitest';

import { isStale, TTL } from '../../src/core/freshness';
import type { BlockKind } from '../../src/core/classify';

const start = 1_000_000;
const stale = (kind: BlockKind, age: number, over: Partial<Parameters<typeof isStale>[0]> = {}) =>
  isStale({ result: { kind, computedAt: start }, now: start + age, noteChanged: false, ...over });

describe('isStale', () => {
  it('is stale without a result', () => {
    expect(isStale({ now: start, noteChanged: false })).toBe(true);
  });

  it.each([
    ['plain', TTL.stale],
    ['self', TTL.stale],
    ['time', TTL.time],
    ['external', TTL.time],
  ] as const)('keeps a %s result for its lifetime', (kind, lifetime) => {
    expect(stale(kind, lifetime - 1)).toBe(false);
    expect(stale(kind, lifetime)).toBe(true);
  });

  it('refreshes sooner for the open note', () => {
    expect(stale('plain', TTL.open, { maxAge: TTL.open })).toBe(true);
  });

  it('recomputes a self result when the note changed, not a plain one', () => {
    expect(stale('self', 1, { noteChanged: true })).toBe(true);
    expect(stale('plain', 1, { noteChanged: true })).toBe(false);
  });

  it('recomputes on demand', () => {
    expect(stale('plain', 1, { force: true })).toBe(true);
  });

  it('retries an error only after a while, whatever changed', () => {
    const failed = { kind: 'self' as const, computedAt: start, error: 'boom' };

    expect(isStale({ result: failed, now: start + 1, noteChanged: true })).toBe(false);
    expect(isStale({ result: failed, now: start + TTL.error, noteChanged: false })).toBe(true);
    expect(isStale({ result: failed, now: start + 1, noteChanged: false, force: true })).toBe(true);
  });
});
