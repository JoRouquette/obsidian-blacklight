import { describe, expect, it } from 'vitest';

import { classify } from '../../src/core/classify';

const block = (code: string, view?: { kind: 'literal'; path: string } | { kind: 'dynamic' }) => ({
  code,
  ...(view ? { views: [view] } : {}),
});

describe('classify', () => {
  it('is plain when nothing ties the result to the note, the clock or the app', () => {
    expect(classify(block('LIST FROM "folder"'))).toBe('plain');
  });

  it.each(['dv.current().file', 'LIST WHERE file = this.file', 'const a = input.tag', 'LIST FROM [[]]', 'LIST FROM outgoing([[]])'])(
    'is self when the current note is read: %s',
    (code) => {
      expect(classify(block(code))).toBe('self');
    },
  );

  it.each(['Date.now()', 'new Date()', 'moment()', 'dv.date("x")', 'WHERE day = date(today)'])('is time: %s', (code) => {
    expect(classify(block(code))).toBe('time');
  });

  it.each(['app.vault.getFiles()', 'await fetch(url)', 'require("x")', 'window.foo'])('is external: %s', (code) => {
    expect(classify(block(code))).toBe('external');
  });

  it('takes the first matching class, external before time before self', () => {
    expect(classify(block('app.x; new Date(); this'))).toBe('external');
    expect(classify(block('new Date(); this'))).toBe('time');
  });

  it('reads the code of the view the block calls', () => {
    const call = block('await dv.view("v")', { kind: 'literal', path: 'v' });

    expect(classify(call, 'dv.list([dv.current().file.link])')).toBe('self');
    expect(classify(call, 'app.vault.getFiles()')).toBe('external');
  });

  it('is external when the view cannot be known before running', () => {
    expect(classify(block('await dv.view(x)', { kind: 'dynamic' }))).toBe('external');
  });

  it('is external when any of the views cannot be known before running', () => {
    expect(classify({ code: '', views: [{ kind: 'literal', path: 'v' }, { kind: 'dynamic' }] })).toBe('external');
  });
});
