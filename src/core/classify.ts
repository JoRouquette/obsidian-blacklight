import type { Block } from './types';

/** What a block result depends on, from the most volatile to the least. */
export type BlockKind = 'external' | 'time' | 'self' | 'plain';

const EXTERNAL = /\bvault\.|\bfetch\(|\brequire\(|\bapp\.|\bwindow\./;
const TIME = /Date\.now|new Date|moment\(|dv\.date\(|\btoday\b|\bnow\b/i;
/** `[[]]` is how a Dataview query designates the current note. */
const SELF = /dv\.current\(|\bthis\b|\binput\b|\[\[\]\]/;

/** Classifies a block from its code and the code of the views it calls. */
export function classify(block: Pick<Block, 'code' | 'views'>, viewCode = ''): BlockKind {
  // A computed view path can reach anything.
  if (block.views?.some((view) => view.kind === 'dynamic')) return 'external';
  const code = `${block.code}\n${viewCode}`;
  if (EXTERNAL.test(code)) return 'external';
  if (TIME.test(code)) return 'time';
  if (SELF.test(code)) return 'self';
  return 'plain';
}
