import type { Block, BlockLanguage, ViewCall } from './types';

const QUOTE = /^(?:[ \t]*>)+[ \t]?/;
const OPENING = /^([ \t]*)(`{3,}|~{3,})[ \t]*(\S*)/;
const VIEW_CALL = /\bdv\.view\(\s*(?:(["'`])((?:(?!\1)[^$\\\n])+)\1\s*[,)])?/g;

interface Line {
  text: string;
  start: number;
  number: number;
}

interface OpenFence {
  marker: string;
  indent: number;
  depth: number;
  language: string;
  first: Line;
  code: string[];
}

function splitLines(text: string): Line[] {
  let offset = 0;
  return text.split('\n').map((raw, number) => {
    const line = { text: raw.endsWith('\r') ? raw.slice(0, -1) : raw, start: offset, number };
    offset += raw.length + 1;
    return line;
  });
}

/** Removes the quote markers of a line and counts them. */
function unquote(text: string): { depth: number; body: string } {
  const prefix = QUOTE.exec(text)?.[0] ?? '';
  return { depth: prefix.split('>').length - 1, body: text.slice(prefix.length) };
}

function closes(fence: OpenFence, body: string): boolean {
  const trimmed = body.trim();
  return trimmed.length >= fence.marker.length && trimmed === fence.marker.charAt(0).repeat(trimmed.length);
}

function findViewCalls(code: string): ViewCall[] {
  return Array.from(code.matchAll(VIEW_CALL), (match): ViewCall => {
    const path = match[2];
    return path === undefined ? { kind: 'dynamic' } : { kind: 'literal', path };
  });
}

function isDataview(language: string): language is BlockLanguage {
  return language === 'dataview' || language === 'dataviewjs';
}

function toBlock(fence: OpenFence, last: Line): Block | undefined {
  if (!isDataview(fence.language)) return undefined;
  const code = fence.code.join('\n');
  const views = fence.language === 'dataviewjs' ? findViewCalls(code) : [];
  return {
    language: fence.language,
    code,
    start: { line: fence.first.number, col: 0, offset: fence.first.start },
    end: { line: last.number, col: last.text.length, offset: last.start + last.text.length },
    ...(views.length > 0 ? { views } : {}),
  };
}

/** Finds the closed `dataview` and `dataviewjs` blocks of a note, quoted ones included. */
export function extractBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let fence: OpenFence | undefined;

  for (const line of splitLines(text)) {
    const { depth, body } = unquote(line.text);

    // A quoted fence ends with its quote.
    if (fence && depth < fence.depth) fence = undefined;

    if (fence) {
      // Deeper quote markers belong to the code, so only the fence depth is removed.
      const content = depth === fence.depth ? body : line.text;
      if (depth === fence.depth && closes(fence, content)) {
        const block = toBlock(fence, line);
        if (block) blocks.push(block);
        fence = undefined;
      } else {
        fence.code.push(content.slice(Math.min(fence.indent, content.length - content.trimStart().length)));
      }
      continue;
    }

    const opening = OPENING.exec(body);
    if (opening) {
      const [, indent = '', marker = '', language = ''] = opening;
      fence = { marker, indent: indent.length, depth, language, first: line, code: [] };
    }
  }

  return blocks;
}
