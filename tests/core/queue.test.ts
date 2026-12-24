import { describe, expect, it } from 'vitest';

import { EDIT_PAUSE_MS, JobQueue, PRIORITY } from '../../src/core/queue';

const idle = { now: 100_000, lastEdit: 0, visible: true };
const drain = (queue: JobQueue) => {
  const paths: string[] = [];
  for (let job = queue.take(idle); job; job = queue.take(idle)) paths.push(job.path);
  return paths;
};

describe('JobQueue', () => {
  it('serves the open note, then modified notes, then the background, oldest first', () => {
    const queue = new JobQueue();
    queue.push({ path: 'bg1', priority: PRIORITY.background });
    queue.push({ path: 'mod', priority: PRIORITY.modified });
    queue.push({ path: 'bg2', priority: PRIORITY.background });
    queue.push({ path: 'open', priority: PRIORITY.open });

    expect(drain(queue)).toEqual(['open', 'mod', 'bg1', 'bg2']);
  });

  it('holds one job per note, with the strongest demand', () => {
    const queue = new JobQueue();
    queue.push({ path: 'a', priority: PRIORITY.background, force: true });
    queue.push({ path: 'a', priority: PRIORITY.open, maxAge: 5 });
    queue.push({ path: 'a', priority: PRIORITY.modified, maxAge: 9 });

    expect(queue.take(idle)).toEqual({ path: 'a', priority: PRIORITY.open, force: true, maxAge: 5 });
    expect(queue.take(idle)).toBeUndefined();
  });

  it('runs a note again when asked while it runs', () => {
    const queue = new JobQueue();
    queue.push({ path: 'a', priority: PRIORITY.open });
    queue.take(idle);
    queue.push({ path: 'a', priority: PRIORITY.modified });

    expect(queue.take(idle)).toBeUndefined();
    queue.done('a');
    expect(queue.take(idle)?.path).toBe('a');
    queue.done('a');
    expect(queue.isIdle()).toBe(true);
  });

  it('holds the background while the user types, not the rest', () => {
    const queue = new JobQueue();
    queue.push({ path: 'bg', priority: PRIORITY.background });
    const typing = { now: 100_000, lastEdit: 100_000 - EDIT_PAUSE_MS + 1, visible: true };

    expect(queue.take(typing)).toBeUndefined();
    queue.push({ path: 'open', priority: PRIORITY.open });
    expect(queue.take(typing)?.path).toBe('open');
    expect(queue.take({ ...typing, now: typing.lastEdit + EDIT_PAUSE_MS })?.path).toBe('bg');
  });

  it('serves nothing while the window is hidden', () => {
    const queue = new JobQueue();
    queue.push({ path: 'a', priority: PRIORITY.open });

    expect(queue.take({ ...idle, visible: false })).toBeUndefined();
    expect(queue.size).toBe(1);
  });

  it('forgets a removed note', () => {
    const queue = new JobQueue();
    queue.push({ path: 'a', priority: PRIORITY.open });
    queue.remove('a');

    expect(queue.isIdle()).toBe(true);
  });
});
