import { Component } from 'obsidian';

import type { RenderHost } from './runner';

/** Quiet time after which a rendering is considered complete, and the longest wait for it. */
export const QUIET_MS = 250;
export const SETTLE_MAX_MS = 1500;

export function openContainer(): ReturnType<RenderHost['open']> {
  const component = new Component();
  component.load();
  return { container: createDiv(), component, close: () => component.unload() };
}

export function settle(container: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let quiet = 0;
    const done = (): void => {
      observer.disconnect();
      window.clearTimeout(longest);
      window.clearTimeout(quiet);
      resolve();
    };
    // A view called without `await` leaves the container empty for a while: that is not quiet.
    const arm = (): void => {
      window.clearTimeout(quiet);
      if (container.childNodes.length === 0) return;
      quiet = window.setTimeout(done, QUIET_MS);
    };
    const observer = new MutationObserver(arm);
    observer.observe(container, { childList: true, subtree: true, attributes: true, characterData: true });
    const longest = window.setTimeout(done, SETTLE_MAX_MS);
    arm();
  });
}

export function timeout(ms: number): ReturnType<RenderHost['timeout']> {
  let timer = 0;
  const done = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(`rendering took more than ${ms} ms`)), ms);
  });
  return { done, cancel: () => window.clearTimeout(timer) };
}
