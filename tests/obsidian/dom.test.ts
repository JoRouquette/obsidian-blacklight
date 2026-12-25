import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QUIET_MS, SETTLE_MAX_MS, settle } from '../../src/obsidian/dom';

let mutate: () => void = () => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(callback: () => void) {
        mutate = callback;
      }
      observe(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function watch(childNodes: unknown[]) {
  const state = { settled: false };
  void settle({ childNodes } as unknown as HTMLElement).then(() => (state.settled = true));
  return state;
}

describe('settle', () => {
  it('does not take an empty container for a finished rendering', async () => {
    const state = watch([]);

    await vi.advanceTimersByTimeAsync(SETTLE_MAX_MS - 1);
    expect(state.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.settled).toBe(true);
  });

  it('waits for quiet once something appears', async () => {
    const nodes: unknown[] = [];
    const state = watch(nodes);
    await vi.advanceTimersByTimeAsync(500);

    nodes.push({});
    mutate();
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
    mutate();
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
    expect(state.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(state.settled).toBe(true);
  });
});
