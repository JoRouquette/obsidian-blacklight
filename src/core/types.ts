/** A point in a note, as Obsidian records it: zero-based line and column, offset in characters. */
export interface Point {
  line: number;
  col: number;
  offset: number;
}

export interface Span {
  start: Point;
  end: Point;
}

export type BlockLanguage = 'dataview' | 'dataviewjs';

/** The `dv.view` script a block calls: a literal path, or a path computed at run time. */
export type ViewCall = { kind: 'literal'; path: string } | { kind: 'dynamic' };

export interface Block extends Span {
  language: BlockLanguage;
  code: string;
  /** The `dv.view` calls of the block, in order. */
  views?: ViewCall[];
}
