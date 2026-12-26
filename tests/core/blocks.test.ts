import { describe, expect, it } from 'vitest';

import { extractBlocks } from '../../src/core/blocks';

const lines = (...rows: string[]): string => rows.join('\n');

describe('extractBlocks', () => {
  it('returns the language, code and position of a block', () => {
    const text = lines('Intro', '```dataview', 'LIST', '```', 'End');

    const [block] = extractBlocks(text);

    expect(block?.language).toBe('dataview');
    expect(block?.code).toBe('LIST');
    expect(block?.start).toEqual({ line: 1, col: 0, offset: 6 });
    expect(block?.end).toEqual({ line: 3, col: 3, offset: text.indexOf('\nEnd') });
  });

  it('keeps offsets exact with CRLF line endings', () => {
    const text = 'a\r\n```dataviewjs\r\ndv.list([])\r\n```\r\nb';

    const [block] = extractBlocks(text);

    expect(block?.code).toBe('dv.list([])');
    expect(text.slice(block?.start.offset, block?.end.offset)).toBe('```dataviewjs\r\ndv.list([])\r\n```');
  });

  it('reads blocks inside quotes and callouts', () => {
    const text = lines('> [!info] Title', '> ```dataview', '> LIST', '> FROM "x"', '> ```');

    expect(extractBlocks(text).map((block) => block.code)).toEqual(['LIST\nFROM "x"']);
  });

  it('accepts tildes and longer fences', () => {
    const text = lines('~~~~dataview', 'LIST', '~~~', '~~~~');

    expect(extractBlocks(text).map((block) => block.code)).toEqual(['LIST\n~~~']);
  });

  it('ignores a dataview fence nested in another code block', () => {
    const text = lines('````md', '```dataview', 'LIST', '```', '````');

    expect(extractBlocks(text)).toEqual([]);
  });

  it('ignores an unclosed block', () => {
    expect(extractBlocks(lines('```dataview', 'LIST'))).toEqual([]);
  });

  it('ignores other languages', () => {
    expect(extractBlocks(lines('```js', 'dv.list([])', '```'))).toEqual([]);
  });

  it('stops a quoted block when the quote ends', () => {
    const text = lines('> ```dataview', '> LIST', '', '```dataview', 'TABLE', '```');

    expect(extractBlocks(text).map((block) => block.code)).toEqual(['TABLE']);
  });

  it('reports the literal path of a view', () => {
    const text = lines('```dataviewjs', 'await dv.view("views/list", {a: 1})', '```');

    expect(extractBlocks(text)[0]?.views).toEqual([{ kind: 'literal', path: 'views/list' }]);
  });

  it('reports a computed view path as dynamic', () => {
    const text = lines('```dataviewjs', 'await dv.view(base + "/list")', '```');

    expect(extractBlocks(text)[0]?.views).toEqual([{ kind: 'dynamic' }]);
  });

  it('reports every view a block calls, in order', () => {
    const text = lines('```dataviewjs', 'await dv.view("a")', 'await dv.view(x)', "await dv.view('b/c', 1)", '```');

    expect(extractBlocks(text)[0]?.views).toEqual([{ kind: 'literal', path: 'a' }, { kind: 'dynamic' }, { kind: 'literal', path: 'b/c' }]);
  });
});
