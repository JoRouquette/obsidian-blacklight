/** Minimal stand-in for the parts of the Obsidian API used by the tests. */
export class Plugin {
  constructor(
    readonly app: unknown = {},
    readonly manifest: unknown = {},
  ) {}
}
