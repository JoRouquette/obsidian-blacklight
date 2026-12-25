import type { NoteCache } from '../core/cache';
import { LinkLedger, type LinkMap } from '../core/ledger';

/** The two inventories the graph and the command line read. */
export interface LinkInventories {
  resolvedLinks: LinkMap;
  unresolvedLinks: LinkMap;
}

export interface InventoryContext {
  exists: (path: string) => boolean;
  resolve: (linkpath: string, sourcePath: string) => string | null;
}

/** What the cache says each note links to, checked against the vault as it is now. */
export function wantedLinks(cache: Map<string, NoteCache>, { exists, resolve }: InventoryContext): { resolved: LinkMap; unresolved: LinkMap } {
  const resolved: LinkMap = {};
  const unresolved: LinkMap = {};
  const add = (map: LinkMap, source: string, target: string): void => {
    const links = (map[source] ??= {});
    links[target] = (links[target] ?? 0) + 1;
  };

  for (const [source, note] of cache) {
    if (!exists(source)) continue;
    for (const block of Object.values(note.blocks)) {
      for (const target of block.resolved) {
        if (exists(target)) add(resolved, source, target);
      }
      for (const text of block.unresolved) {
        // The target may have been created since the block ran.
        const target = resolve(text, source);
        if (target === null) add(unresolved, source, text);
        else add(resolved, source, target);
      }
    }
  }
  return { resolved, unresolved };
}

/** Keeps the inventories in line with the cache, and able to get back to what they were. */
export class Injector {
  private resolved = new LinkLedger();
  private unresolved = new LinkLedger();
  private signature = '';

  /** Returns true when what a reader of the inventories sees has changed. */
  apply(inventories: LinkInventories, cache: Map<string, NoteCache>, context: InventoryContext): boolean {
    const intact = this.resolved.isIntact(inventories.resolvedLinks) && this.unresolved.isIntact(inventories.unresolvedLinks);
    const wanted = wantedLinks(cache, context);
    const signature = JSON.stringify(wanted);
    const changed = !intact || signature !== this.signature;
    this.signature = signature;
    this.resolved.apply(inventories.resolvedLinks, wanted.resolved);
    this.unresolved.apply(inventories.unresolvedLinks, wanted.unresolved);
    return changed;
  }

  /** `resolvedLinks` as Obsidian alone would have it. */
  nativeLinks(inventories: LinkInventories): LinkMap {
    return this.resolved.without(inventories.resolvedLinks);
  }

  remove(inventories: LinkInventories): void {
    this.resolved.clear(inventories.resolvedLinks);
    this.unresolved.clear(inventories.unresolvedLinks);
    this.signature = '';
  }
}
