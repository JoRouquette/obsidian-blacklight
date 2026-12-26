import { blockId, cacheKey, withError, withLinks, type CachedResult, type NoteCache } from '../core/cache';
import { extractBlocks } from '../core/blocks';
import { classify } from '../core/classify';
import { isStale, TTL } from '../core/freshness';
import { JobQueue, PRIORITY, type Job, type Priority } from '../core/queue';
import { HiddenWindowError, type CapturePorts, type NoteInfo } from './ports';

/** How often a queue held by typing is looked at again. */
const RETRY_MS = 1000;

export interface Demand {
  force?: boolean;
  maxAge?: number;
}

/** True when `file` may be the script `dv.view(view)` runs: Dataview resolves it like a link. */
function isScriptOf(file: string, view: string): boolean {
  const name = view.replace(/^(?:\.{0,2}\/)+/, '').toLowerCase();
  const path = `/${file.toLowerCase()}`;
  return path.endsWith(`/${name}.js`) || path.endsWith(`/${name}/view.js`);
}

/** Runs the Dataview blocks of the notes and keeps what they link to. */
export class CaptureEngine {
  private queue = new JobQueue();
  private active = 0;
  private paused = false;
  private stopped = false;
  private cancelRetry?: () => void;
  private waiting: (() => void)[] = [];

  constructor(
    private readonly ports: CapturePorts,
    readonly cache: Map<string, NoteCache>,
    private readonly onChange: (path: string) => void,
    public concurrency = 3,
  ) {}

  request(path: string, priority: Priority, demand: Demand = {}): void {
    if (this.ports.isExcluded(path)) {
      this.forget(path);
      return;
    }
    this.queue.push({ path, priority, ...demand });
    this.pump();
  }

  /** Queues every note that may hold a block to compute. */
  sweep(demand: Demand = {}): void {
    const known = new Set<string>();
    for (const note of this.ports.notes()) {
      known.add(note.path);
      if (this.ports.isExcluded(note.path)) this.forget(note.path);
      else if (demand.force || !this.isUpToDate(note)) this.queue.push({ path: note.path, priority: PRIORITY.background, ...demand });
    }
    for (const path of [...this.cache.keys()]) {
      if (!known.has(path)) this.forget(path);
    }
    this.pump();
  }

  /** A script changed: the notes that call it have to run again. */
  viewChanged(file: string): void {
    for (const [path, note] of this.cache) {
      const calls = note.views?.some((view) => isScriptOf(file, view));
      if (calls || note.dynamicViews) this.request(path, PRIORITY.modified, note.dynamicViews ? { force: true } : {});
    }
  }

  remove(path: string): void {
    this.forget(path);
    this.retarget(path);
  }

  rename(from: string, to: string): void {
    const note = this.cache.get(from);
    this.forget(from);
    this.retarget(from, to);
    if (note) {
      this.cache.set(to, note);
      this.onChange(to);
    }
    if (to.endsWith('.md')) this.request(to, PRIORITY.modified);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.pump();
  }

  stop(): void {
    this.stopped = true;
    this.paused = true;
    this.cancelRetry?.();
    this.cancelRetry = undefined;
    this.queue.clear();
  }

  get pendingCount(): number {
    return this.queue.size;
  }

  /** Resolves once nothing is queued or running. */
  idle(): Promise<void> {
    if (this.queue.isIdle()) return Promise.resolve();
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  pump(): void {
    // A block run on a partial index returns a partial list, and Dataview does not say so.
    while (!this.paused && this.ports.session() !== undefined && this.active < this.concurrency) {
      const job = this.queue.take({
        now: this.ports.now(),
        lastEdit: this.ports.lastEdit(),
        visible: this.ports.isVisible(),
      });
      if (!job) break;
      this.active++;
      void this.process(job)
        .catch((error: unknown) => this.ports.log(`note failed: ${job.path}`, error))
        .finally(() => this.finish(job));
    }
    this.retryLater();
  }

  private finish(job: Job): void {
    this.active--;
    this.queue.done(job.path);
    this.pump();
    if (this.queue.isIdle()) this.waiting.splice(0).forEach((resolve) => resolve());
  }

  /** A held job needs a wake-up call; a hidden window sends its own. */
  private retryLater(): void {
    if (this.cancelRetry || this.paused || this.active > 0 || this.queue.size === 0 || !this.ports.isVisible()) return;
    this.cancelRetry = this.ports.later(RETRY_MS, () => {
      this.cancelRetry = undefined;
      this.pump();
    });
  }

  private forget(path: string): void {
    this.queue.remove(path);
    if (this.cache.delete(path)) this.onChange(path);
  }

  /** Updates the cached links that point to a file that moved or disappeared. */
  private retarget(from: string, to?: string): void {
    for (const [path, note] of this.cache) {
      let touched = false;
      for (const block of Object.values(note.blocks)) {
        if (!block.resolved.includes(from)) continue;
        block.resolved = block.resolved.flatMap((target) => (target !== from ? [target] : to ? [to] : []));
        touched = true;
      }
      if (touched) {
        this.onChange(path);
        this.request(path, PRIORITY.modified, { force: true });
      }
    }
  }

  /** True when the note can be left alone without reading it. */
  private isUpToDate({ path, mtime }: NoteInfo): boolean {
    const note = this.cache.get(path);
    if (!note || note.mtime !== mtime || note.views || note.dynamicViews) return false;
    return Object.values(note.blocks).every((result) => !isStale({ result, now: this.ports.now(), noteChanged: false }));
  }

  private async process(job: Job): Promise<void> {
    const note = this.ports.note(job.path);
    if (!note) {
      this.forget(job.path);
      return;
    }
    const session = this.ports.session();
    const blocks = extractBlocks(await this.ports.read(job.path));
    if (blocks.length === 0) {
      this.forget(job.path);
      return;
    }

    const previous = this.cache.get(job.path);
    const next: NoteCache = { mtime: note.mtime, blocks: {} };
    const views = new Set<string>();
    let interrupted = false;

    for (const block of blocks) {
      if (this.stopped || this.ports.session() !== session || this.ports.isExcluded(job.path)) break;
      const codes: string[] = [];
      for (const view of block.views ?? []) {
        if (view.kind === 'dynamic') {
          next.dynamicViews = true;
          continue;
        }
        views.add(view.path);
        // A missing script is left to Dataview, which reports it if the block gets to the call.
        const code = await this.ports.readView(view.path, job.path);
        if (code !== undefined) codes.push(code);
      }

      const viewCode = codes.length > 0 ? codes.join('\n') : undefined;
      const kind = classify(block, viewCode);
      const key = cacheKey({ block, kind, notePath: job.path, ...(viewCode === undefined ? {} : { viewCode }) });
      // Identical blocks of a note each keep their entry.
      let slot = key;
      for (let copy = 2; slot in next.blocks; copy++) slot = `${key}#${copy}`;
      // A new key means the block or its view changed: the old links stand until the new run succeeds.
      const stored = previous?.blocks[slot];
      const stale = isStale({
        ...(stored ? { result: stored } : {}),
        now: this.ports.now(),
        noteChanged: previous?.mtime !== note.mtime,
        ...(job.force ? { force: true } : {}),
        ...(job.maxAge === undefined ? {} : { maxAge: job.maxAge }),
      });

      let result: CachedResult | undefined = stored;
      if (stale) {
        const id = blockId(block);
        const last = stored ?? Object.values(previous?.blocks ?? {}).find((entry) => entry.block === id);
        const outcome = { key, block: id, kind, ...(last ? { previous: last } : {}) };
        try {
          let links = await this.ports.run(block, job.path);
          // Known links are dropped only after a second pass that renders nothing either.
          if (links.empty && last && last.resolved.length + last.unresolved.length > 0) links = await this.ports.run(block, job.path);
          const { resolved, unresolved } = links;
          result = withLinks({ key, block: id, kind, resolved, unresolved, now: this.ports.now() });
        } catch (error) {
          if (error instanceof HiddenWindowError) {
            interrupted = true;
          } else {
            this.ports.log(`block failed: ${job.path}`, error);
            result = withError({ ...outcome, message: String(error), now: this.ports.now() });
          }
        }
      }
      if (result) next.blocks[slot] = { ...result, span: { start: block.start, end: block.end } };
    }

    // The job may have been made obsolete while it ran.
    if (this.stopped || !this.ports.note(job.path) || this.ports.isExcluded(job.path)) return;
    // Nothing made while Dataview was reloaded or disabled can be trusted.
    if (interrupted || this.ports.session() !== session) {
      this.queue.push(job);
      return;
    }
    if (views.size > 0) next.views = [...views];
    this.cache.set(job.path, next);
    this.onChange(job.path);
  }
}

/** The demand made for the note on screen. */
export const OPEN_DEMAND: Demand = { maxAge: TTL.open };
