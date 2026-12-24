/** The shape of `resolvedLinks` and `unresolvedLinks`: source path, then target, then count. */
export type LinkMap = Record<string, Record<string, number>>;

interface Addition {
  links: Record<string, number>;
  created: boolean;
  added: Map<string, number>;
}

/** Records what was added to a link map so that it can be removed without touching anything else. */
export class LinkLedger {
  private additions = new Map<string, Addition>();

  /** Replaces the previous additions with `wanted`. Existing targets are left untouched. */
  apply(map: LinkMap, wanted: LinkMap): void {
    this.clear(map);
    for (const [source, targets] of Object.entries(wanted)) {
      const created = map[source] === undefined;
      const links = (map[source] ??= {});
      const added = new Map<string, number>();
      for (const [target, count] of Object.entries(targets)) {
        if (links[target] !== undefined) continue;
        links[target] = count;
        added.set(target, count);
      }
      this.additions.set(source, { links, created, added });
    }
  }

  /** False once something that was added is not in the map any more. */
  isIntact(map: LinkMap): boolean {
    return [...this.additions].every(
      ([source, { links, added }]) => map[source] === links && [...added.keys()].every((target) => links[target] !== undefined),
    );
  }

  /** Removes the additions that are still in place. */
  clear(map: LinkMap): void {
    for (const [source, { links, created, added }] of this.additions) {
      // A replaced object was rebuilt by Obsidian: it holds none of the additions.
      if (map[source] !== links) continue;
      for (const [target, count] of added) {
        if (links[target] === count) delete links[target];
      }
      if (created && Object.keys(links).length === 0) delete map[source];
    }
    this.additions.clear();
  }
}
