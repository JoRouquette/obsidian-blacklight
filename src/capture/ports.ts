import type { Block } from '../core/types';

export interface NoteInfo {
  path: string;
  mtime: number;
}

export interface RenderedLinks {
  resolved: string[];
  unresolved: string[];
  /** Nothing was rendered in time: the absence of links proves nothing. */
  empty?: boolean;
}

/** The window could not render, so the result of the run means nothing. */
export class HiddenWindowError extends Error {
  constructor() {
    super('window hidden during rendering');
    this.name = 'HiddenWindowError';
  }
}

/** Everything the capture needs from the application. */
export interface CapturePorts {
  notes(): NoteInfo[];
  note(path: string): NoteInfo | undefined;
  read(path: string): Promise<string>;
  /** Source of the script `dv.view` would run from this note, or undefined when there is none. */
  readView(view: string, notePath: string): Promise<string | undefined>;
  run(block: Block, notePath: string): Promise<RenderedLinks>;
  now(): number;
  isVisible(): boolean;
  /** The index of Dataview once complete; another object after each of its reloads. */
  session(): object | undefined;
  lastEdit(): number;
  isExcluded(path: string): boolean;
  /** Calls `task` once after `ms`, and returns how to cancel it. */
  later(ms: number, task: () => void): () => void;
  log(message: string, error?: unknown): void;
}
