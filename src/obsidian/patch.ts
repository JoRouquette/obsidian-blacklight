type Lookup = (this: unknown, argument: unknown) => unknown;

const METHODS = ['getFileCache', 'getCache'] as const;

export type Decorate = (path: string, metadata: object) => object;

function pathOf(argument: unknown): string | undefined {
  if (typeof argument === 'string') return argument;
  const path = (argument as { path?: unknown } | null)?.path;
  return typeof path === 'string' ? path : undefined;
}

/**
 * Passes what `getFileCache` and `getCache` return through `decorate`.
 * Returns how to undo it, or undefined when the functions are not there.
 * An error in the decoration yields the original result.
 */
export function patchMetadataLookups(target: object, decorate: Decorate): (() => void) | undefined {
  const api = target as Record<string, unknown>;
  if (!METHODS.every((name) => typeof api[name] === 'function')) return undefined;

  let active = true;
  const undo = METHODS.map((name) => {
    const original = api[name] as Lookup;
    const own = Object.prototype.hasOwnProperty.call(api, name);
    const patched: Lookup = function (this: unknown, argument) {
      const result = original.call(this, argument);
      const path = pathOf(argument);
      if (!active || path === undefined || typeof result !== 'object' || result === null) return result;
      try {
        return decorate(path, result);
      } catch (error) {
        console.error('Blacklight: links not added', error);
        return result;
      }
    };
    api[name] = patched;
    return () => {
      // Another plugin may have wrapped ours since: ours then stays, and passes through.
      if (api[name] !== patched) return;
      if (own) api[name] = original;
      else delete api[name];
    };
  });

  return () => {
    active = false;
    undo.forEach((restore) => restore());
  };
}
