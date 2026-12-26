import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, isExcluded, parseExclusions, parseSettings } from '../../src/core/settings';

describe('parseSettings', () => {
  it('returns the defaults for nothing or nonsense', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ concurrency: 'many', panels: 'no', debug: 1, excluded: 'Daily' })).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values', () => {
    const settings = { concurrency: 1, panels: false, debug: true, excluded: ['Daily'] };
    expect(parseSettings(settings)).toEqual(settings);
  });

  it('keeps the concurrency between 1 and 3', () => {
    expect(parseSettings({ concurrency: 6 }).concurrency).toBe(3);
    expect(parseSettings({ concurrency: 0 }).concurrency).toBe(1);
    expect(parseSettings({ concurrency: 2.6 }).concurrency).toBe(3);
  });
});

describe('parseExclusions', () => {
  it('reads one path per line, without blanks, outer slashes or repeats', () => {
    expect(parseExclusions(' /Daily/ \n\nTemplates\\Old\nDaily\n')).toEqual(['Daily', 'Templates/Old']);
  });
});

describe('isExcluded', () => {
  const excluded = ['Daily', 'Home.md', 'Notes/Index'];

  it('matches a folder with everything in it, and a note with or without its extension', () => {
    expect(isExcluded('Daily/a.md', excluded)).toBe(true);
    expect(isExcluded('Daily/sub/a.md', excluded)).toBe(true);
    expect(isExcluded('Home.md', excluded)).toBe(true);
    expect(isExcluded('Notes/Index.md', excluded)).toBe(true);
  });

  it('does not match a name that only starts the same way', () => {
    expect(isExcluded('Dailyish/a.md', excluded)).toBe(false);
    expect(isExcluded('Notes/Index 2.md', excluded)).toBe(false);
    expect(isExcluded('a.md', [])).toBe(false);
  });

  // The file systems of Windows and macOS do not tell the cases apart, and neither does a user typing a path.
  it('ignores the case', () => {
    expect(isExcluded('daily/a.md', excluded)).toBe(true);
    expect(isExcluded('Notes/index.md', excluded)).toBe(true);
    expect(isExcluded('home.md', excluded)).toBe(true);
  });
});
