import { describe, expect, it } from 'vitest';

import { LinkLedger, type LinkMap } from '../../src/core/ledger';

describe('LinkLedger', () => {
  it('removes exactly what it added', () => {
    const map: LinkMap = { 'A.md': { 'B.md': 1 } };
    const before = structuredClone(map);
    const ledger = new LinkLedger();

    ledger.apply(map, { 'A.md': { 'C.md': 2 }, 'D.md': { 'B.md': 1 } });
    expect(map).toEqual({ 'A.md': { 'B.md': 1, 'C.md': 2 }, 'D.md': { 'B.md': 1 } });
    ledger.clear(map);

    expect(map).toEqual(before);
  });

  it('never touches a native link to the same target', () => {
    const map: LinkMap = { 'A.md': { 'B.md': 3 } };
    const ledger = new LinkLedger();

    ledger.apply(map, { 'A.md': { 'B.md': 1 } });
    ledger.clear(map);

    expect(map).toEqual({ 'A.md': { 'B.md': 3 } });
  });

  it('leaves a source alone once its links object was replaced', () => {
    const map: LinkMap = {};
    const ledger = new LinkLedger();
    ledger.apply(map, { 'A.md': { 'B.md': 1 } });

    map['A.md'] = { 'B.md': 1 };
    ledger.clear(map);

    expect(map).toEqual({ 'A.md': { 'B.md': 1 } });
  });

  it('keeps a link whose count changed since it was added', () => {
    const map: LinkMap = {};
    const ledger = new LinkLedger();
    ledger.apply(map, { 'A.md': { 'B.md': 1 } });

    const links = map['A.md'];
    if (links) links['B.md'] = 2;
    ledger.clear(map);

    expect(map).toEqual({ 'A.md': { 'B.md': 2 } });
  });

  it('gives a copy without its additions and leaves the map as it is', () => {
    const map: LinkMap = { 'A.md': { 'B.md': 1 } };
    const ledger = new LinkLedger();
    ledger.apply(map, { 'A.md': { 'C.md': 1 }, 'D.md': { 'B.md': 1 } });

    expect(ledger.without(map)).toEqual({ 'A.md': { 'B.md': 1 } });
    expect(map).toEqual({ 'A.md': { 'B.md': 1, 'C.md': 1 }, 'D.md': { 'B.md': 1 } });
  });

  it('knows when an addition disappeared', () => {
    const map: LinkMap = {};
    const ledger = new LinkLedger();
    ledger.apply(map, { 'A.md': { 'B.md': 1 } });
    expect(ledger.isIntact(map)).toBe(true);

    map['A.md'] = {};

    expect(ledger.isIntact(map)).toBe(false);
  });

  it('replaces its previous additions on the next apply', () => {
    const map: LinkMap = {};
    const ledger = new LinkLedger();

    ledger.apply(map, { 'A.md': { 'B.md': 1 } });
    ledger.apply(map, { 'A.md': { 'C.md': 1 } });

    expect(map).toEqual({ 'A.md': { 'C.md': 1 } });
  });
});
