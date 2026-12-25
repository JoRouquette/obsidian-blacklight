import type { Span } from './types';

/** Returns the path of the file a link text designates from a note, or null. */
export type LinkResolver = (linkpath: string, sourcePath: string) => string | null;

export interface BlockLinks {
  /** Paths of the existing files the block links to. */
  resolved: string[];
  /** Link texts that designate no file. */
  unresolved: string[];
  position: Span;
}

export interface SyntheticLink {
  link: string;
  original: string;
  displayText: string;
  position: Span;
}

export interface SyntheticLinkRequest {
  sourcePath: string;
  blocks: BlockLinks[];
  /** Link texts already written in the note. */
  nativeLinks: string[];
  resolve: LinkResolver;
}

const stripExtension = (path: string): string => path.replace(/\.md$/, '');
const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export const linkTarget = (link: string): string => (link.split(/[#|]/)[0] ?? '').trim();

/** The shortest link text that designates this file from this note. */
function linkTextFor(path: string, sourcePath: string, resolve: LinkResolver): string {
  const short = stripExtension(fileName(path));
  return resolve(short, sourcePath) === path ? short : stripExtension(path);
}

/** Builds the links to add to a note: one per block and target, never for a target the note already links. */
export function buildSyntheticLinks({ sourcePath, blocks, nativeLinks, resolve }: SyntheticLinkRequest): SyntheticLink[] {
  const written = new Set(
    nativeLinks.map((link) => resolve(linkTarget(link), sourcePath) ?? linkTarget(link)),
  );
  const links: SyntheticLink[] = [];

  for (const block of blocks) {
    const targets = new Map<string, string>();
    for (const path of block.resolved) targets.set(path, linkTextFor(path, sourcePath, resolve));
    for (const text of block.unresolved) targets.set(text, text);

    for (const [target, link] of targets) {
      if (written.has(target)) continue;
      links.push({
        link,
        original: `[[${link}]]`,
        displayText: stripExtension(fileName(link)),
        position: block.position,
      });
    }
  }

  return links;
}
