import { HiddenWindowError, type RenderedLinks } from '../capture/ports';
import type { Block } from '../core/types';

/** The two functions of the Dataview API that render a block. */
export interface DataviewApi {
  execute(source: string, container: HTMLElement, component: unknown, filePath: string): unknown;
  executeJs(code: string, container: HTMLElement, component: unknown, filePath: string): unknown;
}

export const RENDER_TIMEOUT_MS = 10_000;

export interface RenderHost {
  dataview(): DataviewApi | undefined;
  /** A detached container, and the component that owns what is rendered in it. */
  open(): { container: HTMLElement; component: unknown; close: () => void };
  /** Resolves once the container has stopped changing. */
  settle(container: HTMLElement): Promise<void>;
  isVisible(): boolean;
  /** Changes each time the window is hidden. */
  hiddenEpoch(): number;
  resolve(linkpath: string, sourcePath: string): string | null;
  timeout(ms: number): { done: Promise<never>; cancel(): void };
}

function collectLinks(container: HTMLElement, notePath: string, host: RenderHost): RenderedLinks {
  const resolved = new Set<string>();
  const unresolved = new Set<string>();
  for (const anchor of Array.from(container.querySelectorAll('a.internal-link'))) {
    const raw = anchor.getAttribute('data-href') ?? anchor.getAttribute('href') ?? '';
    const linkpath = (raw.split(/[#|]/)[0] ?? '').trim();
    if (!linkpath) continue;
    const target = host.resolve(linkpath, notePath);
    if (target === null) unresolved.add(linkpath);
    else resolved.add(target);
  }
  return { resolved: [...resolved], unresolved: [...unresolved] };
}

/** What a calendar with no date to show writes as an error. */
const EMPTY_CALENDAR = 'Dataview: Query returned 0 results.';

/** Dataview does not throw: it writes the error in what it renders. */
function renderedError(container: HTMLElement): string | undefined {
  const isEmptyCalendar = (found: Element): boolean => found.textContent?.trim() === EMPTY_CALENDAR;
  const first = container.querySelector('.dataview-error');
  // Another error may follow that of an empty calendar.
  const node = first && isEmptyCalendar(first) ? Array.from(container.querySelectorAll('.dataview-error')).find((found) => !isEmptyCalendar(found)) : first;
  if (first && !node) return undefined;
  // The box holds the "no results" messages: an empty result is a result.
  if (!node && container.querySelector('.dataview-error-box')) return undefined;
  const text = (node ?? container).textContent?.trim() ?? '';
  if (!node && !/^(Dataview|Evaluation Error)/i.test(text)) return undefined;
  return text.replace(/\s+/g, ' ').slice(0, 160);
}

/** Renders a block out of the screen and returns the links it shows. */
export async function runBlock(host: RenderHost, block: Block, notePath: string): Promise<RenderedLinks> {
  const epoch = host.hiddenEpoch();
  const isHidden = (): boolean => !host.isVisible() || host.hiddenEpoch() !== epoch;
  if (isHidden()) throw new HiddenWindowError();
  const api = host.dataview();
  if (!api) throw new Error('Dataview is not available');

  const { container, component, close } = host.open();
  const limit = host.timeout(RENDER_TIMEOUT_MS);
  try {
    const run =
      block.language === 'dataviewjs'
        ? api.executeJs(block.code, container, component, notePath)
        : api.execute(block.code, container, component, notePath);
    await Promise.race([Promise.resolve(run), limit.done]);
    await host.settle(container);
    // A hidden window renders partially and reports no error.
    if (isHidden()) throw new HiddenWindowError();
    const error = renderedError(container);
    if (error !== undefined) throw new Error(error);
    if (container.childNodes.length === 0) return { resolved: [], unresolved: [], empty: true };
    return collectLinks(container, notePath, host);
  } finally {
    limit.cancel();
    close();
  }
}
