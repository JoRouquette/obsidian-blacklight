export const PRIORITY = { open: 0, modified: 1, background: 2 } as const;

export type Priority = (typeof PRIORITY)[keyof typeof PRIORITY];

/** The background waits this long after the last keystroke. */
export const EDIT_PAUSE_MS = 3000;

export interface Job {
  path: string;
  priority: Priority;
  force?: boolean;
  maxAge?: number;
}

export interface Conditions {
  now: number;
  lastEdit: number;
  /** A hidden window renders nothing, and Dataview does not say so. */
  visible: boolean;
}

function merge(previous: Job | undefined, next: Job): Job {
  if (!previous) return { ...next };
  const merged: Job = { path: next.path, priority: Math.min(previous.priority, next.priority) as Priority };
  if (previous.force || next.force) merged.force = true;
  const maxAge = Math.min(previous.maxAge ?? Infinity, next.maxAge ?? Infinity);
  if (maxAge !== Infinity) merged.maxAge = maxAge;
  return merged;
}

/** One pending job per note; a note asked for while it runs is run again afterwards. */
export class JobQueue {
  // A Map keeps insertion order, which breaks ties between equal priorities.
  private pending = new Map<string, Job>();
  private running = new Set<string>();
  private again = new Map<string, Job>();

  get size(): number {
    return this.pending.size;
  }

  isIdle(): boolean {
    return this.pending.size === 0 && this.running.size === 0;
  }

  push(job: Job): void {
    const target = this.running.has(job.path) ? this.again : this.pending;
    target.set(job.path, merge(target.get(job.path), job));
  }

  take({ now, lastEdit, visible }: Conditions): Job | undefined {
    if (!visible) return undefined;
    const typing = now - lastEdit < EDIT_PAUSE_MS;
    let best: Job | undefined;
    for (const job of this.pending.values()) {
      if (typing && job.priority === PRIORITY.background) continue;
      if (!best || job.priority < best.priority) best = job;
    }
    if (!best) return undefined;
    this.pending.delete(best.path);
    this.running.add(best.path);
    return best;
  }

  done(path: string): void {
    this.running.delete(path);
    const next = this.again.get(path);
    if (!next) return;
    this.again.delete(path);
    this.push(next);
  }

  /** Forgets a note that was deleted or renamed. */
  remove(path: string): void {
    this.pending.delete(path);
    this.again.delete(path);
  }

  clear(): void {
    this.pending.clear();
    this.again.clear();
  }
}
