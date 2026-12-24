/** Minimal stand-in for the parts of the Obsidian API used by the tests. */
export class Plugin {
  constructor(
    readonly app: unknown = {},
    readonly manifest: unknown = {},
  ) {}

  registerEvent(): void {}

  registerDomEvent(): void {}
}

export class Component {
  load(): void {}
  unload(): void {}
}

export class TFile {}
