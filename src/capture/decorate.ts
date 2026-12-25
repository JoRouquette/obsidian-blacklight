import type { NoteCache } from '../core/cache';
import type { LinkMap } from '../core/ledger';
import { buildSyntheticLinks, type BlockLinks, type LinkResolver, type SyntheticLink } from '../core/links';

/** The parts of the metadata of a note that hold links. */
export interface LinkMetadata {
  links?: { link: string }[];
  embeds?: { link: string }[];
  frontmatterLinks?: { link: string }[];
}

export interface DecorationContext {
  cache: Map<string, NoteCache>;
  resolvedLinks: LinkMap;
  unresolvedLinks: LinkMap;
  resolve: LinkResolver;
  mtime(path: string): number | undefined;
}

function blockLinks(note: NoteCache, path: string, { resolvedLinks, unresolvedLinks, resolve }: DecorationContext): BlockLinks[] {
  return Object.values(note.blocks).flatMap(({ span, resolved, unresolved }) => {
    if (!span) return [];
    const found = unresolved.map((text) => ({ text, target: resolve(text, path) }));
    const targets = [...resolved, ...found.flatMap(({ target }) => (target === null ? [] : [target]))];
    return [
      {
        // Only what the inventories show, so that panels and graph never disagree.
        resolved: targets.filter((target) => resolvedLinks[path]?.[target] !== undefined),
        unresolved: found.flatMap(({ text, target }) => (target === null && unresolvedLinks[path]?.[text] !== undefined ? [text] : [])),
        position: span,
      },
    ];
  });
}

/**
 * Returns the metadata with the captured links added, or the metadata itself.
 * A note modified since its capture is left alone: the positions are wrong, and Dataview,
 * which indexes a note as soon as it changes, must not read back what its own blocks wrote.
 */
export function withCapturedLinks<T extends LinkMetadata>(path: string, metadata: T, context: DecorationContext): T {
  const note = context.cache.get(path);
  if (!note || context.mtime(path) !== note.mtime) return metadata;
  const native = [...(metadata.links ?? []), ...(metadata.embeds ?? []), ...(metadata.frontmatterLinks ?? [])];
  const added: SyntheticLink[] = buildSyntheticLinks({
    sourcePath: path,
    blocks: blockLinks(note, path, context),
    nativeLinks: native.map((link) => link.link),
    resolve: context.resolve,
  });
  return added.length === 0 ? metadata : { ...metadata, links: [...(metadata.links ?? []), ...added] };
}
