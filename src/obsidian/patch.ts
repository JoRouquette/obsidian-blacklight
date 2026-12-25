type Lookup = (this: unknown, argument: unknown) => unknown;

const METHODS = ['getFileCache', 'getCache'] as const;

export type Decorate = (path: string, metadata: object) => object;

function pathOf(argument: unknown): string | undefined {
  if (typeof argument === 'string') return argument;
  const path = (argument as { path?: unknown } | null)?.path;
  return typeof path === 'string' ? path : undefined;
}

/**
 * Returns a view of the app whose `getFileCache` and `getCache` pass through `decorate`,
 * or undefined when these functions are not there. The real cache is not modified: everything
 * that does not receive this view (link rewriting, link resolution, Dataview) reads it as before.
 * An error in the decoration yields the original result.
 */
export function decoratedApp<T extends { metadataCache: object }>(app: T, decorate: Decorate): T | undefined {
  const cache = app.metadataCache as Record<string, unknown>;
  if (!METHODS.every((name) => typeof cache[name] === 'function')) return undefined;

  const view = Object.create(cache) as Record<string, unknown>;
  for (const name of METHODS) {
    view[name] = (argument: unknown): unknown => {
      const result = (cache[name] as Lookup).call(cache, argument);
      const path = pathOf(argument);
      if (path === undefined || typeof result !== 'object' || result === null) return result;
      try {
        return decorate(path, result);
      } catch (error) {
        console.error('Blacklight: links not added', error);
        return result;
      }
    };
  }
  return Object.create(app, { metadataCache: { value: view } }) as T;
}

/**
 * Makes `component.app` be `app` while `method` runs. Returns how to undo it,
 * or undefined when the method is not there.
 */
export function useAppDuring(component: object, method: string, app: unknown): (() => void) | undefined {
  const api = component as Record<string, unknown>;
  const original = api[method] as ((this: unknown, ...args: unknown[]) => unknown) | undefined;
  if (typeof original !== 'function') return undefined;

  const own = Object.prototype.hasOwnProperty.call(api, method);
  let active = true;
  const patched = function (this: { app: unknown }, ...args: unknown[]): unknown {
    if (!active) return original.apply(this, args);
    const real = this.app;
    this.app = app;
    try {
      return original.apply(this, args);
    } finally {
      this.app = real;
    }
  };
  api[method] = patched;

  return () => {
    active = false;
    // Another plugin may have wrapped ours since: ours then stays, and passes through.
    if (api[method] !== patched) return;
    if (own) api[method] = original;
    else delete api[method];
  };
}
